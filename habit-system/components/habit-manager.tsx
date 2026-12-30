"use client";

import { useState, type FormEvent } from "react";
import { HABIT_UNIT_META, HABIT_UNIT_OPTIONS, hasHabitRecords, type Habit, type Preferences } from "@/lib/preferences";
import { useCloud } from "./firebase-provider";
import { input } from "./overlays";

export function HabitManager({ preferences }: { preferences: Preferences }) {
  const { savePreferences, days, summaries } = useCloud();
  const [draft, setDraft] = useState(preferences.habits);
  const [label, setLabel] = useState("");
  const [unit, setUnit] = useState<Habit["unit"]>("min");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);

  function updateHabit(id: string, update: Partial<Habit>) {
    setDraft((current) => current.map((habit) => habit.id === id ? { ...habit, ...update } : habit));
    setSaved(false);
    setError("");
  }

  function removeHabit(id: string) {
    setDraft((current) => current.filter((habit) => habit.id !== id));
    setSaved(false);
    setError("");
  }

  function addHabit() {
    const name = label.trim();
    if (!name) return setError("Digite um nome para o hábito.");
    if (draft.length >= 30) return setError("O limite de 30 hábitos foi atingido.");
    if (draft.some((habit) => habit.label.trim().toLowerCase() === name.toLowerCase())) return setError("Já existe um hábito com esse nome.");
    setDraft((current) => [...current, { id: `custom-${crypto.randomUUID()}`, label: name, unit, enabled: true }]);
    setLabel("");
    setSaved(false);
    setError("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setSaved(false);
    try {
      const result = await savePreferences({ ...preferences, habits: draft }, true);
      if (!result?.ok) {
        setError(result?.message ?? "Não foi possível salvar os hábitos.");
        return;
      }
      setSaved(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="habit-manager-title" className="evoluo-panel-card mb-6 p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="habit-manager-title" className="text-lg font-bold tracking-[-0.02em] text-[#f0f3f7]">Gerenciar hábitos</h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#bac5d2]">Ative o que quer acompanhar ou adicione um hábito. Desativar mantém os registros e as métricas anteriores.</p>
        </div>
        <span className="text-xs font-medium text-muted tabular-nums">{draft.filter((habit) => habit.enabled).length} ativos</span>
      </div>

      <form onSubmit={save}>
        {draft.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-[#102030]/60 px-4 py-5 text-center text-sm text-muted">
            Nenhum hábito cadastrado ainda. Adicione seu primeiro hábito abaixo.
          </p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {draft.map((habit) => {
              const hasRecords = hasHabitRecords(habit.id, days, summaries);
              return (
                <li key={habit.id} className="grid gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div className="flex min-w-0 items-center gap-3">
                    <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${habit.enabled ? "bg-accent" : "bg-faint/50"}`} />
                    {habit.id.startsWith("custom-") ? (
                      <input aria-label={`Nome do hábito ${habit.label}`} className={`${input} min-w-0 flex-1`} value={habit.label} maxLength={40} onChange={(event) => updateHabit(habit.id, { label: event.target.value })} />
                    ) : (
                      <span className={`min-w-0 flex-1 text-sm ${habit.enabled ? "text-foreground" : "text-muted"}`}>{habit.label}</span>
                    )}
                    <span className="hidden shrink-0 text-xs text-muted sm:inline">{HABIT_UNIT_META[habit.unit].shortLabel}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 pl-5 sm:justify-end sm:pl-0">
                    {!hasRecords && (
                      <button
                        type="button"
                        onClick={() => removeHabit(habit.id)}
                        className="rounded-full px-2.5 py-1 text-xs text-[#e5968e] transition hover:bg-[#e5968e]/10"
                      >
                        Remover
                      </button>
                    )}
                    <label className="flex cursor-pointer items-center gap-2.5 text-xs text-muted">
                      <span>{habit.enabled ? "Ativo" : "Desativado"}</span>
                      <input type="checkbox" aria-label={`${habit.enabled ? "Desativar" : "Ativar"} ${habit.label}`} className="h-4 w-4 accent-[var(--accent)]" checked={habit.enabled} onChange={(event) => updateHabit(habit.id, { enabled: event.target.checked })} />
                    </label>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_200px_auto]">
          <label className="sr-only" htmlFor="new-habit-name">Nome do novo hábito</label>
          <input id="new-habit-name" className={input} value={label} maxLength={40} onChange={(event) => setLabel(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addHabit(); } }} placeholder="Novo hábito (ex: Água, Corrida, Creatina...)" />
          <label className="sr-only" htmlFor="new-habit-unit">Como medir</label>
          <select id="new-habit-unit" className={input} value={unit} onChange={(event) => setUnit(event.target.value as Habit["unit"])}>
            {HABIT_UNIT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id} className="bg-[#182638] text-[#eef2f7]">{opt.label}</option>
            ))}
          </select>
          <button type="button" onClick={addHabit} disabled={draft.length >= 30} className="rounded-full border border-border bg-[#33465d] px-5 py-2.5 text-sm font-medium text-[#f4f6f9] transition hover:bg-[#425a75] disabled:opacity-50 whitespace-nowrap">Adicionar</button>
        </div>

        {(error || saved) && <p role={error ? "alert" : "status"} className={`mt-3 text-sm ${error ? "text-[#e5968e]" : "text-[#69d6a0]"}`}>{error || "Hábitos salvos."}</p>}
        <div className="mt-4 flex justify-end">
          <button type="submit" disabled={pending} className="rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-accent-ink transition hover:brightness-105 disabled:cursor-wait disabled:opacity-60 whitespace-nowrap">{pending ? "Salvando…" : "Salvar hábitos"}</button>
        </div>
      </form>
    </section>
  );
}
