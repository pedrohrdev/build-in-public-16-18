// Pure browser-safe duration parser and markdown formatter (no node:fs / node:path).
import { activeHabits, type Preferences } from "./preferences";

export function parseDuration(input: string | null | undefined): number | null {
  if (!input) return null;
  const t = input.toLowerCase().replace(/[*`]/g, "").trim();
  if (!t || /^[-–—.\s]*$/.test(t)) return null;
  if (/^\d+([.,]\d+)?$/.test(t)) return Math.round(parseFloat(t.replace(",", ".")) * 60);

  const re = /(\d+(?:[.,]\d+)?)\s*(h(?:ours?|rs?)?|m(?:in(?:ute)?s?)?)?/g;
  let total = 0;
  let found = false;
  let lastUnit: "h" | "m" | null = null;
  for (const m of t.matchAll(re)) {
    const value = parseFloat(m[1].replace(",", "."));
    const unit = m[2]?.[0] as "h" | "m" | undefined;
    if (unit === "h") total += value * 60;
    else if (unit === "m" || lastUnit === "h") total += value;
    else continue;
    found = true;
    lastUnit = unit ?? "m";
  }
  return found ? Math.round(total) : null;
}

export function mdDuration(min: number | null): string {
  if (!min) return "";
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m}min`;
  return m ? `${h}hr${m}min` : `${h}hr`;
}

const cell = (s: string, width: number) => {
  const text = s.trim();
  const left = Math.max(1, Math.floor((width - text.length) / 2));
  return " ".repeat(left) + text.padEnd(Math.max(0, width - left));
};

const row = (label: string, today: string, month: string) => `|${cell(label, 17)}|${cell(today, 17)}|${cell(month, 23)}|`;

export function formatDayMarkdown(
  date: string,
  dayNumber: number | null,
  values: Record<string, number>,
  custom: Record<string, number>,
  learned: string,
  notes: string,
  preferences: Preferences,
  monthTotals: Record<string, number>,
): string {
  const [y, m, d] = date.split("-");
  const total = activeHabits(preferences)
    .filter((h) => h.unit === "min")
    .reduce((sum, h) => sum + (values[h.id] ?? 0), 0);
  return [
    `<!-- habits-v1: ${JSON.stringify(custom)} -->`,
    "```md",
    dayNumber != null ? `# Day ${dayNumber} — ${d}/${m}/${y}` : `# Day — ${d}/${m}/${y} (retroactive log)`,
    "",
    "## 📚 What I Learned Today",
    "",
    learned,
    "---",
    "",
    "## ⏱️ Study Time",
    "",
    "-------------------------------------------------------------",
    "|      Topic      |      Today      |      Month Total      |",
    "|-----------------|----------------:|----------------------:|",
    ...activeHabits(preferences).map((h) => {
      const val = values[h.id] ?? 0;
      const monthVal = monthTotals[h.id] ?? val;
      const label =
        h.id === "programming"
          ? "Programming"
          : h.id === "english"
            ? "English"
            : h.id === "reading"
              ? "Read"
              : `Custom: ${h.label.replace(/[|\r\n]/g, " ")}`;
      return row(label, h.unit === "min" ? mdDuration(val) : String(val), h.unit === "min" ? mdDuration(monthVal) : String(monthVal));
    }),
    "-------------------------------------------------------------",
    "",
    `**Total study time today: *${mdDuration(total) || "0min"}*`,
    "---",
    "",
    "## 💭 Notes",
    "",
    notes,
    "```",
    "",
  ].join("\n");
}

export function formatSummaryMarkdown(
  monthKey: string,
  values: Record<string, number>,
  custom: Record<string, number>,
  notes: string,
  preferences: Preferences,
): string {
  const [y, m] = monthKey.split("-");
  return [
    `<!-- habits-v1: ${JSON.stringify(custom)} -->`,
    "```md",
    `# Month Summary — ${m}/${y}`,
    "",
    "> Retroactive record: study totals for the whole month.",
    "> Days logged individually in this month are already part of these totals.",
    "",
    "-------------------------------------------------------------",
    "|      Topic      |      Month Total      |",
    "|-----------------|----------------------:|",
    ...activeHabits(preferences).map((h) => {
      const label =
        h.id === "programming"
          ? "Programming"
          : h.id === "english"
            ? "English"
            : h.id === "reading"
              ? "Read"
              : `Custom: ${h.label.replace(/[|\r\n]/g, " ")}`;
      const val = values[h.id] ?? 0;
      return `|${cell(label, 17)}|${cell(h.unit === "min" ? mdDuration(val) : String(val), 23)}|`;
    }),
    "-------------------------------------------------------------",
    "",
    "## 💭 Notes",
    "",
    notes,
    "```",
    "",
  ].join("\n");
}
