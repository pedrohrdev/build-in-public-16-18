"use client";

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from "firebase/firestore";
import { db } from "./firebase";
import { handleFirestoreError, OperationType } from "./firestore-errors";
import { DEFAULT_PREFERENCES, stripUnusedBuiltinHabits, validatePreferences, type Preferences } from "./preferences";
import { assertNoGoalCycle, assertValidDayScore, planGoalDeletionBatches } from "./integrity";
import type { DayLite, Report, SummaryLite } from "./dashboard";
import type { Goal, GoalPeriod, GoalStatus, GoalTask, GoalTrackingType, GoalUpdate } from "./goals";
import { GOAL_BOUNDS, clampProgress } from "./goals";

// Bounds mirrored verbatim from firebase-blueprint.json & firestore.rules
const MAX_NAME = 60;
const MAX_HABITS = 30;
const MAX_TEXT = 20000;
const MAX_RAW = 50000;
const MAX_FILE = 300;
const MAX_WARNINGS = 20;
const MAX_GROUPED = 31;
const MAX_NUM = 10000000;

const clampStr = (s: unknown, max: number) => (typeof s === "string" ? s.slice(0, max) : "");
const clampOptNum = (v: unknown, max = MAX_NUM): number | null => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return null;
  return Math.min(v, max);
};
const clampOptInt = (v: unknown, max = 100000): number | null => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) return null;
  return Math.min(v, max);
};
const clampCustom = (custom: Record<string, number> | undefined): Record<string, number> => {
  if (!custom || typeof custom !== "object") return {};
  return Object.fromEntries(
    Object.entries(custom)
      .filter(([k, v]) => /^custom-[a-z0-9-]{1,50}$/.test(k) && typeof v === "number" && Number.isFinite(v) && v >= 0)
      .slice(0, MAX_HABITS)
      .map(([k, v]) => [k, Math.min(v, MAX_NUM)]),
  );
};

function sanitizeDayFields(day: DayLite) {
  const prog = clampOptNum(day.prog);
  const eng = clampOptNum(day.eng);
  const pages = clampOptNum(day.pages);
  const minutes = Math.min(MAX_NUM, Math.max(0, Number.isFinite(day.minutes) ? day.minutes : (prog ?? 0) + (eng ?? 0)));
  const custom = clampCustom(day.custom);
  return {
    dayNumber: clampOptInt(day.dayNumber, 100000),
    prog,
    eng,
    pages,
    minutes,
    score: assertValidDayScore(day.score),
    studied: Boolean(day.studied || minutes > 0 || (pages ?? 0) > 0 || Object.values(custom).some((v) => v > 0)),
    study: clampStr(day.study, MAX_TEXT),
    learned: clampStr(day.learned, MAX_TEXT),
    notes: clampStr(day.notes, MAX_TEXT),
    raw: clampStr(day.raw, MAX_RAW),
    file: clampStr(day.file, MAX_FILE),
    warnings: Array.isArray(day.warnings) ? day.warnings.filter((w) => typeof w === "string").slice(0, MAX_WARNINGS) : [],
    groupedWith: Array.isArray(day.groupedWith)
      ? day.groupedWith.filter((g) => typeof g === "string").slice(0, MAX_GROUPED)
      : [],
    custom,
  };
}

function sanitizeSummaryFields(summary: SummaryLite) {
  return {
    prog: clampOptNum(summary.prog),
    eng: clampOptNum(summary.eng),
    pages: clampOptNum(summary.pages),
    notes: clampStr(summary.notes, MAX_TEXT),
    file: clampStr(summary.file, MAX_FILE),
    raw: clampStr(summary.raw, MAX_RAW),
    custom: clampCustom(summary.custom),
  };
}

