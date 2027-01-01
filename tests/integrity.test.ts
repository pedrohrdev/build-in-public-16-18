import test from "node:test";
import assert from "node:assert/strict";
import { hasHabitRecords, parseHabitValue, type Habit } from "../lib/preferences.ts";
import {
  DAY_SCORE_MAX,
  DAY_SCORE_MIN,
  FIRESTORE_SAFE_BATCH_LIMIT,
  applyCustomHabitValue,
  assertPreferencesPreserveHistory,
  assertValidDayScore,
  computeGoalProgressUpdate,
  parseDayScore,
  planGoalDeletionBatches,
  reconcileHabitDeletion,
} from "../lib/integrity.ts";
import type { Goal } from "../lib/goals.ts";

const boolHabit: Habit = { id: "custom-meditate", label: "Meditar", unit: "boolean", enabled: true };
const numHabit: Habit = { id: "custom-water", label: "Água", unit: "liters", enabled: true };
const progHabit: Habit = { id: "programming", label: "Programação", unit: "min", enabled: true };

const noopDuration = () => null;

const baseGoal: Pick<Goal, "trackingType" | "startValue" | "currentValue" | "targetValue" | "status"> = {
  trackingType: "percentage",
  startValue: null,
  currentValue: null,
  targetValue: null,
  status: "not_started",
};

/* ----------------------------------------------------- boolean value 0 */

test("saving boolean habit value 0 preserves the key instead of removing it", () => {
  const saved = applyCustomHabitValue({}, boolHabit, 0);
  assert.equal(saved[boolHabit.id], 0);
  assert.equal(Object.hasOwn(saved, boolHabit.id), true);

  const savedYes = applyCustomHabitValue(saved, boolHabit, 1);
  assert.equal(savedYes[boolHabit.id], 1);

  const cleared = applyCustomHabitValue(savedYes, boolHabit, null);
  assert.equal(Object.hasOwn(cleared, boolHabit.id), false);

  assert.throws(() => applyCustomHabitValue({}, boolHabit, 2));
});

test("editing a day preserves boolean 0 while clearing numeric 0 or null", () => {
  const initial = { [boolHabit.id]: 1, [numHabit.id]: 2.5 };

  const parsedNo = parseHabitValue("não", boolHabit, noopDuration);
  assert.equal(parsedNo, 0);

  const afterBoolEdit = applyCustomHabitValue(initial, boolHabit, parsedNo);
  assert.equal(afterBoolEdit[boolHabit.id], 0);
  assert.equal(afterBoolEdit[numHabit.id], 2.5);
  // Original object must not be mutated
  assert.equal(initial[boolHabit.id], 1);

  // Editing another habit on the same day keeps boolean 0 intact
  const afterNumericClear = applyCustomHabitValue(afterBoolEdit, numHabit, 0);
  assert.equal(afterNumericClear[boolHabit.id], 0);
  assert.equal(Object.hasOwn(afterNumericClear, numHabit.id), false);

  // Null clears numeric habit too, and negative numeric value is rejected
  const afterNumericNull = applyCustomHabitValue(afterBoolEdit, numHabit, null);
  assert.equal(Object.hasOwn(afterNumericNull, numHabit.id), false);
  assert.throws(() => applyCustomHabitValue(afterBoolEdit, numHabit, -1));

  // Boolean 0 still counts as an existing historical record
  assert.equal(
    hasHabitRecords(boolHabit.id, [{ prog: null, eng: null, pages: null, custom: afterNumericClear }], []),
    true,
  );
});

/* ------------------------------------------- habit deletion & history */

test("disabling a habit with historical records preserves history instead of deleting", () => {
  const habits: Habit[] = [progHabit, boolHabit];
  const days = [{ prog: null, eng: null, pages: null, custom: { [boolHabit.id]: 0 } }];

  const result = reconcileHabitDeletion({ habits, habitId: boolHabit.id, days, summaries: [] });
  assert.equal(result.ok, true);
  assert.equal(result.action, "disabled");
  assert.equal(result.habits.length, 2);
  assert.equal(result.habits.find((h) => h.id === boolHabit.id)?.enabled, false);
  assert.equal(result.habits.find((h) => h.id === progHabit.id)?.enabled, true);

  // Trying to delete/disable it again while already disabled with records is rejected explicitly
  const second = reconcileHabitDeletion({ habits: result.habits, habitId: boolHabit.id, days, summaries: [] });
  assert.equal(second.ok, false);
  assert.equal(second.reason, "already_disabled_with_records");
});

