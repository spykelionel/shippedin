import datetime
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import build  # noqa: E402

NOW = datetime.datetime(2026, 12, 19, 12, 0, tzinfo=datetime.timezone.utc)


def kev(*items):
    return {"catalogVersion": "2026.12.18", "dateReleased": "2026-12-18T19:46:51Z", "vulnerabilities": list(items)}


def item(cve, vendor="Linux", product="Kernel", added="2026-01-01"):
    return {"cveID": cve, "vendorProject": vendor, "product": product, "vulnerabilityName": "Name  with\nspaces",
            "shortDescription": "x" * 5000, "dateAdded": added, "dueDate": "2026-01-22",
            "knownRansomwareCampaignUse": "Unknown", "requiredAction": "Apply updates."}


def record(cna, adp=()):
    return {"containers": {"cna": {"affected": cna}, "adp": [{"affected": a} for a in adp]}}


def run(items, records):
    def get(cve):
        if isinstance(records.get(cve), Exception):
            raise records[cve]
        return records[cve]
    return build.build(kev(*items), get, NOW)


def test_keeps_only_tracked_components_and_their_product_blocks():
    out = run([item("CVE-2024-1086"), item("CVE-2024-0001", "Microsoft", "Windows")], {
        "CVE-2024-1086": record([
            {"vendor": "Linux", "product": "Kernel", "defaultStatus": "unaffected",
             "versions": [{"version": "3.15", "lessThan": "6.8", "status": "affected", "versionType": "custom"}]},
            {"vendor": "Other", "product": "Something else", "versions": [{"version": "1.0", "status": "affected"}]},
        ]),
    })
    assert [a["cve_id"] for a in out["advisories"]] == ["CVE-2024-1086"]
    advisory = out["advisories"][0]
    assert advisory["component"] == "linux kernel"
    assert advisory["affected"] == [{"defaultStatus": "unaffected", "versions": [
        {"version": "3.15", "lessThan": "6.8", "status": "affected", "versionType": "custom"}]}]
    assert advisory["cve_url"] == "https://www.cve.org/CVERecord?id=CVE-2024-1086"


def test_drops_git_ranges_distribution_packages_and_unreadable_text():
    out = run([item("CVE-2021-3493")], {"CVE-2021-3493": record([
        {"vendor": "Linux", "product": "Linux", "defaultStatus": "affected", "versions": [
            {"version": "cef401de", "lessThan": "3599e6b3", "status": "affected", "versionType": "git"},
            {"version": "2.6.x, 3.10.x, 4.14.x", "status": "affected"},
            {"version": "2.6.19-rc1", "lessThan": "unspecified", "status": "affected", "versionType": "custom"},
            {"version": "5.10.259", "lessThanOrEqual": "5.10.*", "status": "unaffected", "versionType": "semver"},
        ]},
        {"vendor": "Ubuntu", "product": "linux kernel", "versions": [
            {"version": "5.8", "lessThan": "5.8.0-50.56", "status": "affected", "versionType": "custom"}]},
    ])})
    assert out["advisories"][0]["affected"] == [{"defaultStatus": "affected", "versions": [
        {"version": "5.10.259", "lessThanOrEqual": "5.10.*", "status": "unaffected", "versionType": "semver"}]}]


def test_uses_added_blocks_only_when_the_cna_gives_nothing_readable():
    adp_block = {"vendor": "linux", "product": "linux_kernel", "defaultStatus": "unknown",
                 "versions": [{"version": "5.8", "lessThan": "5.16.2", "status": "affected"}]}
    unreadable_cna = [{"vendor": "n/a", "product": "n/a", "versions": [{"version": "n/a", "status": "affected"}]}]
    readable_cna = [{"vendor": "Linux", "product": "Kernel", "defaultStatus": "unaffected",
                     "versions": [{"version": "5.8", "lessThan": "5.16.2", "status": "affected"}]}]
    out = run([item("CVE-2022-0001"), item("CVE-2022-0002")], {
        "CVE-2022-0001": record(unreadable_cna, [[adp_block]]),
        "CVE-2022-0002": record(readable_cna, [[adp_block]]),
    })
    by_id = {a["cve_id"]: a["affected"] for a in out["advisories"]}
    assert by_id["CVE-2022-0001"][0]["defaultStatus"] == "unknown"
    assert by_id["CVE-2022-0002"] == [{"defaultStatus": "unaffected", "versions": readable_cna[0]["versions"]}]


def test_a_missing_record_is_listed_with_no_ranges():
    out = run([item("CVE-2023-0386")], {"CVE-2023-0386": OSError("404")})
    assert out["advisories"][0]["record_status"] == "record_unavailable"
    assert out["advisories"][0]["affected"] == []


def test_text_is_flattened_and_capped_and_newest_comes_first():
    out = run([item("CVE-2020-0001", added="2020-01-01"), item("CVE-2026-0001", added="2026-03-01"),
               item("CVE-2026-0002", "OpenBSD", "OpenSSH", added="2026-03-01")],
              {c: record([]) for c in ("CVE-2020-0001", "CVE-2026-0001", "CVE-2026-0002")})
    assert [a["cve_id"] for a in out["advisories"]] == ["CVE-2026-0002", "CVE-2026-0001", "CVE-2020-0001"]
    assert out["advisories"][0]["component"] == "openssh"
    assert out["advisories"][0]["name"] == "Name with spaces"
    assert len(out["advisories"][0]["description"]) == build.MAX_TEXT


def test_skips_a_malformed_cve_id_and_records_the_sources():
    out = run([item("CVE-X; rm -rf /")], {})
    assert out["advisories"] == []
    assert out["generated_at"] == "2026-12-19T12:00:00Z"
    assert out["sources"]["kev"]["catalog_version"] == "2026.12.18"
    assert out["components"] == ["linux kernel", "openssh", "openssl"]


def test_cve_record_address():
    assert build.cve_url("CVE-2024-1086") == "https://raw.githubusercontent.com/CVEProject/cvelistV5/main/cves/2024/1xxx/CVE-2024-1086.json"
    assert build.cve_url("CVE-2026-123158").endswith("/cves/2026/123xxx/CVE-2026-123158.json")
