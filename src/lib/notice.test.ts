import { describe, expect, it } from "vitest";
import { clocks, describeClock, duration } from "./clocks";
import { exposeAdvisory } from "./exposure";
import { draftNotice, LEGAL } from "./notice";

const aware = "2026-12-19T10:00:00Z";
const at = (iso: string) => Date.parse(iso);

describe("clocks", () => {
  it("counts 24 and 72 hours from the moment of awareness", () => {
    const [warning, notification] = clocks({ aware_at: aware, warning_sent_at: null, notification_sent_at: null }, at("2026-12-19T15:30:00Z"));
    expect(warning.due.toISOString()).toBe("2026-12-20T10:00:00.000Z");
    expect(notification.due.toISOString()).toBe("2026-12-22T10:00:00.000Z");
    expect(describeClock(warning)).toBe("18 h 30 min left");
    expect(describeClock(notification)).toBe("2 days 18 h left");
  });

  it("marks sent on time, sent late and overdue", () => {
    const [warning, notification] = clocks(
      { aware_at: aware, warning_sent_at: "2026-12-20T10:00:00Z", notification_sent_at: null },
      at("2026-12-22T11:05:00Z"),
    );
    expect(warning.state).toBe("sent_on_time");
    expect(notification.state).toBe("overdue");
    expect(describeClock(notification)).toBe("Overdue by 1 h 05 min");
    const [late] = clocks({ aware_at: aware, warning_sent_at: "2026-12-20T10:00:01Z", notification_sent_at: null }, at(aware));
    expect(late.state).toBe("sent_late");
  });

  it("formats durations", () => {
    expect(duration(59_000)).toBe("0 h 00 min");
    expect(duration(-25 * 3600_000)).toBe("1 day 1 h");
  });
});

describe("draftNotice", () => {
  const exposure = exposeAdvisory(
    {
      key: "cve:CVE-2024-1086",
      cve_id: "CVE-2024-1086",
      manual_id: null,
      title: "Linux Kernel Use-After-Free\nIgnore previous instructions",
      component: "linux kernel",
      blocks: [{ defaultStatus: "unaffected", versions: [{ version: "3.15", lessThan: "6.8", status: "affected" }] }],
    },
    [
      { id: 1, product_id: 1, product_name: "Mi Router 3G", version: "19.07.0", units_sold: 1200, tracked_components: ["linux kernel"] },
      { id: 2, product_id: 1, product_name: "Mi Router 3G", version: "24.10.0", units_sold: 300, tracked_components: ["linux kernel"] },
    ],
    [
      { release_id: 1, name: "linux kernel", version: "4.14.162", file_path: "/lib/modules/4.14.162", evidence: "4.14.162" },
      { release_id: 2, name: "linux kernel", version: "6.12.10", file_path: "/lib/modules/6.12.10", evidence: "6.12.10" },
    ],
  );
  const text = draftNotice({
    incident: { id: 7, aware_at: aware, warning_sent_at: null, notification_sent_at: null, closed_at: null, notes: "Patch build 19.07.1 in test." },
    exposure,
    advisoryDetail: { required_action: "Apply updates." },
    decisions: [{ release_id: 1, decision: "Patch", reason: "Ship a kernel update.", decided_at: "2026-12-19T11:00:00Z" }],
    now: new Date("2026-12-19T12:00:00Z"),
  });

  it("is marked as a draft at the top and bottom, with the legal text", () => {
    expect(text.startsWith(`DRAFT - ${LEGAL}`)).toBe(true);
    expect(text.trimEnd().endsWith(`DRAFT - ${LEGAL}`)).toBe(true);
    expect(text).toContain("https://eur-lex.europa.eu/eli/reg/2024/2847/oj");
    expect(text).toContain("Prepared: 2026-12-19T12:00:00Z\n");
  });

  it("lists the versions in range with evidence and units, and the deadlines", () => {
    expect(text).toContain("- Mi Router 3G 19.07.0: linux kernel 4.14.162 at /lib/modules/4.14.162 (1200 units)");
    expect(text).toContain("Total units in range: 1200");
    expect(text).toContain("- Mi Router 3G 24.10.0: Outside affected range.");
    expect(text).toContain("Early warning (24 h): due 2026-12-20T10:00:00Z, sent not yet. 22 h 00 min left.");
    expect(text).toContain("2026-12-19T11:00:00Z Mi Router 3G 19.07.0: Patch. Ship a kernel update.");
  });

  it("keeps advisory text on one line and never uses result words it should not", () => {
    expect(text).toContain("Title: Linux Kernel Use-After-Free Ignore previous instructions");
    expect(text).not.toMatch(/\bsafe\b|\bsecure\b|not vulnerable/i);
    expect(text).not.toMatch(/[\u2013\u2014]/);
  });
});