test("monthly summary records also protect a habit from deletion", () => {
  const habits: Habit[] = [progHabit, numHabit];
  const summaries = [{ prog: null, eng: null, pages: null, custom: { [numHabit.id]: 15 } }];

  const result = reconcileHabitDeletion({ habits, habitId: numHabit.id, days: [], summaries });
  assert.equal(result.ok, true);
  assert.equal(result.action, "disabled");
  assert.equal(result.habits.find((h) => h.id === numHabit.id)?.enabled, false);
});

test("deleting a habit without history removes it permanently unless it is the last active", () => {
  const habits: Habit[] = [progHabit, numHabit];

  const deleted = reconcileHabitDeletion({ habits, habitId: numHabit.id, days: [], summaries: [] });
  assert.equal(deleted.ok, true);
  assert.equal(deleted.action, "deleted");
  assert.deepEqual(deleted.habits.map((h) => h.id), [progHabit.id]);

  // Refuses deleting the last active habit
  const lastDelete = reconcileHabitDeletion({ habits: deleted.habits, habitId: progHabit.id, days: [], summaries: [] });
  assert.equal(lastDelete.ok, false);
  assert.equal(lastDelete.reason, "last_active");

  // Refuses disabling the last active habit when it has history
  const lastDisable = reconcileHabitDeletion({
    habits: deleted.habits,
    habitId: progHabit.id,
    days: [{ prog: 30, eng: null, pages: null }],
    summaries: [],
  });
  assert.equal(lastDisable.ok, false);
  assert.equal(lastDisable.reason, "last_active");
});

test("batch preference save rejects silent removal of habits with history or unit changes", () => {
  const previous: Habit[] = [progHabit, boolHabit];
  const days = [{ prog: null, eng: null, pages: null, custom: { [boolHabit.id]: 1 } }];

  // Removing habit with history must throw explicitly instead of silently re-adding
  assert.throws(() => assertPreferencesPreserveHistory(previous, [progHabit], days, []));

  // Disabling habit with history is allowed
  assert.doesNotThrow(() =>
    assertPreferencesPreserveHistory(previous, [progHabit, { ...boolHabit, enabled: false }], days, []),
  );

  // Removing habit without history is allowed
  assert.doesNotThrow(() => assertPreferencesPreserveHistory(previous, [progHabit], [], []));

  // Changing unit of an existing habit must throw
  assert.throws(() =>
    assertPreferencesPreserveHistory(previous, [progHabit, { ...boolHabit, unit: "min" }], [], []),
  );
});

/* ------------------------------------------- goal deletion & batching */

test("goal deletion plan deduplicates IDs, ignores self-child, and deletes parent goal last", () => {
  const batches = planGoalDeletionBatches({
    goalId: "goal-1",
    childGoalIds: ["goal-1", "goal-2", "goal-2"],
    taskIds: ["task-1", "task-2", "task-1"],
    updateIds: ["upd-1", "upd-1"],
  });

  assert.equal(batches.length, 1);
  assert.deepEqual(batches[0], [
    { kind: "unlink_child", id: "goal-2" },
    { kind: "delete_task", id: "task-1" },
    { kind: "delete_task", id: "task-2" },
    { kind: "delete_update", id: "upd-1" },
    { kind: "delete_goal", id: "goal-1" },
  ]);
});

test("goal deletion plan chunks large trees safely below Firestore 500-op limit and keeps parent intact if an earlier batch fails", async () => {
  const taskIds = Array.from({ length: 300 }, (_, i) => `task-${i}`);
  const updateIds = Array.from({ length: 250 }, (_, i) => `upd-${i}`);
  const batches = planGoalDeletionBatches({
    goalId: "goal-big",
    childGoalIds: ["child-a", "child-b"],
    taskIds,
    updateIds,
  });

  // 2 unlinks + 300 tasks + 250 updates + 1 parent = 553 ops => 2 chunks (450 + 103)
  assert.equal(batches.length, 2);
  assert.ok(batches.every((chunk) => chunk.length <= FIRESTORE_SAFE_BATCH_LIMIT));
  assert.equal(batches[0].some((op) => op.kind === "delete_goal"), false);
  assert.deepEqual(batches.at(-1)?.at(-1), { kind: "delete_goal", id: "goal-big" });

  // Verify partial-failure safety: if chunk 2 fails, parent delete is not committed
  const committed: string[] = [];
  let batchIndex = 0;
  async function runWithFailureAtSecondBatch() {
    for (const chunk of batches) {
      batchIndex += 1;
      if (batchIndex === 2) {
        throw new Error("Simulated Firestore write failure");
      }
      committed.push(...chunk.map((op) => `${op.kind}:${op.id}`));
    }
  }

  await assert.rejects(runWithFailureAtSecondBatch, /Simulated Firestore write failure/);
  assert.equal(committed.length, FIRESTORE_SAFE_BATCH_LIMIT);
  assert.equal(committed.includes("delete_goal:goal-big"), false);
});

