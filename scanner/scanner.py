"""ShippedIn scanner: unpack a SquashFS firmware image, identify components, match versions.

Copied from reference/scanner.py 0.1.0. Changes in 0.2.0:
- apk-tools needs its own "apk-tools X.Y.Z" banner, so another library's version is never taken
- an explicit "affected" entry wins over an "unaffected" one, whatever their order
- scan() returns every tracked component, with "not_seen" for the ones not found
- evidence text is capped in length
- iw detector removed: it returned a wrong version on a real image

Usage: python scanner/scanner.py IMAGE [CVE-RECORD.json ...]
Needs: pip install PySquashfsImage==0.9.0   Runs unchanged in Pyodide.
"""
import json
import re
import sys

VERSION = "0.3.0"
MAX_EVIDENCE = 200
MAX_IMAGE = 64 * 1024 * 1024
MAX_FILES = 20000
MAX_UNPACKED = 512 * 1024 * 1024

# component, file name pattern, version pattern (bytes)
DETECTORS = [
    ('busybox',r'^busybox$',rb'BusyBox v(\d+\.\d+\.\d+)'),
    ('musl',r'^(libc\.so|ld-musl.*)$',rb'(?:^|\0)(1\.[12]\.\d+)\0'),
    ('dropbear',r'^dropbear',rb'(?:^|[\0_ ])(20\d\d\.\d\d)\0'),
    ('dnsmasq',r'^dnsmasq$',rb'(?:^|\0)(?:dnsmasq-)?(2\.\d\d)\0'),
    ('openssl',r'^libcrypto',rb'OpenSSL (\d\.\d\.\d+[a-z]?)'),
    # mbedtls has no version text inside; its own build names the library after the release.
    ('mbedtls',r'^libmbedtls\.so\.(\d+\.\d+\.\d+)$',None),
    ('zlib',r'^libz\.so',rb'(?:in|de)flate (\d\.\d\.\d+)'),
    ('ppp',r'^(pppd|rp-pppoe\.so)$',rb'(?:^|\0)(2\.\d\.\d+)\0'),
    ('iptables',r'^(xtables-.*|iptables)$',rb'(?:^|\0)(1\.\d\.\d+)\0'),
    # iw removed in 0.2.0: its version string has no anchor, and the pattern returned 0.8 for iw 5.19
    # on the OpenWrt 23.05.5 tuning image (scanner/IMAGES.md).
    ('mtd-utils',r'^ubi',rb'version (\d\.\d\.\d+)'),
    ('openvpn',r'^openvpn$',rb'(?:OpenVPN |\0)(2\.\d+\.\d+)[ \0]'),
    ('xl2tpd',r'^xl2tpd$',rb'xl2tpd-(\d\.\d\.\d+)'),
    ('lua',r'^(liblua.*|lua)$',rb'Lua (5\.\d\.\d)'),
    ('iproute2',r'^ip(-tiny|-full)?$',rb'(?:^|\0)(\d\.\d+\.\d+)'),
    ('lzo',r'^liblzo2',rb'\0(2\.\d\d)\0'),
    ('wireguard-tools',r'^wg$',rb'(?:wireguard-tools v|\0)(0\.0\.\d{8}|1\.0\.\d{8})'),
    ('nftables',r'^(nft|libnftables.*)$',rb'\0(1\.\d\.\d+)\0'),
    # A bare "\0X.Y.Z\0" here matched other libraries linked into apk. Only its own banner counts.
    ('apk-tools',r'^(apk|libapk.*)$',rb'apk-tools (\d\.\d+\.\d+)'),
    ('bzip2',r'^libbz2',rb'(1\.0\.\d), '),
    ('jansson',r'^libjansson',rb'\0(2\.\d+(?:\.\d)?)\0'),
    # json-c's version string can follow a code byte instead of a NUL; any non-text byte counts.
    ('json-c',r'^libjson-c',rb'(?:^|[^\x21-\x7e])(0\.1\d(?:\.\d)?)\0'),
    # libmnl and libnftnl removed in 0.3.0: their binaries carry no version text, and the numbers in
    # their file names are library interface numbers, not release versions.
    ('curl',r'^libcurl\.so',rb'libcurl/(\d+\.\d+\.\d+)'),
    ('expat',r'^libexpat\.so',rb'expat_(\d+\.\d+\.\d+)'),
    ('ncurses',r'^libncursesw?\.so',rb'ncurses (\d+\.\d+)\.\d{8}'),
    ('lighttpd',r'^lighttpd$',rb'lighttpd/(\d+\.\d+\.\d+)'),
    ('nginx',r'^nginx$',rb'nginx/(\d+\.\d+\.\d+)'),
    ('libpcap',r'^libpcap\.so',rb'libpcap version (\d+\.\d+\.\d+)'),
    ('pcre2',r'^libpcre2-8\.so',rb'\0(10\.\d\d) 20\d\d-\d\d-\d\d\0'),
    ('openssh',r'^(sshd|sshd-session|ssh)$',rb'OpenSSH_(\d+\.\d+(?:p\d+)?)'),
    ('strongswan',r'^charon$',rb'strongSwan (\d+\.\d+\.\d+)'),
    ('util-linux',r'^libblkid\.so',rb'\0(2\.\d\d(?:\.\d+)?)\0\d\d-[A-Z][a-z]{2}-20\d\d\0'),
]


TRACKED = ["linux kernel"] + [d[0] for d in DETECTORS]


class UnsupportedImage(Exception):
    pass