function docToDayLite(data: Record<string, unknown>): DayLite {
  return {
    date: String(data.date ?? ""),
    dayNumber: typeof data.dayNumber === "number" ? data.dayNumber : null,
    prog: typeof data.prog === "number" ? data.prog : null,
    eng: typeof data.eng === "number" ? data.eng : null,
    pages: typeof data.pages === "number" ? data.pages : null,
    minutes: typeof data.minutes === "number" ? data.minutes : 0,
    score: typeof data.score === "number" ? data.score : null,
    studied: Boolean(data.studied),
    study: typeof data.study === "string" ? data.study : "",
    learned: typeof data.learned === "string" ? data.learned : "",
    notes: typeof data.notes === "string" ? data.notes : "",
    raw: typeof data.raw === "string" ? data.raw : "",
    file: typeof data.file === "string" ? data.file : "",
    warnings: Array.isArray(data.warnings) ? data.warnings.filter((w): w is string => typeof w === "string") : [],
    groupedWith: Array.isArray(data.groupedWith) ? data.groupedWith.filter((g): g is string => typeof g === "string") : [],
    custom: clampCustom(data.custom as Record<string, number> | undefined),
  };
}

function docToSummaryLite(data: Record<string, unknown>): SummaryLite {
  return {
    key: String(data.key ?? ""),
    prog: typeof data.prog === "number" ? data.prog : null,
    eng: typeof data.eng === "number" ? data.eng : null,
    pages: typeof data.pages === "number" ? data.pages : null,
    notes: typeof data.notes === "string" ? data.notes : "",
    file: typeof data.file === "string" ? data.file : "",
    raw: typeof data.raw === "string" ? data.raw : "",
    custom: clampCustom(data.custom as Record<string, number> | undefined),
  };
}

export async function loadUserData(uid: string): Promise<{
  preferences: Preferences;
  configured: boolean;
  hasPrefsDoc: boolean;
  days: DayLite[];
  summaries: SummaryLite[];
}> {
  const prefsPath = `users/${uid}/settings/preferences`;
  const daysPath = `users/${uid}/days`;
  const summariesPath = `users/${uid}/monthSummaries`;

  let preferences: Preferences = DEFAULT_PREFERENCES;
  let configured = false;
  let hasPrefsDoc = false;

  try {
    const snap = await getDoc(doc(db, prefsPath));
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      hasPrefsDoc = true;
      configured = Boolean(data.configured);
      try {
        preferences = validatePreferences({
          version: 1,
          name: typeof data.name === "string" ? data.name : "",
          github: Boolean(data.github),
          habits: Array.isArray(data.habits) ? data.habits : DEFAULT_PREFERENCES.habits,
        });
      } catch {
        preferences = DEFAULT_PREFERENCES;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, prefsPath);
  }

  let days: DayLite[] = [];
  try {
    const q = query(collection(db, daysPath), where("ownerId", "==", uid), limit(2000));
    const snap = await getDocs(q);
    days = snap.docs.map((d) => docToDayLite(d.data() as Record<string, unknown>)).sort((a, b) => a.date.localeCompare(b.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, daysPath);
  }

  let summaries: SummaryLite[] = [];
  try {
    const q = query(collection(db, summariesPath), where("ownerId", "==", uid), limit(200));
    const snap = await getDocs(q);
    summaries = snap.docs
      .map((d) => docToSummaryLite(d.data() as Record<string, unknown>))
      .sort((a, b) => a.key.localeCompare(b.key));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, summariesPath);
  }

  const cleanedHabits = stripUnusedBuiltinHabits(preferences.habits, days, summaries);
  if (cleanedHabits.length !== preferences.habits.length) {
    preferences = { ...preferences, habits: cleanedHabits };
    if (hasPrefsDoc && preferences.habits.some((h) => h.enabled)) {
      void saveUserPreferences(uid, preferences, configured, true).catch(() => {});
    }
  }
  if (!preferences.habits.some((h) => h.enabled)) {
    configured = false;
  }

  return { preferences, configured, hasPrefsDoc, days, summaries };
}

