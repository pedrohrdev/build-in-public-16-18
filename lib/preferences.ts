export type HabitUnit =
  | "boolean"
  | "min"
  | "time"
  | "pages"
  | "count"
  | "liters"
  | "km"
  | "steps"
  | "calories"
  | "kg"
  | "currency"
  | "percent"
  | "rating";

type HabitUnitMeta = {
  id: HabitUnit;
  label: string;
  shortLabel: string;
  groupLabel: string;
  hint: string;
  placeholder: string;
  monthlyPlaceholder: string;
  inputKind: "boolean" | "duration" | "time" | "integer" | "decimal";
  max?: number;
  thresholds: [number, number, number];
  goalUnit: string;
  totalSuffix: string;
  aggregateMode: "sum" | "avg";
};

export const HABIT_UNIT_OPTIONS: HabitUnitMeta[] = [
  {
    id: "boolean",
    label: "Sim / Não (Check)",
    shortLabel: "Sim / Não",
    groupLabel: "Conclusões (Sim / Não)",
    hint: "sim ou não",
    placeholder: "Sim ou Não",
    monthlyPlaceholder: "15",
    inputKind: "boolean",
    max: 1,
    thresholds: [1, 1, 1],
    goalUnit: "dias",
    totalSuffix: "dias concluídos",
    aggregateMode: "sum",
  },
  {
    id: "min",
    label: "Tempo (min / h)",
    shortLabel: "Tempo",
    groupLabel: "Tempo",
    hint: "ex: 1h30 ou 45min",
    placeholder: "45min",
    monthlyPlaceholder: "20h",
    inputKind: "duration",
    thresholds: [30, 90, 180],
    goalUnit: "horas",
    totalSuffix: "de atividade registrada",
    aggregateMode: "sum",
  },
  {
    id: "time",
    label: "Horário (HH:MM)",
    shortLabel: "Horário",
    groupLabel: "Horários",
    hint: "hora fixa, ex: 07:30 ou 23:15",
    placeholder: "07:30",
    monthlyPlaceholder: "07:30",
    inputKind: "time",
    max: 1439,
    thresholds: [360, 540, 1260],
    goalUnit: "horário",
    totalSuffix: "média de horário",
    aggregateMode: "avg",
  },
  {
    id: "liters",
    label: "Litros (L)",
    shortLabel: "Litros",
    groupLabel: "Litros",
    hint: "litros, ex: 2,5",
    placeholder: "2,5",
    monthlyPlaceholder: "60",
    inputKind: "decimal",
    thresholds: [1, 2, 3],
    goalUnit: "L",
    totalSuffix: "litros registrados",
    aggregateMode: "sum",
  },
  {
    id: "pages",
    label: "Páginas",
    shortLabel: "Páginas",
    groupLabel: "Páginas",
    hint: "páginas",
    placeholder: "20",
    monthlyPlaceholder: "300",
    inputKind: "integer",
    thresholds: [5, 15, 30],
    goalUnit: "pág.",
    totalSuffix: "páginas",
    aggregateMode: "sum",
  },
  {
    id: "count",
    label: "Quantidade (vezes)",
    shortLabel: "Quantidade",
    groupLabel: "Quantidade",
    hint: "vezes",
    placeholder: "5",
    monthlyPlaceholder: "40",
    inputKind: "integer",
    thresholds: [1, 5, 15],
    goalUnit: "vezes",
    totalSuffix: "vezes",
    aggregateMode: "sum",
  },
  {
    id: "km",
    label: "Quilômetros (km)",
    shortLabel: "km",
    groupLabel: "Distância (km)",
    hint: "km, ex: 5,2",
    placeholder: "5",
    monthlyPlaceholder: "80",
    inputKind: "decimal",
    thresholds: [2, 5, 10],
    goalUnit: "km",
    totalSuffix: "quilômetros",
    aggregateMode: "sum",
  },
  {
    id: "steps",
    label: "Passos",
    shortLabel: "Passos",
    groupLabel: "Passos",
    hint: "passos",
    placeholder: "8000",
    monthlyPlaceholder: "200000",
    inputKind: "integer",
    thresholds: [3000, 7000, 12000],
    goalUnit: "passos",
    totalSuffix: "passos",
    aggregateMode: "sum",
  },
  {
    id: "calories",
    label: "Calorias (kcal)",
    shortLabel: "Calorias",
    groupLabel: "Calorias (kcal)",
    hint: "kcal",
    placeholder: "500",
    monthlyPlaceholder: "12000",
    inputKind: "integer",
    thresholds: [200, 500, 1000],
    goalUnit: "kcal",
    totalSuffix: "kcal",
    aggregateMode: "sum",
  },
  {
    id: "kg",
    label: "Quilos (kg)",
    shortLabel: "kg",
    groupLabel: "Peso / Carga (kg)",
    hint: "kg, ex: 74,5",
    placeholder: "70",
    monthlyPlaceholder: "70",
    inputKind: "decimal",
    thresholds: [1, 50, 100],
    goalUnit: "kg",
    totalSuffix: "kg (média)",
    aggregateMode: "avg",
  },
  {
    id: "currency",
    label: "Dinheiro (R$)",
    shortLabel: "R$",
    groupLabel: "Finanças (R$)",
    hint: "reais, ex: 150,50",
    placeholder: "100",
    monthlyPlaceholder: "1000",
    inputKind: "decimal",
    thresholds: [20, 100, 500],
    goalUnit: "R$",
    totalSuffix: "acumulados",
    aggregateMode: "sum",
  },
  {
    id: "percent",
    label: "Porcentagem (%)",
    shortLabel: "%",
    groupLabel: "Porcentagem (%)",
    hint: "0 a 100",
    placeholder: "80",
    monthlyPlaceholder: "80",
    inputKind: "decimal",
    max: 100,
    thresholds: [25, 60, 90],
    goalUnit: "%",
    totalSuffix: "em média",
    aggregateMode: "avg",
  },
  {
    id: "rating",
    label: "Nota (0 a 10)",
    shortLabel: "Nota 0-10",
    groupLabel: "Notas (0 a 10)",
    hint: "0 a 10, ex: 8,5",
    placeholder: "8",
    monthlyPlaceholder: "8",
    inputKind: "decimal",
    max: 10,
    thresholds: [4, 7, 9],
    goalUnit: "/10",
    totalSuffix: "média geral",
    aggregateMode: "avg",
  },
];

