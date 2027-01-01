import type { Habit } from "./preferences.ts";
import { hasHabitRecords } from "./preferences.ts";
import type { Goal, GoalStatus } from "./goals.ts";
import { clampProgress } from "./goals.ts";

export const DAY_SCORE_MIN = 0;
export const DAY_SCORE_MAX = 10;

// Safety margin below Firestore's hard limit of 500 operations per WriteBatch.
export const FIRESTORE_SAFE_BATCH_LIMIT = 450;

type HabitRecordEntry = {
  prog: number | null;
  eng: number | null;
  pages: number | null;
  custom?: Record<string, number>;
};

/* ------------------------------------------------------------ day score */

export function parseDayScore(raw: string | number | null | undefined): number | null {
  if (raw == null) return null;
  if (typeof raw === "number") {
    return assertValidDayScore(raw);
  }
  const trimmed = raw.trim().replace(",", ".");
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return assertValidDayScore(parsed);
}

export function assertValidDayScore(score: number | null | undefined): number | null {
  if (score == null) return null;
  if (typeof score !== "number" || !Number.isFinite(score) || score < DAY_SCORE_MIN || score > DAY_SCORE_MAX) {
    throw new Error(`A nota do dia deve ser um número entre ${DAY_SCORE_MIN} e ${DAY_SCORE_MAX}.`);
  }
  return score;
}

/* -------------------------------------------------- custom habit values */

// Differentiates boolean habits (where 0 = "Não" is a valid explicit record)
// from numeric habits (where empty or 0 clears the optional entry).
export function applyCustomHabitValue(
  custom: Record<string, number>,
  habit: Pick<Habit, "id" | "unit">,
  value: number | null,
): Record<string, number> {
  const next = { ...custom };
  if (habit.unit === "boolean") {
    if (value == null) {
      delete next[habit.id];
    } else if (value === 0 || value === 1) {
      next[habit.id] = value;
    } else {
      throw new Error("Valor inválido para hábito booleano. Use 0 (Não) ou 1 (Sim).");
    }
    return next;
  }

  if (habit.unit === "time") {
    if (value == null) {
      delete next[habit.id];
    } else if (Number.isInteger(value) && value >= 0 && value <= 1439) {
      next[habit.id] = value;
    } else {
      throw new Error("Valor inválido para horário. Use um horário entre 00:00 e 23:59.");
    }
    return next;
  }

  if (value == null || value === 0) {
    delete next[habit.id];
  } else if (Number.isFinite(value) && value > 0) {
    next[habit.id] = value;
  } else {
    throw new Error("O valor do hábito deve ser maior ou igual a zero.");
  }
  return next;
}

/* ------------------------------------------------------- habit deletion */

export type HabitDeletionResult =
  | {
      ok: true;
      action: "deleted" | "disabled";
      habits: Habit[];
      habit: Habit;
      message: string;
    }
  | {
      ok: false;
      reason: "not_found" | "last_active" | "already_disabled_with_records";
      message: string;
    };

// Single source of truth for habit removal:
// - Habits WITH history are never destroyed or dropped; they are disabled to keep records intact.
// - Habits WITHOUT history are deleted permanently from preferences.
export function reconcileHabitDeletion(params: {
  habits: Habit[];
  habitId: string;
  days: HabitRecordEntry[];
  summaries: HabitRecordEntry[];
}): HabitDeletionResult {
  const { habits, habitId, days, summaries } = params;
  const target = habits.find((h) => h.id === habitId);
  if (!target) {
    return { ok: false, reason: "not_found", message: "Hábito não encontrado." };
  }

  const withRecords = hasHabitRecords(habitId, days, summaries);
  if (withRecords) {
    if (!target.enabled) {
      return {
        ok: false,
        reason: "already_disabled_with_records",
        message: `Hábito "${target.label}" já está desativado e possui registros históricos. O histórico foi preservado.`,
      };
    }
    const nextHabits = habits.map((h) => (h.id === habitId ? { ...h, enabled: false } : h));
    if (!nextHabits.some((h) => h.enabled)) {
      return {
        ok: false,
        reason: "last_active",
        message: "Você precisa manter pelo menos um hábito ativo. Crie ou ative outro antes de desativar este.",
      };
    }
    return {
      ok: true,
      action: "disabled",
      habits: nextHabits,
      habit: { ...target, enabled: false },
      message: `Hábito "${target.label}" possui registros históricos e foi desativado para preservar seus dados.`,
    };
  }

  const remaining = habits.filter((h) => h.id !== habitId);
  if (!remaining.some((h) => h.enabled)) {
    return {
      ok: false,
      reason: "last_active",
      message: "Você precisa manter pelo menos um hábito ativo. Crie ou ative outro antes de excluir este.",
    };
  }
  return {
    ok: true,
    action: "deleted",
    habits: remaining,
    habit: target,
    message: `Hábito "${target.label}" excluído definitivamente (sem histórico).`,
  };
}

