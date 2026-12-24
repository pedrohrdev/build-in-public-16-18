"use client";

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { handleFirestoreError, OperationType } from "./firestore-errors";
import { DEFAULT_PREFERENCES, validatePreferences, type Preferences } from "./preferences";
import type { DayLite, Report, SummaryLite } from "./dashboard";

// Bounds mirrored verbatim from firebase-blueprint.json & firestore.rules
const MAX_NAME = 60;
const MAX_HABITS = 30;
const MAX_TEXT = 20000;
const MAX_RAW = 50000;
const MAX_FILE = 300;
const MAX_WARNINGS = 20;
const MAX_GROUPED = 31;
const MAX_NUM = 10000000;
const MAX_BATCH_OPS = 350;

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
    score: clampOptNum(day.score, 100),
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

export async function batchImportToCloud(
  uid: string,
  days: DayLite[],
  summaries: SummaryLite[],
  existingDayDates: Set<string>,
  existingSummaryKeys: Set<string>,
  overwriteExisting: boolean,
  onProgress?: (done: number, total: number) => void,
): Promise<{ createdDays: number; updatedDays: number; createdSummaries: number; updatedSummaries: number }> {
  const ops: { kind: "day" | "summary"; isUpdate: boolean; item: DayLite | SummaryLite }[] = [];
  for (const d of days) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) continue;
    const exists = existingDayDates.has(d.date);
    if (exists && !overwriteExisting) continue;
    ops.push({ kind: "day", isUpdate: exists, item: d });
  }
  for (const s of summaries) {
    if (!/^\d{4}-\d{2}$/.test(s.key)) continue;
    const exists = existingSummaryKeys.has(s.key);
    if (exists && !overwriteExisting) continue;
    ops.push({ kind: "summary", isUpdate: exists, item: s });
  }

  let createdDays = 0;
  let updatedDays = 0;
  let createdSummaries = 0;
  let updatedSummaries = 0;
  const total = ops.length;
  onProgress?.(0, total);

  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const op of chunk) {
      if (op.kind === "day") {
        const d = op.item as DayLite;
        const ref = doc(db, `users/${uid}/days/${d.date}`);
        const fields = sanitizeDayFields(d);
        if (op.isUpdate) {
          batch.update(ref, { ...fields, updatedAt: serverTimestamp() });
          updatedDays++;
        } else {
          batch.set(ref, {
            ownerId: uid,
            date: d.date,
            ...fields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          createdDays++;
        }
      } else {
        const s = op.item as SummaryLite;
        const ref = doc(db, `users/${uid}/monthSummaries/${s.key}`);
        const fields = sanitizeSummaryFields(s);
        if (op.isUpdate) {
          batch.update(ref, { ...fields, updatedAt: serverTimestamp() });
          updatedSummaries++;
        } else {
          batch.set(ref, {
            ownerId: uid,
            key: s.key,
            ...fields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          createdSummaries++;
        }
      }
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
    onProgress?.(Math.min(i + chunk.length, total), total);
  }

  return { createdDays, updatedDays, createdSummaries, updatedSummaries };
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
