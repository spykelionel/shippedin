"""Build advisories.json: exploited vulnerabilities in tracked components, with official version ranges.

Run daily by .github/workflows/advisories.yml. Reads two public sources:
- the CISA Known Exploited Vulnerabilities catalogue, which says what attackers are exploiting
- each listed CVE's official record in the CVEProject cvelistV5 repository, which gives version ranges

Entries for components ShippedIn tracks are kept. From each CVE record only the affected blocks for
that product are kept, and inside them only entries with a readable version: git commit ranges are
dropped, because a firmware scan finds release numbers, not commits. A record with nothing readable is
kept with an empty range list, and the app shows "Cannot tell" for it.

Everything read here is data. Nothing in it is followed as an instruction or executed.

Usage: python build.py --out advisories.json
"""
import argparse
import datetime
import json
import re
import sys
import urllib.request

KEV_URL = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json"
CVE_RAW = "https://raw.githubusercontent.com/CVEProject/cvelistV5/main/cves/{year}/{bucket}xxx/{cve}.json"
USER_AGENT = "shippedin-advisory-job"
MAX_TEXT = 1000

# Blocks from a distribution describe its own package (Ubuntu "5.8.0-50.56", Red Hat "8.4"), not the
# upstream release a firmware scan finds.
DISTRIBUTION_VENDORS = r"(?i).*\b(ubuntu|canonical|red ?hat|suse|debian|fedora|android|amazon|oracle)\b.*"
# A plain release number: "5.15.167", "0", "1.1.1w", "10.6p2". Anything else cannot be compared.
RELEASE = r"\d+(\.\d+)*([a-z]|p\d+)?"
# A bound may also be "*" (no upper end) or "5.10.*" (the rest of a branch).
BOUND = rf"{RELEASE}|\*|\d+(\.\d+)*\.\*"

# (vendorProject, product) in the catalogue -> tracked component, and the pattern a CVE record's
# "product" must match for its affected block to describe that component.
COMPONENTS = {
    ("linux", "kernel"): ("linux kernel", r"(?i)linux([ _]kernel)?|kernel"),
    ("openbsd", "openssh"): ("openssh", r"(?i)openssh(-portable)?"),
    ("openssl", "openssl"): ("openssl", r"(?i)openssl"),
}


def fetch_json(url):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)


def cve_url(cve):
    year, number = re.fullmatch(r"CVE-(\d{4})-(\d+)", cve).groups()
    return CVE_RAW.format(year=year, bucket=int(number) // 1000, cve=cve)


def text(value):
    return re.sub(r"\s+", " ", str(value or "")).strip()[:MAX_TEXT]


def readable_entry(entry):
    if entry.get("versionType") == "git" or entry.get("status") not in ("affected", "unaffected"):
        return None
    if not re.fullmatch(RELEASE, str(entry.get("version", ""))):
        return None
    for bound in ("lessThan", "lessThanOrEqual"):
        if bound in entry and not re.fullmatch(BOUND, str(entry[bound])):
            return None
    return {k: str(entry[k]) for k in ("version", "lessThan", "lessThanOrEqual", "status", "versionType") if k in entry}


def readable_blocks(blocks, product_pattern):
    kept = []
    for block in blocks:
        if not re.fullmatch(product_pattern, str(block.get("product", ""))):
            continue
        if re.fullmatch(DISTRIBUTION_VENDORS, str(block.get("vendor", ""))):
            continue
        versions = [e for e in map(readable_entry, block.get("versions", [])) if e]
        if versions:
            kept.append({"defaultStatus": str(block.get("defaultStatus", "unknown")), "versions": versions})
    return kept


def readable_ranges(record, product_pattern):
    """The product's affected blocks with only entries that carry release numbers, never git commits.

    The CVE Numbering Authority's own blocks come first. Blocks added by others (CISA's "ADP") are used
    only when the CNA gives nothing readable, because they mostly repeat it with less context.
    """
    containers = record.get("containers", {})
    kept = readable_blocks(containers.get("cna", {}).get("affected", []), product_pattern)
    if not kept:
        for adp in containers.get("adp", []):
            kept += readable_blocks(adp.get("affected", []), product_pattern)
    return kept


def build(kev, get_record, now):
    advisories = []
    for item in kev.get("vulnerabilities", []):
        key = (text(item.get("vendorProject")).lower(), text(item.get("product")).lower())
        if key not in COMPONENTS:
            continue
        component, product_pattern = COMPONENTS[key]
        cve = text(item.get("cveID"))
        if not re.fullmatch(r"CVE-\d{4}-\d{4,}", cve):
            continue
        try:
            record, status = get_record(cve), "ok"
        except Exception:  # a missing or unreadable record still lists the advisory, as Cannot tell
            record, status = {}, "record_unavailable"
        advisories.append({
            "cve_id": cve,
            "component": component,
            "name": text(item.get("vulnerabilityName")),
            "description": text(item.get("shortDescription")),
            "date_added": text(item.get("dateAdded")),
            "due_date": text(item.get("dueDate")),
            "known_ransomware": text(item.get("knownRansomwareCampaignUse")),
            "required_action": text(item.get("requiredAction")),
            "cve_url": f"https://www.cve.org/CVERecord?id={cve}",
            "record_status": status,
            "affected": readable_ranges(record, product_pattern) if record else [],
        })
    advisories.sort(key=lambda a: (a["date_added"], a["cve_id"]), reverse=True)
    return {
        "schema": 1,
        "generated_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sources": {
            "kev": {"url": KEV_URL, "catalog_version": text(kev.get("catalogVersion")), "date_released": text(kev.get("dateReleased"))},
            "cve": "https://github.com/CVEProject/cvelistV5",
        },
        "components": sorted({c for c, _ in COMPONENTS.values()}),
        "advisories": advisories,
    }


def main(argv):
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    args = parser.parse_args(argv)
    result = build(fetch_json(KEV_URL), lambda cve: fetch_json(cve_url(cve)), datetime.datetime.now(datetime.timezone.utc))
    with open(args.out, "w", encoding="utf-8", newline="\n") as out:
        json.dump(result, out, indent=1, ensure_ascii=False)
        out.write("\n")
    readable = sum(1 for a in result["advisories"] if a["affected"])
    print(f"{len(result['advisories'])} advisories for tracked components, {readable} with a readable version range")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
