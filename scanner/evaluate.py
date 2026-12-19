"""Measure the scanner against an image's own package list.

The scanner never reads the package database inside an image (scanner.identify skips it). This
script does, and uses it only as the answer key. Run it on test images exactly once per scanner
change, and never change a detector after looking at a test image's result (scanner/IMAGES.md).

Usage: python evaluate.py <image> [<image> ...] [--json out.json]
"""
import json
import re
import sys
import time

import scanner

# Package names in an OpenWrt opkg status file that stand for each tracked component.
PACKAGES = {
    "linux kernel": r"kernel",
    "busybox": r"busybox",
    "musl": r"libc",
    "dropbear": r"dropbear",
    "dnsmasq": r"dnsmasq(-full|-dhcpv6)?",
    "openssl": r"libopenssl\d*(\.\d+)?",
    "mbedtls": r"libmbedtls\d*",
    "zlib": r"zlib",
    "ppp": r"ppp(-multilink)?",
    "iptables": r"iptables(-nft|-legacy|-zz-legacy)?|libxtables\d*|libip4tc\d*",
    "mtd-utils": r"ubi-utils",
    "openvpn": r"openvpn-(openssl|mbedtls|wolfssl)",
    "xl2tpd": r"xl2tpd",
    "lua": r"liblua(5\.\d)?|lua(5\.\d)?",
    "iproute2": r"ip-(tiny|full)",
    "lzo": r"liblzo2?",
    "wireguard-tools": r"wireguard-tools",
    "nftables": r"nftables(-json|-nojson)?|libnftables\d*",
    "apk-tools": r"apk-(openssl|mbedtls|wolfssl)|libapk\d*",
    "bzip2": r"libbz2(-\d\.\d)?|bzip2",
    "jansson": r"jansson\d*|libjansson\d*",
    "json-c": r"libjson-c\d*",
    "curl": r"libcurl\d*|curl",
    "expat": r"libexpat",
    "ncurses": r"libncursesw?\d*",
    "lighttpd": r"lighttpd",
    "nginx": r"nginx(-ssl|-full|-all-module)?",
    "libpcap": r"libpcap\d*",
    "pcre2": r"libpcre2(-\d+)?",
    "openssh": r"openssh-(server|client)",
    "strongswan": r"strongswan(-charon)?",
    "util-linux": r"libblkid\d*",
}


def upstream(version):
    """The upstream part of a package version: '1.36.1-1' -> '1.36.1', '1.1.1w-1' -> '1.1.1w', '9.8p1-1' -> '9.8p1'."""
    hit = re.match(r"\d+(?:\.\d+)*(?:p\d+|[a-z])?(?!\d)(?!\.\d)", version)
    return hit[0] if hit else None


def read_status(files):
    """Return {package: version} from the image's opkg status file, or None if it has none."""
    path = next((p for p in files if p.endswith("/usr/lib/opkg/status")), None)
    if path is None:
        return None
    text = files[path].decode("utf-8", "replace")
    return {m[1]: m[2] for m in re.finditer(r"^Package: (\S+)\n(?:[^\n]+\n)*?Version: (\S+)", text, re.M)}


def answer_key(packages, files):
    """Return {component: upstream version} for tracked components the package list names."""
    key = {}
    for component, pattern in PACKAGES.items():
        versions = {upstream(v) for name, v in packages.items() if re.fullmatch(pattern, name)} - {None}
        if len(versions) == 1:
            key[component] = versions.pop()
        elif len(versions) > 1:
            key[component] = sorted(versions)  # several versions shipped: any of them counts
    if "linux kernel" not in key:
        # Older releases have no "kernel" package: every kmod-* package carries the kernel version.
        kmods = {upstream(v) for name, v in packages.items() if name.startswith("kmod-")} - {None}
        if len(kmods) == 1:
            key["linux kernel"] = kmods.pop()
    if "musl" in key and not any(re.fullmatch(r"/?lib/libc\.so", p) for p in files):
        del key["musl"]  # musl ships /lib/libc.so; without it the libc package is another C library
    return key


def grade(found, key):
    rows, correct, wrong, missed, unchecked = [], 0, 0, 0, 0
    for component in scanner.TRACKED:
        expected = key.get(component)
        got = found.get(component, {}).get("version")
        accepted = expected if isinstance(expected, list) else [expected]
        if expected is None and got is None:
            continue
        if expected is None:
            outcome = "not in package list"
            unchecked += 1
        elif got is None:
            outcome = "missed"
            missed += 1
        elif got in accepted:
            outcome = "correct"
            correct += 1
        else:
            outcome = "WRONG"
            wrong += 1
        rows.append({"component": component, "scanner": got, "package_list": expected, "outcome": outcome})
    present = correct + wrong + missed
    return {
        "rows": rows,
        "present": present,
        "correct": correct,
        "wrong": wrong,
        "missed": missed,
        "unchecked": unchecked,
        "recall": correct / present if present else None,
    }


def evaluate(path):
    data = open(path, "rb").read()
    files = scanner.unpack(data)
    started = time.perf_counter()
    found = scanner.identify(files)
    seconds = time.perf_counter() - started
    packages = read_status(files)
    if packages is None:
        return {"image": path, "error": "no opkg status file, so no answer key"}
    result = grade(found, answer_key(packages, files))
    result.update(image=path, size=len(data), identify_seconds=round(seconds, 2), scanner_version=scanner.VERSION)
    return result


def show(result):
    name = re.split(r"[\\/]", result["image"])[-1]
    print(f"\n### {name}\n")
    if "error" in result:
        print(result["error"])
        return
    print("| Component | Scanner | Package list | Outcome |\n|---|---|---|---|")
    for r in result["rows"]:
        expected = ", ".join(r["package_list"]) if isinstance(r["package_list"], list) else (r["package_list"] or "-")
        print(f"| {r['component']} | {r['scanner'] or '-'} | {expected} | {r['outcome']} |")
    recall = "n/a" if result["recall"] is None else f"{result['recall']:.0%}"
    print(
        f"\nPresent in package list: {result['present']}. Correct {result['correct']}, wrong {result['wrong']}, "
        f"missed {result['missed']}. Recall {recall}. Found but not in package list: {result['unchecked']}."
    )


def main(argv):
    out = None
    if "--json" in argv:
        out = argv[argv.index("--json") + 1]
        argv = [a for a in argv if a not in ("--json", out)]
    results = [evaluate(p) for p in argv]
    for r in results:
        show(r)
    if out:
        json.dump(results, open(out, "w"), indent=2)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