/* ------------------------------------------- goal progress consistency */

test("goal progress updates compute consistent status and value transitions", () => {
  const p0 = computeGoalProgressUpdate(baseGoal, 0, false);
  assert.deepEqual(p0, { nextProgress: 0, nextValue: null, nextStatus: "not_started" });

  const p50 = computeGoalProgressUpdate(baseGoal, 50, false);
  assert.deepEqual(p50, { nextProgress: 50, nextValue: null, nextStatus: "in_progress" });

  const p100 = computeGoalProgressUpdate({ ...baseGoal, status: "in_progress" }, 100, false);
  assert.deepEqual(p100, { nextProgress: 100, nextValue: null, nextStatus: "completed" });

  const quant = {
    trackingType: "quantitative" as const,
    startValue: 10,
    currentValue: 10,
    targetValue: 30,
    status: "not_started" as const,
  };
  assert.deepEqual(computeGoalProgressUpdate(quant, 20, true), {
    nextProgress: 50,
    nextValue: 20,
    nextStatus: "in_progress",
  });
  assert.deepEqual(computeGoalProgressUpdate(quant, 35, true), {
    nextProgress: 100,
    nextValue: 35,
    nextStatus: "completed",
  });
});

test("goal progress updates reject negative, NaN, and over-100 percentage values", () => {
  assert.throws(() => computeGoalProgressUpdate(baseGoal, -5, false));
  assert.throws(() => computeGoalProgressUpdate(baseGoal, Number.NaN, false));
  assert.throws(() => computeGoalProgressUpdate(baseGoal, 101, false));
  assert.throws(() => computeGoalProgressUpdate(baseGoal, Number.POSITIVE_INFINITY, true));
  assert.throws(() => computeGoalProgressUpdate(baseGoal, -1, true));
});

/* ------------------------------------------- day score 0–10 validation */

test("day score accepts valid values at and within bounds 0 and 10 and empty values", () => {
  assert.equal(DAY_SCORE_MIN, 0);
  assert.equal(DAY_SCORE_MAX, 10);
  assert.equal(parseDayScore(0), 0);
  assert.equal(parseDayScore(10), 10);
  assert.equal(parseDayScore("0"), 0);
  assert.equal(parseDayScore("10"), 10);
  assert.equal(parseDayScore("8,5"), 8.5);
  assert.equal(parseDayScore("7.25"), 7.25);
  assert.equal(parseDayScore("  "), null);
  assert.equal(parseDayScore(""), null);
  assert.equal(parseDayScore(null), null);
  assert.equal(parseDayScore(undefined), null);
  assert.equal(assertValidDayScore(0), 0);
  assert.equal(assertValidDayScore(10), 10);
  assert.equal(assertValidDayScore(null), null);
});

test("day score rejects out-of-range and non-numeric values without coercing", () => {
  for (const invalid of [-0.5, -1, 10.1, 11, 100, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.throws(() => assertValidDayScore(invalid));
    assert.throws(() => parseDayScore(invalid));
  }
  for (const invalidStr of ["-1", "10.5", "100", "abc"]) {
    assert.throws(() => parseDayScore(invalidStr));
  }
});

test("time-of-day habit preserves 0 (00:00), clears on null, and rejects out-of-range values", () => {
  const sleepHabit: Habit = { id: "custom-sleep", label: "Hora de dormir", unit: "time", enabled: true };
  const savedMidnight = applyCustomHabitValue({}, sleepHabit, 0);
  assert.equal(savedMidnight[sleepHabit.id], 0);
  assert.equal(Object.hasOwn(savedMidnight, sleepHabit.id), true);

  const savedNight = applyCustomHabitValue(savedMidnight, sleepHabit, 1439);
  assert.equal(savedNight[sleepHabit.id], 1439);

  const cleared = applyCustomHabitValue(savedNight, sleepHabit, null);
  assert.equal(Object.hasOwn(cleared, sleepHabit.id), false);

  for (const invalid of [-1, 1440, 10.5, Number.NaN]) {
    assert.throws(() => applyCustomHabitValue({}, sleepHabit, invalid));
  }

  assert.equal(
    hasHabitRecords(sleepHabit.id, [{ prog: null, eng: null, pages: null, custom: savedMidnight }], []),
    true,
  );
});

