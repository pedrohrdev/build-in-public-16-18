import type { DayLite, SummaryLite } from "./dashboard";
import { computeExtras } from "./dashboard";
import { addDays, monthEnd } from "./format";
import { habitAmount, type Habit } from "./preferences";

export type GoalPeriod = "annual" | "quarterly" | "monthly" | "weekly" | "daily" | "custom";
export type GoalStatus = "not_started" | "in_progress" | "completed" | "paused";
export type DisplayGoalStatus = GoalStatus | "overdue";
export type GoalTrackingType = "percentage" | "quantitative";

export type Goal = {
  id: string;
  title: string;
  description: string;
  period: GoalPeriod;
  year: number;
  startDate: string;
  endDate: string;
  category: string;
  parentGoalId: string | null;
  status: GoalStatus;
  trackingType: GoalTrackingType;
  progress: number;
  startValue: number | null;
  currentValue: number | null;
  targetValue: number | null;
  unit: string;
  linkedHabitId: string | null;
  notes: string;
  createdAt?: number;
  updatedAt?: number;
};

export type GoalTask = {
  id: string;
  goalId: string;
  title: string;
  description: string;
  completed: boolean;
  dueDate: string | null;
  createdAt?: number;
  updatedAt?: number;
};

export type GoalUpdate = {
  id: string;
  goalId: string;
  date: string;
  progress: number;
  value: number | null;
  note: string;
  createdAt?: number;
};

export const GOAL_BOUNDS = {
  MAX_TITLE: 120,
  MAX_DESCRIPTION: 5000,
  MAX_CATEGORY: 60,
  MAX_UNIT: 40,
  MAX_NOTES: 10000,
  MAX_TASK_TITLE: 160,
  MAX_TASK_DESCRIPTION: 2000,
  MAX_UPDATE_NOTE: 1000,
  MAX_NUM: 100000000,
} as const;

export const PERIOD_OPTIONS: { id: GoalPeriod; label: string; plural: string }[] = [
  { id: "annual", label: "Anual", plural: "Anuais" },
  { id: "quarterly", label: "Trimestral", plural: "Trimestrais" },
  { id: "monthly", label: "Mensal", plural: "Mensais" },
  { id: "weekly", label: "Semanal", plural: "Semanais" },
  { id: "daily", label: "Diária", plural: "Diárias" },
  { id: "custom", label: "Personalizada", plural: "Personalizadas" },
];

export const PERIOD_LABEL: Record<GoalPeriod, string> = {
  annual: "Anual",
  quarterly: "Trimestral",
  monthly: "Mensal",
  weekly: "Semanal",
  daily: "Diária",
  custom: "Personalizada",
};

export const SUGGESTED_CATEGORIES = [
  "Carreira",
  "Estudos",
  "Saúde",
  "Finanças",
  "Projetos",
  "Desenvolvimento pessoal",
  "Outros",
];

export const STATUS_META: Record<DisplayGoalStatus, { label: string; color: string; bg: string; border: string }> = {
  not_started: {
    label: "Não iniciada",
    color: "#b5c0cf",
    bg: "rgba(130, 149, 170, 0.14)",
    border: "rgba(130, 149, 170, 0.28)",
  },
  in_progress: {
    label: "Em andamento",
    color: "#7bb5f5",
    bg: "rgba(106, 169, 239, 0.14)",
    border: "rgba(106, 169, 239, 0.32)",
  },
  completed: {
    label: "Concluída",
    color: "#69d6a0",
    bg: "rgba(84, 207, 152, 0.14)",
    border: "rgba(84, 207, 152, 0.32)",
  },
  paused: {
    label: "Pausada",
    color: "#f0a07a",
    bg: "rgba(235, 138, 93, 0.14)",
    border: "rgba(235, 138, 93, 0.32)",
  },
  overdue: {
    label: "Atrasada",
    color: "#e5968e",
    bg: "rgba(229, 150, 142, 0.14)",
    border: "rgba(229, 150, 142, 0.35)",
  },
};