export async function saveUserPreferences(uid: string, prefs: Preferences, configured: boolean, exists: boolean) {
  const valid = validatePreferences(prefs);
  const path = `users/${uid}/settings/preferences`;
  const ref = doc(db, path);
  const fields = {
    name: valid.name.slice(0, MAX_NAME),
    github: valid.github,
    configured,
    habits: valid.habits.slice(0, MAX_HABITS),
    updatedAt: serverTimestamp(),
  };
  try {
    if (exists) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        version: 1,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function createCloudDay(uid: string, day: DayLite) {
  const path = `users/${uid}/days/${day.date}`;
  const ref = doc(db, path);
  const fields = sanitizeDayFields(day);
  try {
    await setDoc(ref, {
      ownerId: uid,
      date: day.date,
      ...fields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudDay(uid: string, day: DayLite) {
  const path = `users/${uid}/days/${day.date}`;
  const ref = doc(db, path);
  const fields = sanitizeDayFields(day);
  try {
    await updateDoc(ref, {
      ...fields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createCloudMonthSummary(uid: string, summary: SummaryLite) {
  const path = `users/${uid}/monthSummaries/${summary.key}`;
  const ref = doc(db, path);
  const fields = sanitizeSummaryFields(summary);
  try {
    await setDoc(ref, {
      ownerId: uid,
      key: summary.key,
      ...fields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudDay(uid: string, date: string) {
  const path = `users/${uid}/days/${date}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* ------------------------------------------------------------------- goals */

const toMillis = (v: unknown): number | undefined => {
  if (typeof v === "number") return v;
  if (v && typeof v === "object" && "toMillis" in v && typeof (v as { toMillis: unknown }).toMillis === "function") {
    return (v as { toMillis: () => number }).toMillis();
  }
  return undefined;
};

const clampGoalNum = (v: unknown): number | null => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return null;
  return Math.min(v, GOAL_BOUNDS.MAX_NUM);
};

function sanitizeGoalFields(goal: Goal) {
  return {
    title: clampStr(goal.title.trim(), GOAL_BOUNDS.MAX_TITLE),
    description: clampStr(goal.description.trim(), GOAL_BOUNDS.MAX_DESCRIPTION),
    period: goal.period,
    year: Math.min(2100, Math.max(2000, Math.round(goal.year))),
    startDate: goal.startDate,
    endDate: goal.endDate,
    category: clampStr(goal.category.trim(), GOAL_BOUNDS.MAX_CATEGORY),
    parentGoalId: goal.parentGoalId ? clampStr(goal.parentGoalId, 128) : null,
    status: goal.status,
    trackingType: goal.trackingType,
    progress: clampProgress(goal.progress),
    startValue: clampGoalNum(goal.startValue),
    currentValue: clampGoalNum(goal.currentValue),
    targetValue: clampGoalNum(goal.targetValue),
    unit: clampStr(goal.unit.trim(), GOAL_BOUNDS.MAX_UNIT),
    linkedHabitId: goal.linkedHabitId ? clampStr(goal.linkedHabitId, 60) : null,
    notes: clampStr(goal.notes.trim(), GOAL_BOUNDS.MAX_NOTES),
  };
}

function docToGoal(id: string, data: Record<string, unknown>): Goal {
  const period = String(data.period ?? "annual") as GoalPeriod;
  const status = String(data.status ?? "not_started") as GoalStatus;
  const trackingType = String(data.trackingType ?? "percentage") as GoalTrackingType;
  return {
    id: typeof data.id === "string" ? data.id : id,
    title: typeof data.title === "string" ? data.title : "",
    description: typeof data.description === "string" ? data.description : "",
    period: ["annual", "quarterly", "monthly", "weekly", "daily", "custom"].includes(period) ? period : "annual",
    year: typeof data.year === "number" ? data.year : new Date().getFullYear(),
    startDate: typeof data.startDate === "string" ? data.startDate : "2027-01-01",
    endDate: typeof data.endDate === "string" ? data.endDate : "2027-12-31",
    category: typeof data.category === "string" ? data.category : "Outros",
    parentGoalId: typeof data.parentGoalId === "string" && data.parentGoalId ? data.parentGoalId : null,
    status: ["not_started", "in_progress", "completed", "paused"].includes(status) ? status : "not_started",
    trackingType: trackingType === "quantitative" ? "quantitative" : "percentage",
    progress: typeof data.progress === "number" ? clampProgress(data.progress) : 0,
    startValue: clampGoalNum(data.startValue),
    currentValue: clampGoalNum(data.currentValue),
    targetValue: clampGoalNum(data.targetValue),
    unit: typeof data.unit === "string" ? data.unit : "",
    linkedHabitId: typeof data.linkedHabitId === "string" && data.linkedHabitId ? data.linkedHabitId : null,
    notes: typeof data.notes === "string" ? data.notes : "",
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

function docToTask(id: string, goalId: string, data: Record<string, unknown>): GoalTask {
  return {
    id,
    goalId: typeof data.goalId === "string" ? data.goalId : goalId,
    title: typeof data.title === "string" ? data.title : "",
    description: typeof data.description === "string" ? data.description : "",
    completed: Boolean(data.completed),
    dueDate: typeof data.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.dueDate) ? data.dueDate : null,
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

function docToUpdate(id: string, goalId: string, data: Record<string, unknown>): GoalUpdate {
  return {
    id,
    goalId: typeof data.goalId === "string" ? data.goalId : goalId,
    date: typeof data.date === "string" ? data.date : "",
    progress: typeof data.progress === "number" ? clampProgress(data.progress) : 0,
    value: clampGoalNum(data.value),
    note: typeof data.note === "string" ? data.note : "",
    createdAt: toMillis(data.createdAt),
  };
}

export async function loadGoals(uid: string): Promise<Goal[]> {
  const path = `users/${uid}/goals`;
  try {
    const q = query(collection(db, path), where("ownerId", "==", uid), limit(500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => docToGoal(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudGoal(uid: string, goal: Goal) {
  const path = `users/${uid}/goals/${goal.id}`;
  const ref = doc(db, path);
  const fields = sanitizeGoalFields(goal);
  try {
    await setDoc(ref, {
      ownerId: uid,
      id: goal.id,
      ...fields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudGoal(uid: string, goal: Goal) {
  const path = `users/${uid}/goals/${goal.id}`;
  const ref = doc(db, path);
  const fields = sanitizeGoalFields(goal);
  try {
    if (!fields.parentGoalId) {
      await updateDoc(ref, {
        ...fields,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    await runTransaction(db, async (tx) => {
      await assertNoGoalCycle(goal.id, fields.parentGoalId, async (id) => {
        const snap = await tx.get(doc(db, `users/${uid}/goals/${id}`));
        if (!snap.exists()) return { exists: false, parentGoalId: null };
        const data = snap.data() as Record<string, unknown>;
        return {
          exists: true,
          parentGoalId: typeof data.parentGoalId === "string" && data.parentGoalId ? data.parentGoalId : null,
        };
      });
      tx.update(ref, {
        ...fields,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes("circular") || error.message.includes("si mesma") || error.message.includes("não existe mais") || error.message.includes("limite máximo"))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function listDocsPaged(collectionPath: string, uid: string, pageSize = 400): Promise<QueryDocumentSnapshot<DocumentData>[]> {
  const results: QueryDocumentSnapshot<DocumentData>[] = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
  while (true) {
    const q: Query<DocumentData> = cursor
      ? query(collection(db, collectionPath), where("ownerId", "==", uid), startAfter(cursor), limit(pageSize))
      : query(collection(db, collectionPath), where("ownerId", "==", uid), limit(pageSize));
    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    if (snap.empty) break;
    results.push(...snap.docs);
    if (snap.size < pageSize) break;
    cursor = snap.docs[snap.docs.length - 1];
  }
  return results;
}

export type GoalDeletionSummary = {
  deletedTasks: number;
  deletedUpdates: number;
  unlinkedChildren: number;
  batchesCommitted: number;
};

// Deletes a goal together with its subcollections (tasks, updates) and unlinks
// direct child goals (setting parentGoalId: null). Uses a single atomic WriteBatch
// when total operations fit within Firestore's limit; otherwise chunks safely so
// the parent goal document is deleted strictly in the final batch.
export async function deleteCloudGoal(uid: string, goalId: string): Promise<GoalDeletionSummary> {
  const goalsPath = `users/${uid}/goals`;
  const goalPath = `${goalsPath}/${goalId}`;
  const tasksPath = `${goalPath}/tasks`;
  const updatesPath = `${goalPath}/updates`;

  let taskIds: string[] = [];
  let updateIds: string[] = [];
  let childGoalIds: string[] = [];

  try {
    const [taskDocs, updateDocs, allGoalDocs] = await Promise.all([
      listDocsPaged(tasksPath, uid),
      listDocsPaged(updatesPath, uid),
      listDocsPaged(goalsPath, uid),
    ]);
    taskIds = taskDocs.map((d) => d.id);
    updateIds = updateDocs.map((d) => d.id);
    childGoalIds = allGoalDocs
      .filter((d) => d.id !== goalId && (d.data() as Record<string, unknown>).parentGoalId === goalId)
      .map((d) => d.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, goalPath);
  }

  const batches = planGoalDeletionBatches({ goalId, childGoalIds, taskIds, updateIds });
  let committedBatches = 0;
  let committedOps = 0;
  const totalOps = childGoalIds.length + taskIds.length + updateIds.length + 1;

  for (const ops of batches) {
    const batch = writeBatch(db);
    for (const op of ops) {
      if (op.kind === "unlink_child") {
        batch.update(doc(db, `${goalsPath}/${op.id}`), {
          parentGoalId: null,
          updatedAt: serverTimestamp(),
        });
      } else if (op.kind === "delete_task") {
        batch.delete(doc(db, `${tasksPath}/${op.id}`));
      } else if (op.kind === "delete_update") {
        batch.delete(doc(db, `${updatesPath}/${op.id}`));
      } else {
        batch.delete(doc(db, goalPath));
      }
    }
    try {
      await batch.commit();
      committedBatches += 1;
      committedOps += ops.length;
    } catch (error) {
      if (committedBatches > 0) {
        const msg = error instanceof Error ? error.message : String(error);
        throw new Error(
          `Exclusão parcialmente aplicada (${committedOps}/${totalOps} operações concluídas; a meta principal foi mantida para evitar registros órfãos). Recarregue e tente novamente. Detalhe: ${msg}`,
        );
      }
      handleFirestoreError(error, OperationType.DELETE, goalPath);
    }
  }

  return {
    deletedTasks: taskIds.length,
    deletedUpdates: updateIds.length,
    unlinkedChildren: childGoalIds.length,
    batchesCommitted: committedBatches,
  };
}

// Atomically updates a goal document and creates its progress snapshot in a single WriteBatch.
export async function recordCloudGoalProgressAtomic(uid: string, goal: Goal, update: GoalUpdate) {
  const goalPath = `users/${uid}/goals/${goal.id}`;
  const updatePath = `${goalPath}/updates/${update.id}`;
  const batch = writeBatch(db);
  batch.update(doc(db, goalPath), {
    ...sanitizeGoalFields(goal),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, updatePath), {
    ownerId: uid,
    goalId: update.goalId,
    date: update.date,
    progress: clampProgress(update.progress),
    value: clampGoalNum(update.value),
    note: clampStr(update.note.trim(), GOAL_BOUNDS.MAX_UPDATE_NOTE),
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, goalPath);
  }
}

export async function loadGoalDetails(uid: string, goalId: string): Promise<{ tasks: GoalTask[]; updates: GoalUpdate[] }> {
  const tasksPath = `users/${uid}/goals/${goalId}/tasks`;
  const updatesPath = `users/${uid}/goals/${goalId}/updates`;
  let tasks: GoalTask[] = [];
  let updates: GoalUpdate[] = [];

  try {
    const q = query(collection(db, tasksPath), where("ownerId", "==", uid), limit(300));
    const snap = await getDocs(q);
    tasks = snap.docs
      .map((d) => docToTask(d.id, goalId, d.data() as Record<string, unknown>))
      .sort((a, b) => Number(a.completed) - Number(b.completed) || (a.createdAt ?? 0) - (b.createdAt ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, tasksPath);
  }

  try {
    const q = query(collection(db, updatesPath), where("ownerId", "==", uid), limit(300));
    const snap = await getDocs(q);
    updates = snap.docs
      .map((d) => docToUpdate(d.id, goalId, d.data() as Record<string, unknown>))
      .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt ?? 0) - (b.createdAt ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, updatesPath);
  }

  return { tasks, updates };
}

export async function createCloudGoalTask(uid: string, task: GoalTask) {
  const path = `users/${uid}/goals/${task.goalId}/tasks/${task.id}`;
  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      goalId: task.goalId,
      title: clampStr(task.title.trim(), GOAL_BOUNDS.MAX_TASK_TITLE),
      description: clampStr(task.description.trim(), GOAL_BOUNDS.MAX_TASK_DESCRIPTION),
      completed: Boolean(task.completed),
      dueDate: task.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(task.dueDate) ? task.dueDate : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudGoalTask(uid: string, task: GoalTask) {
  const path = `users/${uid}/goals/${task.goalId}/tasks/${task.id}`;
  try {
    await updateDoc(doc(db, path), {
      title: clampStr(task.title.trim(), GOAL_BOUNDS.MAX_TASK_TITLE),
      description: clampStr(task.description.trim(), GOAL_BOUNDS.MAX_TASK_DESCRIPTION),
      completed: Boolean(task.completed),
      dueDate: task.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(task.dueDate) ? task.dueDate : null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudGoalTask(uid: string, goalId: string, taskId: string) {
  const path = `users/${uid}/goals/${goalId}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createCloudGoalUpdate(uid: string, update: GoalUpdate) {
  const path = `users/${uid}/goals/${update.goalId}/updates/${update.id}`;
  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      goalId: update.goalId,
      date: update.date,
      progress: clampProgress(update.progress),
      value: clampGoalNum(update.value),
      note: clampStr(update.note.trim(), GOAL_BOUNDS.MAX_UPDATE_NOTE),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudGoalUpdate(uid: string, goalId: string, updateId: string) {
  const path = `users/${uid}/goals/${goalId}/updates/${updateId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function buildReportFromCloud(days: DayLite[], summaries: SummaryLite[], fallbackIgnored: string[] = []): Report {
  const seen = new Map<string, number>();
  for (const d of days) seen.set(d.date, (seen.get(d.date) ?? 0) + 1);
  const duplicates = [...seen].filter(([, n]) => n > 1).map(([date]) => date);

  const missing: string[] = [];
  if (days.length) {
    const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
    const cur = new Date(sorted[0].date + "T00:00:00Z");
    const end = new Date(sorted[sorted.length - 1].date + "T00:00:00Z");
    while (cur <= end) {
      const iso = cur.toISOString().slice(0, 10);
      if (!seen.has(iso)) missing.push(iso);
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
  }

  const warningsByFile = new Map<string, { file: string; dates: string[]; warnings: string[] }>();
  for (const d of days) {
    if (!d.warnings.length) continue;
    const key = d.file || d.date;
    const existing = warningsByFile.get(key) ?? { file: key, dates: [], warnings: [] };
    existing.dates.push(d.date);
    for (const w of d.warnings) if (!existing.warnings.includes(w)) existing.warnings.push(w);
    warningsByFile.set(key, existing);
  }

  return {
    root: "Firebase Firestore",
    files: new Set([...days.map((d) => d.file || d.date), ...summaries.map((s) => s.file || s.key)]).size,
    ignored: fallbackIgnored,
    duplicates,
    missing,
    warnings: [...warningsByFile.values()],
  };
}
