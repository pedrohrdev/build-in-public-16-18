"use client";

import { onAuthStateChanged, type User } from "firebase/auth";
import { Component, createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { auth, logOut, signInWithGoogle } from "@/lib/firebase";
import {
  buildReportFromCloud,
  createCloudDay,
  createCloudMonthSummary,
  loadUserData,
  saveUserPreferences,
  updateCloudDay,
} from "@/lib/firestore-store";
import { formatDayMarkdown, formatSummaryMarkdown, parseDuration } from "@/lib/log-parser";
import { activeHabits, DEFAULT_PREFERENCES, fieldName, hasHabitRecords, parseHabitValue, validatePreferences, type Preferences } from "@/lib/preferences";
import { formatDuration, localToday } from "@/lib/format";
import type { DayLite, Report, SummaryLite } from "@/lib/dashboard";
import type { NewDayState } from "@/app/actions";

type CloudCtx = {
  user: User | null;
  authReady: boolean;
  loadingData: boolean;
  syncError: string | null;
  days: DayLite[];
  summaries: SummaryLite[];
  preferences: Preferences;
  configured: boolean;
  report: Report;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  savePreferences: (prefs: Preferences, markConfigured?: boolean) => Promise<NewDayState>;
  deleteHabit: (habitId: string) => Promise<NewDayState>;
  createDay: (formData: FormData) => Promise<NewDayState>;
  updateDay: (date: string, formData: FormData, habitOnlyId?: string) => Promise<NewDayState>;
  createMonthSummary: (formData: FormData) => Promise<NewDayState>;
  exportBackup: () => void;
};

const CloudContext = createContext<CloudCtx | null>(null);

export function useCloud() {
  const ctx = useContext(CloudContext);
  if (!ctx) throw new Error("useCloud precisa estar dentro de CloudDataProvider");
  return ctx;
}

class CloudErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    let detail = this.state.error.message;
    try {
      const parsed = JSON.parse(detail) as { error?: string; operationType?: string; path?: string };
      if (parsed.error) detail = `${parsed.error} (${parsed.operationType ?? "op"} em ${parsed.path ?? "—"})`;
    } catch {
      // plain error message
    }
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-6 text-center">
        <div className="rounded-3xl border border-border bg-card p-8">
          <h1 className="text-2xl font-semibold">Ops, erro ao acessar o banco</h1>
          <p className="mt-3 text-sm text-muted">{detail}</p>
          <button
            onClick={() => window.location.reload()}
            className="mt-6 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-accent-ink"
          >
            Recarregar página
          </button>
        </div>
      </main>
    );
  }
}

function readHabitValues(formData: FormData, preferences: Preferences) {
  const values: Record<string, number> = {};
  for (const h of activeHabits(preferences)) {
    const raw = String(formData.get(fieldName(h.id)) ?? "").trim();
    if (!raw) continue;
    const value = parseHabitValue(raw, h, parseDuration);
    if (value == null) continue;
    values[h.id] = value;
  }
  return values;
}