export const STORED_STATUS_OPTIONS: { id: GoalStatus; label: string }[] = [
  { id: "not_started", label: "Não iniciada" },
  { id: "in_progress", label: "Em andamento" },
  { id: "completed", label: "Concluída" },
  { id: "paused", label: "Pausada" },
];

export const CATEGORY_COLORS = ["#6aa9ef", "#54cf98", "#eb8a5d", "#e88fb3", "#91b9e6", "#d8b46e", "#a29be0"];

export function categoryColor(name: string, allCategories: string[]): string {
  const idx = allCategories.indexOf(name);
  if (idx >= 0) return CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return CATEGORY_COLORS[Math.abs(hash) % CATEGORY_COLORS.length];
}

export function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
  return `${prefix}-${rand}`;
}

export function suggestedChildPeriod(parent: GoalPeriod): GoalPeriod {
  if (parent === "annual") return "quarterly";
  if (parent === "quarterly") return "monthly";
  if (parent === "monthly") return "weekly";
  if (parent === "weekly") return "daily";
  return "custom";
}

export function defaultDatesForPeriod(period: GoalPeriod, year: number, today: string): { startDate: string; endDate: string } {
  const y = String(year);
  const currentYear = Number(today.slice(0, 4));
  if (period === "annual") return { startDate: `${y}-01-01`, endDate: `${y}-12-31` };
  if (period === "quarterly") {
    const m = currentYear === year ? Number(today.slice(5, 7)) : 1;
    const qStartMonth = Math.floor((m - 1) / 3) * 3 + 1;
    const qEndMonth = qStartMonth + 2;
    const startKey = `${y}-${String(qStartMonth).padStart(2, "0")}`;
    const endKey = `${y}-${String(qEndMonth).padStart(2, "0")}`;
    return { startDate: `${startKey}-01`, endDate: monthEnd(endKey) };
  }
  if (period === "monthly") {
    const monthKey = currentYear === year ? today.slice(0, 7) : `${y}-01`;
    return { startDate: `${monthKey}-01`, endDate: monthEnd(monthKey) };
  }
  if (period === "weekly") {
    const start = currentYear === year ? today : `${y}-01-01`;
    return { startDate: start, endDate: addDays(start, 6) };
  }
  if (period === "daily") {
    const d = currentYear === year ? today : `${y}-01-01`;
    return { startDate: d, endDate: d };
  }
  const base = currentYear === year ? today : `${y}-01-01`;
  return { startDate: base, endDate: addDays(base, 30) };
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.max(0, Math.min(100, value)) * 10) / 10;
}

export function formatGoalValue(value: number | null | undefined, unit: string): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 100) / 100;
  const formatted = rounded.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  const u = unit.trim();
  if (!u) return formatted;
  if (u === "R$" || u === "US$" || u === "$") return `${u} ${formatted}`;
  if (u === "%") return `${formatted}%`;
  return `${formatted} ${u}`;
}

export function isMinuteUnit(unit: string): boolean {
  const norm = unit.trim().toLowerCase();
  return norm === "min" || norm === "mins" || norm === "minuto" || norm === "minutos";
}

export function computeHabitTotalInRange(
  habitId: string,
  startDate: string,
  endDate: string,
  unit: string,
  days: DayLite[],
  summaries: SummaryLite[],
  habits: Habit[],
): { rawTotal: number; convertedTotal: number; habit: Habit | undefined } {
  const habit = habits.find((h) => h.id === habitId);
  if (!habit) return { rawTotal: 0, convertedTotal: 0, habit: undefined };

  let rawTotal = 0;
  for (const d of days) {
    if (d.date >= startDate && d.date <= endDate) {
      rawTotal += habitAmount(d, habitId);
    }
  }

  // Include monthly summary extras only when the full month falls within the goal range
  const extras = computeExtras(days, summaries);
  for (const e of extras) {
    const mStart = `${e.key}-01`;
    const mEnd = monthEnd(e.key);
    if (mStart >= startDate && mEnd <= endDate) {
      rawTotal +=
        habitId === "programming"
          ? e.prog
          : habitId === "english"
            ? e.eng
            : habitId === "reading"
              ? e.pages
              : e.custom?.[habitId] ?? 0;
    }
  }

  const convertedTotal =
    habit.unit === "min" && !isMinuteUnit(unit)
      ? Math.round((rawTotal / 60) * 10) / 10
      : Math.round(rawTotal * 10) / 10;

  return { rawTotal, convertedTotal, habit };
}

