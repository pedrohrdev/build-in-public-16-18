import test from "node:test";
import assert from "node:assert/strict";
import { BUILTIN_HABITS, DEFAULT_PREFERENCES, formatHabit, formatHabitInputValue, parseHabitValue, stripUnusedBuiltinHabits, validatePreferences } from "../lib/preferences.ts";
import { buildDashboard, computeExtras, type DayLite } from "../lib/dashboard.ts";

const day: DayLite = { date: "2026-10-15", dayNumber: 1, prog: 60, eng: 30, pages: 10, minutes: 90, studied: true, score: null, study: "", learned: "", notes: "", raw: "", file: "15-10-2026.md", warnings: [], groupedWith: [], custom: { "custom-walk": 45, "custom-water": 8 } };

test("new users start with no pre-registered habits", () => {
  assert.deepEqual(DEFAULT_PREFERENCES.habits, []);
});

test("programming alone excludes English and reading from totals and achievements", () => {
  const preferences = { ...DEFAULT_PREFERENCES, habits: BUILTIN_HABITS.map(h => ({ ...h, enabled: h.id === "programming" })) };
  const data = buildDashboard([day], [], day.date, preferences);
  assert.equal(data.overall.totalMinutes, 60);
  assert.equal(data.days[0].minutes, 60);
  assert.equal(data.achievements.some(a => /^[er]\d/.test(a.id)), false);
  assert.equal(day.minutes, 90, "original input must stay unchanged");
});

test("custom time and quantity habits contribute to streaks, charts and monthly extras", () => {
  const preferences = validatePreferences({ version: 1, name: "Ana", github: false, habits: [
    { id: "custom-walk", label: "Caminhada", enabled: true, unit: "min" },
    { id: "custom-water", label: "Água", enabled: true, unit: "count" },
  ] });
  const summary = { key: "2026-10", prog: null, eng: null, pages: null, notes: "", file: "summary.md", raw: "", custom: { "custom-walk": 120, "custom-water": 20 } };
  const data = buildDashboard([day], computeExtras([day], [summary]), day.date, preferences);
  assert.equal(data.overall.totalMinutes, 120);
  assert.equal(data.habits["custom-walk"].total, 120);
  assert.equal(data.habits["custom-water"].total, 20);
  assert.equal(data.habits["custom-walk"].cumulative.at(-1)?.value, 120);
  assert.equal(data.months[0].values["custom-water"], 20);
  assert.equal(data.overall.currentStreak, 1);
});

test("quantity-only routines count as active days without inventing study time", () => {
  const preferences = validatePreferences({ version: 1, name: "", github: false, habits: [{ id: "custom-water", label: "Água", enabled: true, unit: "count" }] });
  const data = buildDashboard([day], [], day.date, preferences);
  assert.equal(data.overall.totalMinutes, 0);
  assert.equal(data.overall.studiedDays, 1);
  assert.equal(data.overall.currentStreak, 1);
});

test("empty and invalid selections are rejected", () => {
  assert.throws(() => validatePreferences({ ...DEFAULT_PREFERENCES, habits: [] }));
  assert.throws(() => validatePreferences({ ...DEFAULT_PREFERENCES, habits: [...BUILTIN_HABITS, BUILTIN_HABITS[0]] }));
  assert.throws(() => validatePreferences({ ...DEFAULT_PREFERENCES, habits: [{ id: "custom-x", label: "Teste", unit: "invalid", enabled: true }] }));
});

test("empty dashboard has zero logged days", () => {
  assert.equal(buildDashboard([], [], day.date).overall.loggedDays, 0);
});

test("disabling a custom time habit cannot leak its recorded time into the remaining routine", () => {
  const source = { ...day, minutes: 135 };
  const data = buildDashboard([source], [], day.date, { ...DEFAULT_PREFERENCES, habits: [...BUILTIN_HABITS, { id: "custom-walk", label: "Caminhada", unit: "min", enabled: false }] });
  assert.equal(data.days[0].minutes, 90);
  assert.equal(data.overall.totalMinutes, 90);
});

test("all new habit unit types parse and format correctly", () => {
  const noopDuration = () => null;
  assert.equal(parseHabitValue("Sim", { label: "Meditar", unit: "boolean" }, noopDuration), 1);
  assert.equal(parseHabitValue("não", { label: "Meditar", unit: "boolean" }, noopDuration), 0);
  assert.equal(parseHabitValue("2,5", { label: "Água", unit: "liters" }, noopDuration), 2.5);
  assert.equal(parseHabitValue("5.25", { label: "Corrida", unit: "km" }, noopDuration), 5.25);
  assert.equal(parseHabitValue("R$ 150,50", { label: "Reserva", unit: "currency" }, noopDuration), 150.5);
  assert.equal(parseHabitValue("8,5", { label: "Humor", unit: "rating" }, noopDuration), 8.5);
  assert.equal(parseHabitValue("95", { label: "Foco", unit: "percent" }, noopDuration), 95);
  assert.throws(() => parseHabitValue("11", { label: "Humor", unit: "rating" }, noopDuration));
  assert.throws(() => parseHabitValue("105", { label: "Foco", unit: "percent" }, noopDuration));
  assert.throws(() => parseHabitValue("2.5", { label: "Passos", unit: "steps" }, noopDuration));
  assert.equal(formatHabit(1, "boolean"), "Sim");
  assert.equal(formatHabit(0, "boolean"), "Não");
  assert.equal(formatHabit(2.5, "liters"), "2,5 L");
  assert.equal(formatHabit(150.5, "currency"), "R$ 150,50");
  assert.equal(formatHabit(8.5, "rating"), "8,5/10");
  assert.equal(formatHabit(95, "percent"), "95%");
  assert.equal(formatHabitInputValue(2.5, "liters"), "2,5");
  assert.equal(formatHabitInputValue(1, "boolean"), "1");
});