def unpack(data):
    """Return {path: bytes}. Nothing is written to disk and nothing is executed."""
    from PySquashfsImage import SquashFsImage
    if len(data) > MAX_IMAGE:
        raise UnsupportedImage("image is larger than the limit")
    at = data.find(b"hsqs")
    while at >= 0:
        files, total = {}, 0
        try:
            for entry in SquashFsImage.from_bytes(data[at:]):
                if not entry.is_file:
                    continue
                total += entry.size
                if len(files) >= MAX_FILES or total > MAX_UNPACKED:
                    raise UnsupportedImage("unpacked content is larger than the limit")
                files[entry.path] = entry.read_bytes()
        except UnsupportedImage:
            raise
        except Exception:
            files = {}
        if len(files) > 50:
            return files
        at = data.find(b"hsqs", at + 4)
    raise UnsupportedImage("no readable SquashFS file system found")


def identify(files):
    """Return {component: {version, path, evidence}}. Never reads the package database."""
    found = {}
    for path, body in files.items():
        if "/opkg/" in path or "/apk/" in path:
            continue
        module = re.match(r"^/?lib/modules/(\d+\.\d+\.\d+)", path)
        if module:
            found.setdefault("linux kernel", {"version": module[1], "path": path, "evidence": "kernel module folder"})
        if body[:4] != b"\x7fELF":
            continue
        name = path.rsplit("/", 1)[-1]
        for component, file_pattern, version_pattern in DETECTORS:
            named = re.match(file_pattern, name)
            if component in found or not named:
                continue
            if version_pattern is None:
                found[component] = {"version": named[1], "path": path, "evidence": f"file name {name}"[:MAX_EVIDENCE]}
                continue
            hit = re.search(version_pattern, b"\0" + body)
            if hit:
                evidence = hit[0].strip(b"\0").decode("ascii", "replace")[:MAX_EVIDENCE]
                found[component] = {"version": hit[1].decode(), "path": path, "evidence": evidence}
    return found


def scan(data):
    """Unpack and identify. Returns a JSON-ready dict for the worker; never raises for a bad image."""
    try:
        found = identify(unpack(bytes(data)))
    except UnsupportedImage as problem:
        return {"status": "unsupported", "reason": str(problem), "scanner_version": VERSION}
    components = [dict(name=name, result="found", **found[name]) for name in TRACKED if name in found]
    not_seen = [{"name": name, "result": "not_seen"} for name in TRACKED if name not in found]
    return {"status": "ok", "scanner_version": VERSION, "tracked": len(TRACKED),
            "found": len(components), "components": components, "not_seen": not_seen}


def _key(version):
    """Sort key: three numbers, then a suffix rank, so 9.6 < 9.6p1 < 9.7 and 1.1.1 < 1.1.1w.

    Text after "-" (a package revision or "rc1") is ignored. A suffix that is not one letter or pN
    ranks as none.
    """
    numbers, suffix = [], 0
    for part in version.split("-")[0].split(".")[:3]:
        digits, tail = re.match(r"(\d*)(.*)", part).groups()
        numbers.append(int(digits or 0))
        if tail:
            mark = re.fullmatch(r"p(\d+)|([a-z])", tail)
            if mark:
                suffix = int(mark.group(1)) if mark.group(1) else ord(mark.group(2)) - 96
            break
    return tuple((numbers + [0, 0, 0])[:3]) + (suffix,)


def _inside(version, entry):
    low, value = _key(entry["version"]), _key(version)
    if "lessThan" in entry:
        if not entry["lessThan"][:1].isdigit():
            return None
        return low <= value < _key(entry["lessThan"])
    if "lessThanOrEqual" in entry:
        high = entry["lessThanOrEqual"]
        if high == "*":
            return value >= low
        if high.endswith(".*"):
            branch = tuple(int(x) for x in high[:-2].split("."))
            return value >= low and value[:len(branch)] == branch
        if not high[:1].isdigit():
            return None
        return low <= value <= _key(high)
    return value == low


def match_blocks(version, blocks):
    """Compare one version with affected blocks: in_range, out_of_range or cannot_tell.

    Each block is {"defaultStatus", "versions": [...]}, as in a CVE record. A version no entry covers
    takes the block's default status, and a default of "unknown" (or none) gives cannot_tell: an
    unreadable or silent range never counts as out of range.
    """
    readable = affected = unsure = False
    for block in blocks:
        entries = [e for e in block.get("versions", []) if e.get("versionType") != "git"]
        if not entries:
            continue
        readable, status = True, None
        for entry in entries:
            inside = _inside(version, entry)
            if inside is None:
                unsure = True
            elif inside:
                # An explicit "affected" entry wins over any "unaffected" one, in any order.
                if entry["status"] == "affected":
                    status = "affected"
                    break
                status = status or entry["status"]
        status = status or block.get("defaultStatus", "unknown")
        if status == "affected":
            affected = True
        elif status != "unaffected":
            unsure = True
    if affected:
        return "in_range"
    return "cannot_tell" if unsure or not readable else "out_of_range"


def match(version, record):
    """Compare one version with a CVE record's CNA affected blocks."""
    return match_blocks(version, record["containers"]["cna"].get("affected", []))


def main(argv):
    with open(argv[1], "rb") as handle:
        report = scan(handle.read())
    if report["status"] != "ok":
        print(f"Unsupported image: {report['reason']}")
        return 2
    for item in report["components"]:
        print(f"{item['name']:18} {item['version']:12} {item['path']}")
    print(f"{report['found']} of {report['tracked']} tracked components found. Not seen does not mean absent.")
    kernel = next((c for c in report["components"] if c["name"] == "linux kernel"), None)
    for name in argv[2:]:
        with open(name, encoding="utf-8") as handle:
            record = json.load(handle)
        result = match(kernel["version"], record) if kernel else "cannot_tell"
        print(record["cveMetadata"]["cveId"], "linux kernel", result)


if __name__ == "__main__":
    sys.exit(main(sys.argv))