export type ResolvedGoal = {
  progress: number;
  currentValue: number | null;
  targetValue: number | null;
  startValue: number;
  unitLabel: string;
  displayStatus: DisplayGoalStatus;
  isOverdue: boolean;
  linkedHabit: Habit | undefined;
  habitContribution: number | null;
};

export function resolveGoalMetrics(
  goal: Goal,
  days: DayLite[],
  summaries: SummaryLite[],
  habits: Habit[],
  today: string,
): ResolvedGoal {
  const startValue = goal.startValue ?? 0;
  const targetValue = goal.targetValue;
  const linkedHabit = goal.linkedHabitId ? habits.find((h) => h.id === goal.linkedHabitId) : undefined;
  let habitContribution: number | null = null;
  let currentValue = goal.currentValue;
  let unitLabel = goal.unit;
  let progress = clampProgress(goal.progress);

  if (linkedHabit && goal.linkedHabitId) {
    const { convertedTotal } = computeHabitTotalInRange(
      goal.linkedHabitId,
      goal.startDate,
      goal.endDate,
      goal.unit,
      days,
      summaries,
      habits,
    );
    habitContribution = convertedTotal;
    currentValue = Math.round((startValue + convertedTotal) * 10) / 10;
    if (!unitLabel.trim()) {
      unitLabel = linkedHabit.unit === "min" ? "horas" : linkedHabit.unit === "pages" ? "pág." : "vezes";
    }
    if (targetValue != null && targetValue > 0) {
      progress = clampProgress(((startValue + convertedTotal) / targetValue) * 100);
    }
  } else if (goal.trackingType === "quantitative" && targetValue != null && targetValue > 0) {
    const curr = currentValue ?? startValue;
    const span = targetValue - startValue;
    if (span > 0) {
      progress = clampProgress(((curr - startValue) / span) * 100);
    } else {
      progress = clampProgress((curr / targetValue) * 100);
    }
  }

  if (goal.status === "completed") {
    progress = Math.max(progress, 100);
  }

  const isOverdue = goal.endDate < today && goal.status !== "completed" && goal.status !== "paused";
  const displayStatus: DisplayGoalStatus = isOverdue ? "overdue" : goal.status;

  return {
    progress,
    currentValue,
    targetValue,
    startValue,
    unitLabel,
    displayStatus,
    isOverdue,
    linkedHabit,
    habitContribution,
  };
}

export function getAncestorChain(goalId: string, goals: Goal[]): Goal[] {
  const byId = new Map(goals.map((g) => [g.id, g]));
  const chain: Goal[] = [];
  const visited = new Set<string>([goalId]);
  let cur = byId.get(goalId);
  while (cur?.parentGoalId) {
    if (visited.has(cur.parentGoalId)) break;
    visited.add(cur.parentGoalId);
    const parent = byId.get(cur.parentGoalId);
    if (!parent) break;
    chain.unshift(parent);
    cur = parent;
  }
  return chain;
}

export function getDirectChildren(goalId: string, goals: Goal[]): Goal[] {
  return goals
    .filter((g) => g.parentGoalId === goalId)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title));
}