export function CloudDataProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [days, setDays] = useState<DayLite[]>([]);
  const [summaries, setSummaries] = useState<SummaryLite[]>([]);
  const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [configured, setConfigured] = useState(false);
  const [hasPrefsDoc, setHasPrefsDoc] = useState(false);

  const loadForUser = useCallback(async (uid: string) => {
    setLoadingData(true);
    setSyncError(null);
    try {
      const data = await loadUserData(uid);
      setDays(data.days);
      setSummaries(data.summaries);
      setPreferences(data.preferences);
      setConfigured(data.configured);
      setHasPrefsDoc(data.hasPrefsDoc);
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "Não foi possível carregar os dados do banco.");
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        setUser(nextUser);
        setAuthReady(true);
        if (nextUser) {
          void loadForUser(nextUser.uid);
        } else {
          setDays([]);
          setSummaries([]);
          setPreferences(DEFAULT_PREFERENCES);
          setConfigured(false);
          setHasPrefsDoc(false);
          setSyncError(null);
        }
      },
      (error) => {
        setSyncError(error.message);
        setAuthReady(true);
      },
    );
    return unsubscribe;
  }, [loadForUser]);

  const signIn = useCallback(async () => {
    setSyncError(null);
    try {
      await signInWithGoogle();
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Falha ao entrar com Google.";
      if (msg.includes("popup-closed-by-user")) return;
      if (msg.includes("auth/unauthorized-domain")) {
        const host = typeof window !== "undefined" ? window.location.hostname : "";
        setSyncError(`Domínio não autorizado no Firebase Authentication: "${host}" (auth/unauthorized-domain). Adicione esse domínio em Authentication → Settings → Authorized domains.`);
        return;
      }
      setSyncError(msg);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await logOut();
  }, []);

  const refresh = useCallback(async () => {
    if (!user) return;
    await loadForUser(user.uid);
  }, [user, loadForUser]);

  const savePrefs = useCallback(
    async (incomingPrefs: Preferences, markConfigured = true): Promise<NewDayState> => {
      if (!user) return { ok: false, message: "Entre com sua conta Google para salvar." };
      try {
        const next = validatePreferences(incomingPrefs);
        for (const old of preferences.habits) {
          const updated = next.habits.find((h) => h.id === old.id);
          if (!updated && hasHabitRecords(old.id, days, summaries)) {
            next.habits.push({ ...old, enabled: false });
          } else if (updated && updated.unit !== old.unit) {
            throw new Error("A unidade de um hábito existente não pode ser alterada. Crie outro hábito.");
          }
        }
        await saveUserPreferences(user.uid, next, markConfigured, hasPrefsDoc);
        setPreferences(next);
        setConfigured(markConfigured);
        setHasPrefsDoc(true);
        return { ok: true, message: "Preferências salvas no banco." };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : "Não foi possível salvar." };
      }
    },
    [user, preferences, hasPrefsDoc, days, summaries],
  );

  const deleteHabit = useCallback(
    async (habitId: string): Promise<NewDayState> => {
      if (!user) return { ok: false, message: "Entre com sua conta Google para excluir." };
      const target = preferences.habits.find((h) => h.id === habitId);
      if (!target) return { ok: false, message: "Hábito não encontrado." };
      const remaining = preferences.habits.filter((h) => h.id !== habitId);
      if (!remaining.some((h) => h.enabled)) {
        return { ok: false, message: "Você precisa manter pelo menos um hábito ativo. Crie ou ative outro antes de excluir este." };
      }
      try {
        const next = validatePreferences({ ...preferences, habits: remaining });
        await saveUserPreferences(user.uid, next, configured, hasPrefsDoc);
        setPreferences(next);
        setHasPrefsDoc(true);
        return { ok: true, message: `Hábito "${target.label}" excluído.` };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : "Não foi possível excluir o hábito." };
      }
    },
    [user, preferences, configured, hasPrefsDoc],
  );

  const createDay = useCallback(
    async (formData: FormData): Promise<NewDayState> => {
      if (!user) return { ok: false, message: "Entre com sua conta Google para registrar." };
      let values: Record<string, number>;
      try {
        values = readHabitValues(formData, preferences);
      } catch (error) {
        return { ok: false, message: (error as Error).message };
      }
      const custom = Object.fromEntries(Object.entries(values).filter(([id]) => id.startsWith("custom-")));
      const date = String(formData.get("date") ?? "");
      const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!match) return { ok: false, message: "Data inválida." };
      const [, y, m, d] = match;
      const today = localToday();
      if (date > today) return { ok: false, message: "Não dá para registrar um dia que ainda não chegou." };

      const existing = days.find((item) => item.date === date);
      if (existing) {
        return { ok: false, message: `Já existe registro para ${d}/${m}/${y}. Nada foi alterado.` };
      }

      const last = days[days.length - 1];
      const retroactive = !!last && date < last.date;
      const previous = [...days].reverse().find((item) => item.date < date && item.dayNumber != null);
      const dayNumber = retroactive ? null : (previous?.dayNumber ?? 0) + 1;

      const prog = values.programming ?? null;
      const eng = values.english ?? null;
      const pages = values.reading ?? null;
      const learned = String(formData.get("learned") ?? "").trim();
      const notes = String(formData.get("notes") ?? "").trim();
      const total = activeHabits(preferences)
        .filter((h) => h.unit === "min")
        .reduce((sum, h) => sum + (values[h.id] ?? 0), 0);

      const monthDays = days.filter((item) => item.date.startsWith(`${y}-${m}`) && item.date < date);
      const monthTotals: Record<string, number> = {};
      for (const h of activeHabits(preferences)) {
        const base =
          h.id === "programming"
            ? monthDays.reduce((a, x) => a + (x.prog ?? 0), 0)
            : h.id === "english"
              ? monthDays.reduce((a, x) => a + (x.eng ?? 0), 0)
              : h.id === "reading"
                ? monthDays.reduce((a, x) => a + (x.pages ?? 0), 0)
                : monthDays.reduce((a, x) => a + (x.custom?.[h.id] ?? 0), 0);
        monthTotals[h.id] = base + (values[h.id] ?? 0);
      }

      const raw = formatDayMarkdown(date, dayNumber, values, custom, learned, notes, preferences, monthTotals);
      const newDay: DayLite = {
        date,
        dayNumber,
        prog,
        eng,
        pages,
        minutes: total,
        score: null,
        studied: total > 0 || (pages ?? 0) > 0 || Object.values(custom).some((v) => v > 0),
        study: "",
        learned,
        notes,
        raw,
        file: `firestore/${y}-${m}/${d}-${m}-${y}.md`,
        warnings: [],
        groupedWith: [],
        custom,
      };

      try {
        await createCloudDay(user.uid, newDay);
        setDays((prev) => [...prev, newDay].sort((a, b) => a.date.localeCompare(b.date)));
        return {
          ok: true,
          message:
            dayNumber != null
              ? `Day ${dayNumber} salvo na nuvem (${formatDuration(total)} de estudo).`
              : `${d}/${m}/${y} salvo como registro retroativo (${formatDuration(total)}).`,
          file: newDay.file,
        };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : "Erro ao salvar no banco." };
      }
    },
    [user, preferences, days],
  );

  const updateDay = useCallback(
    async (date: string, formData: FormData, habitOnlyId?: string): Promise<NewDayState> => {
      if (!user) return { ok: false, message: "Entre com sua conta Google para editar." };
      const existing = days.find((item) => item.date === date);
      if (!existing) return { ok: false, message: "Registro do dia não encontrado." };

      const parseSingleHabit = (habitId: string): number | null => {
        const habit = preferences.habits.find((h) => h.id === habitId);
        if (!habit) return null;
        const raw = String(formData.get(fieldName(habit.id)) ?? "").trim();
        if (!raw) return null;
        return parseHabitValue(raw, habit, parseDuration);
      };

      let prog = existing.prog;
      let eng = existing.eng;
      let pages = existing.pages;
      let score = existing.score;
      let study = existing.study;
      let learned = existing.learned;
      let notes = existing.notes;
      const custom: Record<string, number> = { ...(existing.custom ?? {}) };

      try {
        if (habitOnlyId) {
          const val = parseSingleHabit(habitOnlyId);
          if (habitOnlyId === "programming") prog = val;
          else if (habitOnlyId === "english") eng = val;
          else if (habitOnlyId === "reading") pages = val;
          else if (val == null || val === 0) delete custom[habitOnlyId];
          else custom[habitOnlyId] = val;
        } else {
          for (const h of activeHabits(preferences)) {
            const val = parseSingleHabit(h.id);
            if (h.id === "programming") prog = val;
            else if (h.id === "english") eng = val;
            else if (h.id === "reading") pages = val;
            else if (val == null || val === 0) delete custom[h.id];
            else custom[h.id] = val;
          }
          const rawScore = String(formData.get("score") ?? "").trim().replace(",", ".");
          if (!rawScore) {
            score = null;
          } else {
            const parsedScore = Number(rawScore);
            if (!Number.isFinite(parsedScore) || parsedScore < 0 || parsedScore > 10) {
              throw new Error("A nota do dia deve ser um número entre 0 e 10.");
            }
            score = parsedScore;
          }
          study = String(formData.get("study") ?? "").trim();
          learned = String(formData.get("learned") ?? "").trim();
          notes = String(formData.get("notes") ?? "").trim();
        }
      } catch (error) {
        return { ok: false, message: (error as Error).message };
      }

      const activeTimeHabits = preferences.habits.filter((h) => h.enabled && h.unit === "min");
      const total = activeTimeHabits.reduce((sum, h) => {
        if (h.id === "programming") return sum + (prog ?? 0);
        if (h.id === "english") return sum + (eng ?? 0);
        return sum + (custom[h.id] ?? 0);
      }, 0);

      const updatedDay: DayLite = {
        ...existing,
        prog,
        eng,
        pages,
        minutes: total,
        score,
        studied: total > 0 || (pages ?? 0) > 0 || Object.values(custom).some((v) => v > 0),
        study,
        learned,
        notes,
        custom,
      };

      try {
        await updateCloudDay(user.uid, updatedDay);
        setDays((prev) => prev.map((item) => (item.date === date ? updatedDay : item)));
        return {
          ok: true,
          message: habitOnlyId ? "Hábito atualizado com sucesso." : "Dia atualizado com sucesso.",
        };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : "Erro ao atualizar no banco." };
      }
    },
    [user, preferences, days],
  );

  const createMonthSummary = useCallback(
    async (formData: FormData): Promise<NewDayState> => {
      if (!user) return { ok: false, message: "Entre com sua conta Google para salvar." };
      let values: Record<string, number>;
      try {
        values = readHabitValues(formData, preferences);
      } catch (error) {
        return { ok: false, message: (error as Error).message };
      }
      const custom = Object.fromEntries(Object.entries(values).filter(([id]) => id.startsWith("custom-")));
      const month = String(formData.get("month") ?? "");
      const match = month.match(/^(\d{4})-(\d{2})$/);
      if (!match) return { ok: false, message: "Mês inválido." };
      const [, y, m] = match;
      const today = localToday();
      if (month > today.slice(0, 7)) return { ok: false, message: "Esse mês ainda não chegou." };
      if (!Object.keys(values).length) {
        return { ok: false, message: "Preencha pelo menos um total dos hábitos selecionados." };
      }
      const existing = summaries.find((s) => s.key === month);
      if (existing) {
        return { ok: false, message: `Já existe um resumo para ${m}/${y}. Nada foi alterado.` };
      }
      const notes = String(formData.get("notes") ?? "").trim();
      const raw = formatSummaryMarkdown(month, values, custom, notes, preferences);
      const summary: SummaryLite = {
        key: month,
        prog: values.programming ?? null,
        eng: values.english ?? null,
        pages: values.reading ?? null,
        notes,
        file: `firestore/month-summary-${m}-${y}.md`,
        raw,
        custom,
      };
      try {
        await createCloudMonthSummary(user.uid, summary);
        setSummaries((prev) => [...prev, summary].sort((a, b) => a.key.localeCompare(b.key)));
        return { ok: true, message: `Resumo de ${m}/${y} salvo na nuvem.`, file: summary.file };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : "Erro ao salvar resumo." };
      }
    },
    [user, preferences, summaries],
  );

  const exportBackup = useCallback(() => {
    const payload = {
      exportedAt: new Date().toISOString(),
      preferences,
      days,
      monthSummaries: summaries,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `habitos-backup-${localToday()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [preferences, days, summaries]);

  const report = useMemo(() => buildReportFromCloud(days, summaries), [days, summaries]);

  const value = useMemo<CloudCtx>(
    () => ({
      user,
      authReady,
      loadingData,
      syncError,
      days,
      summaries,
      preferences,
      configured,
      report,
      signIn,
      signOut: signOutUser,
      refresh,
      savePreferences: savePrefs,
      deleteHabit,
      createDay,
      updateDay,
      createMonthSummary,
      exportBackup,
    }),
    [
      user,
      authReady,
      loadingData,
      syncError,
      days,
      summaries,
      preferences,
      configured,
      report,
      signIn,
      signOutUser,
      refresh,
      savePrefs,
      deleteHabit,
      createDay,
      updateDay,
      createMonthSummary,
      exportBackup,
    ],
  );

  return (
    <CloudErrorBoundary>
      <CloudContext.Provider value={value}>{children}</CloudContext.Provider>
    </CloudErrorBoundary>
  );
}