export const HABIT_UNIT_META: Record<HabitUnit, HabitUnitMeta> = Object.fromEntries(
  HABIT_UNIT_OPTIONS.map((opt) => [opt.id, opt]),
) as Record<HabitUnit, HabitUnitMeta>;

const isHabitUnit = (value: unknown): value is HabitUnit =>
  typeof value === "string" && value in HABIT_UNIT_META;

export type Habit = { id: string; label: string; unit: HabitUnit; enabled: boolean };
export type Preferences = { version: 1; name: string; github: boolean; habits: Habit[] };

export const BUILTIN_HABITS: Habit[] = [
  { id: "programming", label: "Programação", unit: "min", enabled: true },
  { id: "english", label: "Inglês", unit: "min", enabled: true },
  { id: "reading", label: "Leitura", unit: "pages", enabled: true },
];

export const DEFAULT_PREFERENCES: Preferences = {
  version: 1,
  name: "",
  github: true,
  habits: [],
};

export const activeHabits = (p: Preferences) => p.habits.filter((h) => h.enabled);
export const fieldName = (id: string) => (id === "reading" ? "pages" : id);

export function validatePreferences(value: unknown): Preferences {
  const p = value as Preferences;
  if (
    !p ||
    p.version !== 1 ||
    typeof p.name !== "string" ||
    p.name.trim().length > 60 ||
    typeof p.github !== "boolean" ||
    !Array.isArray(p.habits) ||
    p.habits.length > 30
  ) {
    throw new Error("Configuração inválida. Use até 30 hábitos e um nome de até 60 caracteres.");
  }
  const ids = new Set<string>();
  const labels = new Set<string>();
  const habits = p.habits.map((h) => {
    if (
      !h ||
      typeof h.id !== "string" ||
      !/^(programming|english|reading|custom-[a-z0-9-]{1,50})$/.test(h.id) ||
      ids.has(h.id) ||
      typeof h.label !== "string" ||
      !h.label.trim() ||
      h.label.trim().length > 40 ||
      labels.has(h.label.trim().toLowerCase()) ||
      !isHabitUnit(h.unit) ||
      typeof h.enabled !== "boolean"
    ) {
      throw new Error("Cada hábito precisa de um nome único de até 40 caracteres e uma unidade válida.");
    }
    const builtin = BUILTIN_HABITS.find((b) => b.id === h.id);
    if (builtin && (builtin.unit !== h.unit || builtin.label !== h.label)) {
      throw new Error("Os hábitos originais mantêm seus nomes e unidades para preservar o histórico.");
    }
    ids.add(h.id);
    labels.add(h.label.trim().toLowerCase());
    return { id: h.id, label: h.label.trim(), unit: h.unit, enabled: h.enabled };
  });
  if (!habits.some((h) => h.enabled)) throw new Error("Escolha pelo menos um hábito para acompanhar.");
  return { version: 1, name: p.name.trim(), github: p.github, habits };
}

export const habitAmount = (
  d: { prog: number | null; eng: number | null; pages: number | null; custom?: Record<string, number> },
  id: string,
) => (id === "programming" ? d.prog : id === "english" ? d.eng : id === "reading" ? d.pages : d.custom?.[id]) ?? 0;

const isBuiltinHabitId = (id: string) =>
  id === "programming" || id === "english" || id === "reading";

type HabitRecordEntry = {
  prog: number | null;
  eng: number | null;
  pages: number | null;
  custom?: Record<string, number>;
};

export function hasHabitRecords(
  id: string,
  days: HabitRecordEntry[],
  summaries: HabitRecordEntry[],
): boolean {
  const hasEntry = (entry: HabitRecordEntry) => {
    if (id === "programming") return entry.prog != null && entry.prog > 0;
    if (id === "english") return entry.eng != null && entry.eng > 0;
    if (id === "reading") return entry.pages != null && entry.pages > 0;
    return entry.custom != null && Object.prototype.hasOwnProperty.call(entry.custom, id);
  };
  return days.some(hasEntry) || summaries.some(hasEntry);
}