test("unused disabled default habits are stripped while used or enabled ones stay", () => {
  const habits = [
    { id: "programming", label: "Programação", unit: "min" as const, enabled: false },
    { id: "english", label: "Inglês", unit: "min" as const, enabled: false },
    { id: "reading", label: "Leitura", unit: "pages" as const, enabled: false },
    { id: "custom-water", label: "Água", unit: "liters" as const, enabled: true },
  ];
  const emptyDays = [{ prog: null, eng: null, pages: null, custom: { "custom-water": 2 } }];
  assert.deepEqual(
    stripUnusedBuiltinHabits(habits, emptyDays, []).map((h) => h.id),
    ["custom-water"],
  );
  const withReading = [{ prog: null, eng: null, pages: 12, custom: { "custom-water": 2 } }];
  assert.deepEqual(
    stripUnusedBuiltinHabits(habits, withReading, []).map((h) => h.id),
    ["reading", "custom-water"],
  );
  const withProgEnabled = habits.map((h) => (h.id === "programming" ? { ...h, enabled: true } : h));
  assert.deepEqual(
    stripUnusedBuiltinHabits(withProgEnabled, emptyDays, []).map((h) => h.id),
    ["programming", "custom-water"],
  );
});

test("time-of-day habits parse, validate, format, and handle 00:00 correctly", () => {
  const noopDuration = () => null;
  const wake = { label: "Hora de acordar", unit: "time" as const };
  assert.equal(parseHabitValue("07:30", wake, noopDuration), 450);
  assert.equal(parseHabitValue("00:00", wake, noopDuration), 0);
  assert.equal(parseHabitValue("23:59", wake, noopDuration), 1439);
  assert.equal(parseHabitValue("7:05", wake, noopDuration), 425);
  assert.equal(parseHabitValue("7h30", wake, noopDuration), 450);
  assert.equal(parseHabitValue("7H", wake, noopDuration), 420);
  assert.equal(parseHabitValue("", wake, noopDuration), null);
  assert.equal(parseHabitValue("   ", wake, noopDuration), null);
  for (const invalid of ["24:00", "25:10", "07:60", "-01:00", "abc"]) {
    assert.throws(() => parseHabitValue(invalid, wake, noopDuration));
  }
  assert.equal(formatHabit(0, "time"), "00:00");
  assert.equal(formatHabit(450, "time"), "07:30");
  assert.equal(formatHabit(1439, "time"), "23:59");
  assert.equal(formatHabitInputValue(0, "time"), "00:00");
  assert.equal(formatHabitInputValue(450, "time"), "07:30");
});

test("time-of-day habits count 00:00 as recorded and average overall, monthly, and by weekday", () => {
  const preferences = validatePreferences({
    version: 1,
    name: "Gustavo",
    github: false,
    habits: [{ id: "custom-sleep", label: "Hora de dormir", enabled: true, unit: "time" }],
  });
  const dayA: DayLite = { ...day, date: "2026-10-12", dayNumber: 1, prog: null, eng: null, pages: null, minutes: 0, studied: false, custom: { "custom-sleep": 0 } };
  const dayB: DayLite = { ...day, date: "2026-10-19", dayNumber: 2, prog: null, eng: null, pages: null, minutes: 0, studied: false, custom: { "custom-sleep": 480 } };
  const data = buildDashboard([dayA, dayB], [], "2026-10-19", preferences);
  assert.equal(data.habits["custom-sleep"].studiedDays, 2);
  assert.equal(data.habits["custom-sleep"].avgPerStudiedDay, 240);
  assert.equal(data.months[0].values["custom-sleep"], 240);
  // Both 2026-10-12 and 2026-10-19 are Mondays (weekday index 1)
  const monday = data.weekday.find((w) => w.label === "seg");
  assert.equal(monday?.values["custom-sleep"], 240);
  assert.equal(data.habits["custom-sleep"].currentStreak, 1);
  // Consecutive days including 00:00 preserve streak
  const dayC: DayLite = { ...dayA, date: "2026-10-20", dayNumber: 3, custom: { "custom-sleep": 0 } };
  const streakData = buildDashboard([dayB, dayC], [], "2026-10-20", preferences);
  assert.equal(streakData.habits["custom-sleep"].currentStreak, 2);
  assert.equal(streakData.overall.currentStreak, 2);
});
