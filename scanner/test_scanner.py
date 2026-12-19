"""Run from the project folder: python -m pytest scanner -q"""
import json
import pathlib
import sys

import pytest

HERE = pathlib.Path(__file__).parent
sys.path.insert(0, str(HERE))
import scanner  # noqa: E402

ELF = b"\x7fELF" + b"\0" * 8


def record(cve):
    return json.loads((HERE / "fixtures" / f"{cve}.json").read_text(encoding="utf-8"))


# Same hand-checked cases as reference/test_scanner.py, plus later ones. Shared with src/lib/match.test.ts.
CASES = json.loads((HERE / "fixtures" / "match_cases.json").read_text(encoding="utf-8"))["cases"]


@pytest.mark.parametrize("case", CASES, ids=lambda c: f"{c.get('cve', 'inline')}-{c['version']}")
def test_match(case):
    blocks = record(case["cve"])["containers"]["cna"].get("affected", []) if "cve" in case else case["blocks"]
    assert scanner.match_blocks(case["version"], blocks) == case["expected"], case.get("note")


def synthetic(versions, default="unaffected"):
    return {"containers": {"cna": {"affected": [{"defaultStatus": default, "versions": versions}]}}}


def test_explicit_affected_wins_even_when_listed_after_unaffected():
    rec = synthetic([
        {"version": "5.4", "lessThanOrEqual": "5.4.*", "status": "unaffected", "versionType": "semver"},
        {"version": "5.4.0", "lessThan": "5.4.90", "status": "affected", "versionType": "semver"},
    ])
    assert scanner.match("5.4.80", rec) == "in_range"


def test_git_only_record_cannot_tell():
    rec = synthetic([{"version": "abc123", "lessThan": "def456", "status": "affected", "versionType": "git"}])
    assert scanner.match("5.4.80", rec) == "cannot_tell"


def test_identify_keeps_evidence_and_ignores_package_list():
    files = {"/bin/busybox": ELF + b"BusyBox v1.30.1 (2019)\0", "/usr/lib/opkg/status": b"Package: lua",
             "/lib/modules/4.14.113/x.ko": ELF}
    found = scanner.identify(files)
    assert found["busybox"]["version"] == "1.30.1" and found["busybox"]["path"] == "/bin/busybox"
    assert found["linux kernel"]["version"] == "4.14.113"
    assert "lua" not in found


def test_apk_tools_ignores_another_librarys_version():
    # zlib's "1.2.13" sits in apk as a bare string: the old pattern took it as the apk-tools version
    files = {"/sbin/apk": ELF + b"\x001.2.13\x00 deflate data\0"}
    assert "apk-tools" not in scanner.identify(files)


def test_apk_tools_reads_its_own_banner():
    files = {"/sbin/apk": ELF + b"\x001.2.13\x00apk-tools 2.12.7, compiled for mipsel.\0"}
    assert scanner.identify(files)["apk-tools"]["version"] == "2.12.7"


def test_iw_is_not_reported_from_a_bare_number():
    # OpenWrt 23.05.5 iw 5.19 holds "\x000.8\x00" from another table: never report it
    files = {"/usr/sbin/iw": ELF + b"\x000.8\x00\x003.2\x00@ \xa55.19\x00iw version %s\n\0"}
    assert "iw" not in scanner.identify(files)


def test_evidence_is_capped(monkeypatch):
    # The real patterns match short text; a greedy one shows the cap still holds.
    monkeypatch.setattr(scanner, "DETECTORS", [("demo", r"^demo$", rb"v(\d\.\d)A+")])
    found = scanner.identify({"/bin/demo": ELF + b"v1.2" + b"A" * 5000})
    assert found["demo"]["version"] == "1.2"
    assert len(found["demo"]["evidence"]) == scanner.MAX_EVIDENCE


def test_scan_lists_not_seen_for_every_missing_component(monkeypatch):
    monkeypatch.setattr(scanner, "unpack", lambda data: {"/bin/busybox": ELF + b"BusyBox v1.36.1\0"})
    report = scanner.scan(b"ignored")
    assert report["status"] == "ok" and report["scanner_version"] == scanner.VERSION
    assert [c["name"] for c in report["components"]] == ["busybox"]
    names = {c["name"] for c in report["components"]} | {n["name"] for n in report["not_seen"]}
    assert names == set(scanner.TRACKED)
    assert report["found"] == 1 and report["tracked"] == len(scanner.TRACKED)
    json.dumps(report)  # the worker sends it to the page as JSON


@pytest.mark.parametrize("data", [b"", b"random bytes", b"hsqs", b"hsqs" + b"\xff" * 500])
def test_bad_images_are_refused(data):
    pytest.importorskip("PySquashfsImage")
    with pytest.raises(scanner.UnsupportedImage):
        scanner.unpack(data)


@pytest.mark.parametrize("data", [b"", b"random bytes", b"hsqs" + b"\xff" * 500])
def test_scan_reports_unsupported_instead_of_raising(data):
    pytest.importorskip("PySquashfsImage")
    report = scanner.scan(data)
    assert report["status"] == "unsupported" and report["reason"]


def test_oversized_image_is_refused(monkeypatch):
    monkeypatch.setattr(scanner, "MAX_IMAGE", 10)
    assert scanner.scan(b"x" * 11)["status"] == "unsupported"