// Rejects silent removals of habits that have history during batch preference saves.
export function assertPreferencesPreserveHistory(
  previousHabits: Habit[],
  nextHabits: Habit[],
  days: HabitRecordEntry[],
  summaries: HabitRecordEntry[],
): void {
  for (const old of previousHabits) {
    const updated = nextHabits.find((h) => h.id === old.id);
    if (!updated && hasHabitRecords(old.id, days, summaries)) {
      throw new Error(
        `Não é possível excluir "${old.label}" porque existem registros históricos. Desative-o para preservar seus dados.`,
      );
    }
    if (updated && updated.unit !== old.unit) {
      throw new Error("A unidade de um hábito existente não pode ser alterada. Crie outro hábito.");
    }
  }
}

/* ----------------------------------------------------- goal deletion plan */

export type GoalDeletionOp =
  | { kind: "unlink_child"; id: string }
  | { kind: "delete_task"; id: string }
  | { kind: "delete_update"; id: string }
  | { kind: "delete_goal"; id: string };

// Orders child unlinks and subcollection deletions before the parent goal delete,
// placing the parent goal delete strictly in the final chunk so Firestore security
// rules (isGoalOwner via get()) remain valid for every preceding batch.
export function planGoalDeletionBatches(params: {
  goalId: string;
  childGoalIds: string[];
  taskIds: string[];
  updateIds: string[];
  maxBatchSize?: number;
}): GoalDeletionOp[][] {
  const maxBatchSize = Math.max(1, Math.min(FIRESTORE_SAFE_BATCH_LIMIT, params.maxBatchSize ?? FIRESTORE_SAFE_BATCH_LIMIT));
  const unique = (ids: string[]) => [...new Set(ids.filter(Boolean))];

  const ops: GoalDeletionOp[] = [];
  for (const id of unique(params.childGoalIds)) {
    if (id !== params.goalId) ops.push({ kind: "unlink_child", id });
  }
  for (const id of unique(params.taskIds)) {
    ops.push({ kind: "delete_task", id });
  }
  for (const id of unique(params.updateIds)) {
    ops.push({ kind: "delete_update", id });
  }
  ops.push({ kind: "delete_goal", id: params.goalId });

  const batches: GoalDeletionOp[][] = [];
  for (let i = 0; i < ops.length; i += maxBatchSize) {
    batches.push(ops.slice(i, i + maxBatchSize));
  }
  return batches;
}

/* -------------------------------------------------- goal progress updates */

export function computeGoalProgressUpdate(
  goal: Pick<Goal, "trackingType" | "startValue" | "currentValue" | "targetValue" | "status">,
  inputValue: number,
  isQuantitative: boolean,
): { nextProgress: number; nextValue: number | null; nextStatus: GoalStatus } {
  if (!Number.isFinite(inputValue) || inputValue < 0) {
    throw new Error("Informe um valor numérico válido maior ou igual a zero.");
  }

  let nextProgress: number;
  let nextValue: number | null;

  if (isQuantitative) {
    nextValue = inputValue;
    const start = goal.startValue ?? 0;
    const target = goal.targetValue ?? 0;
    nextProgress = target > start ? clampProgress(((nextValue - start) / (target - start)) * 100) : 0;
  } else {
    if (inputValue > 100) {
      throw new Error("Informe um percentual entre 0 e 100.");
    }
    nextProgress = clampProgress(inputValue);
    nextValue = null;
  }

  const nextStatus: GoalStatus =
    nextProgress >= 100
      ? "completed"
      : nextProgress > 0 && goal.status === "not_started"
        ? "in_progress"
        : goal.status;

  return { nextProgress, nextValue, nextStatus };
}

/* --------------------------------------------------- goal hierarchy check */

export const MAX_GOAL_HIERARCHY_DEPTH = 20;

// Walks the ancestor chain to prevent self-links, 2-node cycles, and deep cycles
// (A -> B -> C -> A), bounding traversal depth against corrupted legacy records.
export async function assertNoGoalCycle(
  goalId: string,
  parentGoalId: string | null,
  getParentId: (id: string) => Promise<{ exists: boolean; parentGoalId: string | null }>,
  maxDepth = MAX_GOAL_HIERARCHY_DEPTH,
): Promise<void> {
  if (!parentGoalId) return;
  if (parentGoalId === goalId) {
    throw new Error("Uma meta não pode ser submeta de si mesma.");
  }

  const visited = new Set<string>([goalId]);
  let cursor: string | null = parentGoalId;
  let depth = 0;

  while (cursor) {
    if (visited.has(cursor)) {
      throw new Error("Não é possível criar uma relação circular entre metas.");
    }
    depth += 1;
    if (depth > maxDepth) {
      throw new Error(`Hierarquia de metas excede o limite máximo de ${maxDepth} níveis.`);
    }
    visited.add(cursor);

    const node = await getParentId(cursor);
    if (!node.exists) {
      throw new Error("A meta pai selecionada não existe mais.");
    }
    cursor = node.parentGoalId;
  }
}
