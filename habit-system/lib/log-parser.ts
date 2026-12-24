// Pure browser-safe markdown & backup parser (no node:fs / node:path).
import { formatDuration } from "./format";
import { activeHabits, type Preferences } from "./preferences";
import type { DayLite, SummaryLite } from "./dashboard";

const MONTHS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];
const DAILY_FILE = /^(\d{1,2}-)+\d{1,2}-\d{4}\.md$/;
const SUMMARY_FILE = /^month-summary-(\d{2})-(\d{4})\.md$/;
const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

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

function firstInt(s: string | undefined): number | null {
  const m = s?.match(/\d+/);
  return m ? parseInt(m[0], 10) : null;
}

function cleanText(s: string): string {
  return s
    .split("\n")
    .map((l) => l.trimEnd().replace(/^\s*--\s+/, ""))
    .filter((l) => !/^\s*(-{1,3}|\.|—)\s*$/.test(l))
    .join("\n")
    .trim();
}

function stripFence(raw: string): string {
  return raw.replace(/^\s*```\w*\s*\n/, "").replace(/\n\s*```\s*$/, "");
}

function sections(body: string): Map<string, string> {
  const map = new Map<string, string>();
  let current: string | null = null;
  let buf: string[] = [];
  for (const line of body.split("\n")) {
    const h = line.match(/^##\s+(.*)$/);
    if (h) {
      if (current) map.set(current, buf.join("\n"));
      current = h[1].replace(/[^\p{L}\p{N}\s]/gu, "").trim().toLowerCase();
      buf = [];
    } else if (current) buf.push(line);
  }
  if (current) map.set(current, buf.join("\n"));
  return map;
}

function findSection(map: Map<string, string>, prefix: string): string {
  for (const [k, v] of map) if (k.startsWith(prefix)) return v;
  return "";
}

function readCustom(raw: string): Record<string, number> {
  const match = raw.match(/<!-- habits-v1: (.+) -->/);
  if (!match) return {};
  try {
    const data = JSON.parse(match[1]);
    return Object.fromEntries(
      Object.entries(data).filter(
        ([id, value]) => /^custom-[a-z0-9-]+$/.test(id) && typeof value === "number" && Number.isFinite(value) && value >= 0,
      ),
    ) as Record<string, number>;
  } catch {
    return {};
  }
}

export function parseMarkdownEntry(files: { name: string; relPath: string; raw: string }[]): {
  days: DayLite[];
  summaries: SummaryLite[];
  ignored: string[];
} {
  const days: DayLite[] = [];
  const summaries: SummaryLite[] = [];
  const ignored: string[] = [];

  for (const { name, relPath, raw } of files) {
    const summaryMatch = name.match(SUMMARY_FILE);
    if (summaryMatch) {
      let prog: number | null = null;
      let eng: number | null = null;
      let pages: number | null = null;
      for (const line of stripFence(raw).split("\n")) {
        const cells = line.split("|").map((c) => c.trim());
        if (cells.length < 4) continue;
        const label = cells[1].toLowerCase();
        if (label === "programming") prog = parseDuration(cells[2]);
        else if (label === "english") eng = parseDuration(cells[2]);
        else if (label === "read") pages = firstInt(cells[2]);
      }
      summaries.push({
        key: `${summaryMatch[2]}-${summaryMatch[1]}`,
        prog,
        eng,
        pages,
        notes: cleanText(findSection(sections(stripFence(raw)), "notes")),
        file: relPath,
        raw,
        custom: readCustom(raw),
      });
      continue;
    }

    if (!DAILY_FILE.test(name)) {
      ignored.push(relPath);
      continue;
    }

    const parts = name.replace(/\.md$/, "").split("-").map(Number);
    const year = parts[parts.length - 1];
    let month = parts[parts.length - 2];
    let dayNums = parts.slice(0, -2);
    const fileWarnings: string[] = [];

    const header = raw.split("\n").find((l) => /^#\s*Day/i.test(l.trim())) ?? "";
    const headerDates = [...header.matchAll(/(\d{1,2})\/(\d{1,2})\/(\d{4})/g)];
    const dirSegments = relPath.split("/").slice(0, -1).map((s) => s.toLowerCase());
    const folderName = dirSegments[dirSegments.length - 1] ?? "";
    const folderMonth = MONTHS.indexOf(folderName) + 1;

    if (folderMonth && folderMonth !== month) {
      const h = headerDates.find((d) => Number(d[2]) === folderMonth);
      if (h) {
        fileWarnings.push(`Nome do arquivo diz mês ${pad(month)}, usando ${h[0]} pelo título/pasta`);
        month = folderMonth;
        dayNums = [Number(h[1])];
      } else {
        fileWarnings.push(`Mês do nome do arquivo (${pad(month)}) diferente da pasta`);
      }
    }

    const headerNums = (
      header.match(/Day\s+([\d,\s\-–]+?)\s*[—–-]\s*\d{1,2}[\/,]/i)?.[1] ??
      header.match(/Day\s+(\d+)/i)?.[1] ??
      ""
    )
      .split(/[^\d]+/)
      .filter(Boolean)
      .map(Number);

    const body = stripFence(raw);
    const warnings: string[] = [];
    let prog: number | null = null;
    let eng: number | null = null;
    let pages: number | null = null;
    let totalMin: number | null = null;
    let score: number | null = null;
    let study = "";
    let learned = "";
    let notes = "";
    const custom = readCustom(raw);

    if (/\|\s*(Programming|English|Read)\s*\|/i.test(body) || /<!-- habits-v1: /.test(raw)) {
      for (const line of body.split("\n")) {
        const cells = line.split("|").map((c) => c.trim());
        if (cells.length < 4) continue;
        const [label, today] = [cells[1].toLowerCase(), cells[2]];
        if (label === "programming") prog = parseDuration(today);
        else if (label === "english") eng = parseDuration(today);
        else if (label === "read") pages = firstInt(today);
      }
      const total = body.match(/Total study time today:(.*)/i);
      if (total) totalMin = parseDuration(total[1]);
      const secs = sections(body);
      learned = cleanText(findSection(secs, "what i learned").replace(/-{5,}[\s\S]*/, ""));
      notes = cleanText(findSection(secs, "notes"));
      const sum = (prog ?? 0) + (eng ?? 0);
      if (totalMin == null && (prog != null || eng != null)) totalMin = sum;
      else if (totalMin != null && sum > 0 && totalMin !== sum && !Object.keys(custom).length) {
        warnings.push(`"Total study time" (${formatDuration(totalMin)}) diferente de programação + inglês (${formatDuration(sum)})`);
      }
    } else if (/^##\s+(Study|Note of the Day|Time)/im.test(body)) {
      const secs = sections(body);
      const preamble = cleanText(body.replace(/^#\s.*$/m, "").split(/^##\s/m)[0]);
      study = cleanText(findSection(secs, "study")) || preamble;
      learned = cleanText(findSection(secs, "i learned"));
      totalMin = parseDuration(cleanText(findSection(secs, "time")));
      score = firstInt(findSection(secs, "note of the day"));
      const dur = "(\\d+[^,.;)]*?(?:min(?:ute)?s?|hours?|hrs?|h)\\b(?:\\s*(?:and\\s*)?\\d+\\s*(?:min(?:ute)?s?|m)\\b)?)";
      const pm = study.match(new RegExp(`programming for ${dur}`, "i"));
      const em = study.match(new RegExp(`English for ${dur}`, "i")) ?? study.match(new RegExp(`English\\s*\\(${dur}\\)`, "i"));
      const pg = study.match(/read (\d+) pages/i);
      if (pm) prog = parseDuration(pm[1]);
      if (em) eng = parseDuration(em[1]);
      if (pg) pages = parseInt(pg[1], 10);
      if (prog == null && totalMin != null) {
        prog = Math.max(0, totalMin - (eng ?? 0));
        if (totalMin > 0) warnings.push("Programação estimada a partir do campo Time");
      }
    } else {
      study = cleanText(body.replace(/^#.*$/m, ""));
    }

    const dates = dayNums.map((d) => isoDate(year, month, d));
    const grouped = dates.length > 1;
    if (grouped) fileWarnings.push(`Arquivo agrupa ${dates.length} dias; horas não são divididas entre eles`);
    const minutes = Math.max((prog ?? 0) + (eng ?? 0), totalMin ?? 0);
    const studied = minutes > 0 || (pages ?? 0) > 0 || Object.values(custom).some((v) => v > 0);

    dates.forEach((date, i) => {
      let dayStudy = study;
      if (grouped) {
        const line = raw.split("\n").find((l) => new RegExp(`^\\s*${dayNums[i]}\\s*[-–—:]\\s+`).test(l));
        if (line) dayStudy = line.replace(/^\s*\d+\s*[-–—:]\s+/, "").trim();
      }
      days.push({
        date,
        dayNumber: headerNums.length === dates.length ? headerNums[i] : i === 0 ? (headerNums[0] ?? null) : null,
        prog,
        eng,
        pages,
        minutes,
        score,
        studied,
        study: dayStudy,
        learned,
        notes,
        raw,
        file: relPath,
        warnings: [...fileWarnings, ...warnings],
        groupedWith: dates.filter((d) => d !== date),
        custom,
      });
    });
  }

  // Deduplicate keeping last occurrence per date/key
  const dayMap = new Map<string, DayLite>();
  for (const d of days) dayMap.set(d.date, d);
  const sumMap = new Map<string, SummaryLite>();
  for (const s of summaries) sumMap.set(s.key, s);

  return {
    days: [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
    summaries: [...sumMap.values()].sort((a, b) => a.key.localeCompare(b.key)),
    ignored,
  };
}

export function parseExportJson(jsonText: string): { days: DayLite[]; summaries: SummaryLite[] } {
  const parsed = JSON.parse(jsonText) as { days?: unknown[]; monthSummaries?: unknown[]; summaries?: unknown[] };
  const rawDays = Array.isArray(parsed.days) ? parsed.days : [];
  const rawSummaries = Array.isArray(parsed.monthSummaries)
    ? parsed.monthSummaries
    : Array.isArray(parsed.summaries)
      ? parsed.summaries
      : [];

  const days: DayLite[] = [];
  for (const item of rawDays) {
    const d = item as Record<string, unknown>;
    if (typeof d.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) continue;
    const prog = asOptNum(d.prog ?? d.programmingMin);
    const eng = asOptNum(d.eng ?? d.englishMin);
    const pages = asOptNum(d.pages ?? d.pagesRead);
    const totalMin = asOptNum(d.minutes ?? d.totalMin);
    const minutes = Math.max((prog ?? 0) + (eng ?? 0), totalMin ?? 0);
    const custom = sanitizeCustom(d.custom);
    const studied = typeof d.studied === "boolean" ? d.studied : minutes > 0 || (pages ?? 0) > 0 || Object.values(custom).some((v) => v > 0);
    days.push({
      date: d.date,
      dayNumber: typeof d.dayNumber === "number" && Number.isInteger(d.dayNumber) && d.dayNumber >= 0 ? d.dayNumber : null,
      prog,
      eng,
      pages,
      minutes,
      score: asOptNum(d.score),
      studied,
      study: typeof d.study === "string" ? d.study : "",
      learned: typeof d.learned === "string" ? d.learned : "",
      notes: typeof d.notes === "string" ? d.notes : "",
      raw: typeof d.raw === "string" ? d.raw : "",
      file: typeof d.file === "string" ? d.file : `import/${d.date}.md`,
      warnings: Array.isArray(d.warnings) ? d.warnings.filter((w): w is string => typeof w === "string") : [],
      groupedWith: Array.isArray(d.groupedWith) ? d.groupedWith.filter((g): g is string => typeof g === "string") : [],
      custom,
    });
  }

  const summaries: SummaryLite[] = [];
  for (const item of rawSummaries) {
    const s = item as Record<string, unknown>;
    if (typeof s.key !== "string" || !/^\d{4}-\d{2}$/.test(s.key)) continue;
    summaries.push({
      key: s.key,
      prog: asOptNum(s.prog ?? s.programmingMin),
      eng: asOptNum(s.eng ?? s.englishMin),
      pages: asOptNum(s.pages),
      notes: typeof s.notes === "string" ? s.notes : "",
      file: typeof s.file === "string" ? s.file : `import/month-summary-${s.key}.md`,
      raw: typeof s.raw === "string" ? s.raw : "",
      custom: sanitizeCustom(s.custom),
    });
  }

  return { days, summaries };
}

function asOptNum(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return null;
  return v;
}

function sanitizeCustom(v: unknown): Record<string, number> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  return Object.fromEntries(
    Object.entries(v as Record<string, unknown>)
      .filter(([k, val]) => /^custom-[a-z0-9-]+$/.test(k) && typeof val === "number" && Number.isFinite(val) && val >= 0)
      .slice(0, 30),
  ) as Record<string, number>;
}

// Same markdown formatting as app/actions.ts so exported/viewed "raw" matches original logs.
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
