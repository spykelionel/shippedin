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


# Same hand-checked cases as reference/test_scanner.py
@pytest.mark.parametrize("cve, version, expected", [
    ("CVE-2026-52910", "4.14.113", "in_range"),
    ("CVE-2026-52910", "4.4.302", "out_of_range"),      # before the flaw was introduced
    ("CVE-2026-52910", "6.12.93", "in_range"),          # last version before the fix
    ("CVE-2026-52910", "6.12.94", "out_of_range"),      # first fixed version
    ("CVE-2026-46300", "4.14.171", "in_range"),
    ("CVE-2026-46300", "6.12.112", "out_of_range"),
    ("CVE-2025-39964", "4.14.167", "in_range"),
    ("CVE-2025-39682", "4.14.113", "out_of_range"),
    ("CVE-2026-53266", "4.14.113", "out_of_range"),
    ("CVE-2026-53266", "5.4.80", "in_range"),           # explicit affected range wins
    ("CVE-2021-22555", "4.14.113", "cannot_tell"),      # record has no readable range
])
def test_match(cve, version, expected):
    assert scanner.match(version, record(cve)) == expected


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
