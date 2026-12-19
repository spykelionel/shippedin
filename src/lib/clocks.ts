// The 24 and 72 hour reporting clocks, counted from the moment the maker became aware.

export const HOUR = 60 * 60 * 1000;

export type Clock = {
  label: string;
  hours: number;
  due: Date;
  sentAt: Date | null;
  state: "sent_on_time" | "sent_late" | "open" | "overdue";
  remainingMs: number; // until due, negative once overdue; 0 once sent
};

export function clock(label: string, hours: number, awareAt: string, sentAt: string | null, now: number): Clock {
  const due = new Date(Date.parse(awareAt) + hours * HOUR);
  const sent = sentAt ? new Date(sentAt) : null;
  if (sent) {
    return { label, hours, due, sentAt: sent, state: sent.getTime() <= due.getTime() ? "sent_on_time" : "sent_late", remainingMs: 0 };
  }
  const remainingMs = due.getTime() - now;
  return { label, hours, due, sentAt: null, state: remainingMs >= 0 ? "open" : "overdue", remainingMs };
}

export function clocks(incident: { aware_at: string; warning_sent_at: string | null; notification_sent_at: string | null }, now = Date.now()): Clock[] {
  return [
    clock("Early warning", 24, incident.aware_at, incident.warning_sent_at, now),
    clock("Vulnerability notification", 72, incident.aware_at, incident.notification_sent_at, now),
  ];
}

// "5 h 07 min" or "2 days 3 h". Always positive: the caller says "left" or "overdue".
export function duration(ms: number): string {
  const minutes = Math.floor(Math.abs(ms) / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days} ${days === 1 ? "day" : "days"} ${hours} h`;
  return `${hours} h ${String(mins).padStart(2, "0")} min`;
}

export function describeClock(c: Clock): string {
  switch (c.state) {
    case "sent_on_time":
      return "Sent on time";
    case "sent_late":
      return "Sent late";
    case "open":
      return `${duration(c.remainingMs)} left`;
    case "overdue":
      return `Overdue by ${duration(c.remainingMs)}`;
  }
}

// Shape as well as words.
export const CLOCK_MARK: Record<Clock["state"], string> = {
  sent_on_time: "✓",
  sent_late: "!",
  open: "◷",
  overdue: "✗",
};