export function getDescendantIds(goalId: string, goals: Goal[]): Set<string> {
  const childrenMap = new Map<string, string[]>();
  for (const g of goals) {
    if (!g.parentGoalId) continue;
    const arr = childrenMap.get(g.parentGoalId) ?? [];
    arr.push(g.id);
    childrenMap.set(g.parentGoalId, arr);
  }
  const visited = new Set<string>();
  const stack = [...(childrenMap.get(goalId) ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    for (const childId of childrenMap.get(id) ?? []) stack.push(childId);
  }
  return visited;
}

export function wouldCreateCycle(goalId: string | null, candidateParentId: string | null, goals: Goal[]): boolean {
  if (!candidateParentId) return false;
  if (!goalId) return false;
  if (candidateParentId === goalId) return true;
  const descendants = getDescendantIds(goalId, goals);
  return descendants.has(candidateParentId);
}

export function countAllDescendants(goalId: string, goals: Goal[]): number {
  return getDescendantIds(goalId, goals).size;
}

export function collectCategories(goals: Goal[]): string[] {
  const seen = new Set<string>(SUGGESTED_CATEGORIES);
  for (const g of goals) {
    const c = g.category.trim();
    if (c) seen.add(c);
  }
  return [...seen];
}

export function validateGoalPayload(draft: Omit<Goal, "createdAt" | "updatedAt">, allGoals: Goal[]): Goal {
  const title = draft.title.trim();
  if (!title) throw new Error("Informe o nome da meta.");
  if (title.length > GOAL_BOUNDS.MAX_TITLE) throw new Error(`O nome deve ter no máximo ${GOAL_BOUNDS.MAX_TITLE} caracteres.`);

  const category = draft.category.trim();
  if (!category) throw new Error("Escolha ou crie uma categoria.");
  if (category.length > GOAL_BOUNDS.MAX_CATEGORY) throw new Error(`A categoria deve ter no máximo ${GOAL_BOUNDS.MAX_CATEGORY} caracteres.`);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(draft.endDate)) {
    throw new Error("Informe datas válidas de início e término.");
  }
  if (draft.endDate < draft.startDate) {
    throw new Error("A data de término não pode ser anterior à data de início.");
  }

  const parentGoalId = draft.parentGoalId?.trim() || null;
  if (parentGoalId && wouldCreateCycle(draft.id, parentGoalId, allGoals)) {
    throw new Error("Não é possível criar uma relação circular entre metas.");
  }

  const targetValue = draft.targetValue != null && Number.isFinite(draft.targetValue) ? draft.targetValue : null;
  const startValue = draft.startValue != null && Number.isFinite(draft.startValue) ? draft.startValue : null;
  const currentValue = draft.currentValue != null && Number.isFinite(draft.currentValue) ? draft.currentValue : null;

  if (draft.trackingType === "quantitative" && (targetValue == null || targetValue <= 0)) {
    throw new Error("Para metas quantitativas, informe um valor-alvo maior que zero.");
  }

  if (
    (startValue != null && (startValue < 0 || startValue > GOAL_BOUNDS.MAX_NUM)) ||
    (currentValue != null && (currentValue < 0 || currentValue > GOAL_BOUNDS.MAX_NUM)) ||
    (targetValue != null && (targetValue < 0 || targetValue > GOAL_BOUNDS.MAX_NUM))
  ) {
    throw new Error("Os valores numéricos devem ser maiores ou iguais a zero.");
  }

  const year = Math.min(2100, Math.max(2000, Math.round(draft.year || Number(draft.startDate.slice(0, 4)))));
  const progress = clampProgress(draft.status === "completed" ? 100 : draft.progress);

  return {
    id: draft.id,
    title,
    description: draft.description.trim().slice(0, GOAL_BOUNDS.MAX_DESCRIPTION),
    period: draft.period,
    year,
    startDate: draft.startDate,
    endDate: draft.endDate,
    category,
    parentGoalId,
    status: draft.status,
    trackingType: draft.trackingType,
    progress,
    startValue: draft.trackingType === "quantitative" ? (startValue ?? 0) : null,
    currentValue: draft.trackingType === "quantitative" ? (currentValue ?? startValue ?? 0) : null,
    targetValue: draft.trackingType === "quantitative" ? targetValue : null,
    unit: draft.unit.trim().slice(0, GOAL_BOUNDS.MAX_UNIT),
    linkedHabitId: draft.linkedHabitId?.trim() || null,
    notes: draft.notes.trim().slice(0, GOAL_BOUNDS.MAX_NOTES),
  };
}