# Detectors added in 0.3.0. Each body is the byte form seen in the OpenWrt tuning packages
# (22.03.7 aarch64 and 18.06.9 mips), never in a test image.
@pytest.mark.parametrize("path,body,component,version", [
    ("/usr/lib/libcurl.so.4.8.0", b"0123456789abcdef\0libcurl/8.6.0\0aarch64", "curl", "8.6.0"),
    ("/usr/lib/libexpat.so.1.8.10", b"breached\0expat_2.5.0\0sizeof(XML_Char)", "expat", "2.5.0"),
    ("/usr/lib/libncursesw.so.6.3", b"failed)\0\\%03lo\0ncurses 6.3.20211021\0", "ncurses", "6.3"),
    ("/usr/sbin/lighttpd", b"server started (lighttpd/1.4.76)\0", "lighttpd", "1.4.76"),
    ("/usr/sbin/nginx", b"Server: nginx/1.21.3 (x86_64-pc-linux-gnu)\0", "nginx", "1.21.3"),
    ("/usr/lib/libpcap.so.1.10.1", b"ioctl failed\0libpcap version 1.10.1 (with TPACKET_V3)\0", "libpcap", "1.10.1"),
    ("/usr/lib/libpcre2-8.so.0.10.2", b"BSR_UNICODE)\x0010.37 2021-05-26\0", "pcre2", "10.37"),
    ("/usr/sbin/sshd", b"Extra argument %s\0\0OpenSSH_9.8p1\0%s, %s\0", "openssh", "9.8p1"),
    ("/usr/sbin/charon", b"IKE charon daemon (strongSwan 5.9.5, %s %s, %s)\0", "strongswan", "5.9.5"),
    ("/usr/lib/libblkid.so.1.1.0", b"type %s\x002.37.4\x0014-Feb-2022\0", "util-linux", "2.37.4"),
    ("/usr/lib/libjson-c.so.5.2.0", b"'\xbd\x00 0.16\x00\x00\x00\x00%lld", "json-c", "0.16"),
])
def test_new_detectors(path, body, component, version):
    found = scanner.identify({path: ELF + body})
    assert found[component]["version"] == version
    assert found[component]["path"] == path
    assert version in found[component]["evidence"]


def test_mbedtls_version_comes_from_its_file_name():
    found = scanner.identify({"/usr/lib/libmbedtls.so.2.28.9": ELF + b"TLSv1.2\0"})
    assert found["mbedtls"] == {"version": "2.28.9", "path": "/usr/lib/libmbedtls.so.2.28.9",
                                "evidence": "file name libmbedtls.so.2.28.9"}


def test_mbedtls_interface_number_is_not_a_version():
    # libmbedtls.so.12 is the library interface number, not the release.
    assert "mbedtls" not in scanner.identify({"/usr/lib/libmbedtls.so.12": ELF})


def test_json_c_symbol_version_tags_are_not_read():
    # JSONC_0.16 is a symbol version tag, not the release string.
    assert "json-c" not in scanner.identify({"/usr/lib/libjson-c.so.5": ELF + b"JSONC_0.14\0JSONC_0.16\0"})


def test_libmnl_and_libnftnl_are_no_longer_tracked():
    assert "libmnl" not in scanner.TRACKED and "libnftnl" not in scanner.TRACKED
    assert len(scanner.TRACKED) == 32


def test_evaluate_upstream_versions():
    import evaluate
    cases = {"1.36.1-1": "1.36.1", "1.1.1w-1": "1.1.1w", "9.8p1-1": "9.8p1", "2.4.9.git-2021-01-04-3": "2.4.9",
             "5.15.167+6.1.110-1-1": "5.15.167", "2022.82-6": "2022.82",
             # A date version keeps only its year, so it never equals a scanner version by accident.
             "2023-09-08-e5ccbfc6-8": "2023"}
    for package_version, expected in cases.items():
        assert evaluate.upstream(package_version) == expected, package_version


def test_unknown_default_with_no_matching_entry_cannot_tell():
    # CVE-2022-0185 lists only "8.4" (a Red Hat release, not a kernel) with no default: never "outside".
    rec = {"containers": {"cna": {"affected": [{"product": "kernel", "versions": [{"status": "affected", "version": "8.4"}]}]}}}
    assert scanner.match("5.15.167", rec) == "cannot_tell"


def test_unaffected_default_with_no_matching_entry_is_out_of_range():
    rec = synthetic([{"version": "3.15", "lessThan": "6.8", "status": "affected", "versionType": "custom"}])
    assert scanner.match("6.9.1", rec) == "out_of_range"
    assert scanner.match("6.1.110", rec) == "in_range"


def test_suffixes_sort_after_their_release_and_before_the_next():
    key = scanner._key
    assert key("9.6") < key("9.6p1") < key("9.6p2") < key("9.7")
    assert key("1.1.1") < key("1.1.1v") < key("1.1.1w") < key("1.1.2")
    assert key("5.10.259") > key("5.10.99")
    assert key("2.6.19-rc1") == key("2.6.19")
    block = [{"defaultStatus": "unaffected", "versions": [{"version": "8.5p1", "lessThan": "9.8p1", "status": "affected"}]}]
    assert scanner.match_blocks("9.7p1", block) == "in_range"
    assert scanner.match_blocks("9.8p1", block) == "out_of_range"
    assert scanner.match_blocks("9.9", block) == "out_of_range"