export function stripUnusedBuiltinHabits(
  habits: Habit[],
  days: HabitRecordEntry[],
  summaries: HabitRecordEntry[],
): Habit[] {
  return habits.filter((h) => !isBuiltinHabitId(h.id) || h.enabled || hasHabitRecords(h.id, days, summaries));
}

export function parseHabitValue(
  rawInput: string,
  habit: Pick<Habit, "label" | "unit">,
  parseDurationFn: (s: string) => number | null,
): number | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  const meta = HABIT_UNIT_META[habit.unit];
  if (meta.inputKind === "boolean") {
    const low = raw.toLowerCase();
    if (low === "1" || low === "sim" || low === "s" || low === "true" || low === "yes" || low === "on") return 1;
    if (low === "0" || low === "nao" || low === "não" || low === "n" || low === "false" || low === "no") return 0;
    throw new Error(`Valor inválido para ${habit.label}. Escolha Sim ou Não.`);
  }

  if (meta.inputKind === "duration") {
    const parsed = parseDurationFn(raw);
    if (parsed == null || !Number.isFinite(parsed) || parsed < 0 || parsed > 10000000 || raw.startsWith("-")) {
      throw new Error(`Valor inválido para ${habit.label}. Use formato como 2h30 ou 45min.`);
    }
    return parsed;
  }

  if (meta.inputKind === "time") {
    const match = raw.match(/^(\d{1,2}):(\d{2})$/) ?? raw.match(/^(\d{1,2})h(\d{2})?$/i);
    if (!match) {
      throw new Error(`Valor inválido para ${habit.label}. Use formato HH:MM, como 07:30 ou 23:15.`);
    }
    const hh = Number(match[1]);
    const mm = match[2] != null ? Number(match[2]) : 0;
    if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
      throw new Error(`Horário inválido para ${habit.label}. Use um horário entre 00:00 e 23:59.`);
    }
    return hh * 60 + mm;
  }

  const normalized = raw.replace(/\s+/g, "").replace(/^R\$\s*/i, "").replace(",", ".");
  const value = Number(normalized);
  const maxAllowed = meta.max ?? 10000000;

  if (
    raw.startsWith("-") ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > maxAllowed ||
    (meta.inputKind === "integer" && !Number.isInteger(value))
  ) {
    if (meta.inputKind === "integer") {
      throw new Error(`Valor inválido para ${habit.label}. Use um número inteiro maior ou igual a zero.`);
    }
    if (meta.max != null) {
      throw new Error(`Valor inválido para ${habit.label}. Use um número entre 0 e ${meta.max}.`);
    }
    throw new Error(`Valor inválido para ${habit.label}. Use um número válido (${meta.hint}).`);
  }

  return Math.round(value * 100) / 100;
}

export function formatHabit(value: number, unit: HabitUnit) {
  if (unit === "boolean") return value >= 1 ? "Sim" : "Não";
  if (unit === "time") {
    const clamped = ((Math.round(value) % 1440) + 1440) % 1440;
    const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
    const mm = String(clamped % 60).padStart(2, "0");
    return `${hh}:${mm}`;
  }
  if (unit === "pages") return `${Math.round(value).toLocaleString("pt-BR")} pág.`;
  if (unit === "count") {
    const n = Math.round(value);
    return `${n.toLocaleString("pt-BR")} ${n === 1 ? "vez" : "vezes"}`;
  }
  if (unit === "liters") return `${(Math.round(value * 100) / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} L`;
  if (unit === "km") return `${(Math.round(value * 100) / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} km`;
  if (unit === "steps") return `${Math.round(value).toLocaleString("pt-BR")} passos`;
  if (unit === "calories") return `${Math.round(value).toLocaleString("pt-BR")} kcal`;
  if (unit === "kg") return `${(Math.round(value * 100) / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} kg`;
  if (unit === "currency") {
    const rounded = Math.round(value * 100) / 100;
    return `R$ ${rounded.toLocaleString("pt-BR", {
      minimumFractionDigits: rounded % 1 !== 0 ? 2 : 0,
      maximumFractionDigits: 2,
    })}`;
  }
  if (unit === "percent") return `${(Math.round(value * 10) / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  if (unit === "rating") return `${(Math.round(value * 10) / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}/10`;
  const hours = Math.floor(value / 60);
  const minutes = Math.round(value % 60);
  return hours ? `${hours}h${minutes ? `${minutes}min` : ""}` : `${minutes}min`;
}

export function formatHabitInputValue(amount: number, unit: HabitUnit): string {
  if (unit === "boolean") return amount >= 1 ? "1" : "";
  if (unit === "time") return formatHabit(amount, "time");
  if (!amount) return "";
  if (unit === "min") return formatHabit(amount, "min");
  return String(Math.round(amount * 100) / 100).replace(".", ",");
}
