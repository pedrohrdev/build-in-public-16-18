"use client";

import { useState, type FormEvent } from "react";
import { HABIT_UNIT_META, HABIT_UNIT_OPTIONS, hasHabitRecords, type Habit, type Preferences } from "@/lib/preferences";
import { useCloud } from "./firebase-provider";
import { input } from "./overlays";

export function HabitManager({ preferences }: { preferences: Preferences }) {
  const { savePreferences, deleteHabit, days, summaries } = useCloud();
  const [draft, setDraft] = useState(preferences.habits);
  const [label, setLabel] = useState("");
  const [unit, setUnit] = useState<Habit["unit"]>("min");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [pending, setPending] = useState(false);

  function updateHabit(id: string, update: Partial<Habit>) {
    setDraft((current) => current.map((habit) => habit.id === id ? { ...habit, ...update } : habit));
    setFeedback("");
    setError("");
  }

  function addHabit() {
    const name = label.trim();
    if (!name) return setError("Digite um nome para o hábito.");
    if (draft.length >= 30) return setError("O limite de 30 hábitos foi atingido.");
    if (draft.some((habit) => habit.label.trim().toLowerCase() === name.toLowerCase())) return setError("Já existe um hábito com esse nome.");
    setDraft((current) => [...current, { id: `custom-${crypto.randomUUID()}`, label: name, unit, enabled: true }]);
    setLabel("");
    setFeedback("");
    setError("");
  }

  async function handleConfirmDelete(habit: Habit) {
    setError("");
    setFeedback("");
    const existsInSaved = preferences.habits.some((h) => h.id === habit.id);
    if (!existsInSaved) {
      setDraft((current) => current.filter((h) => h.id !== habit.id));
      setConfirmDeleteId(null);
      return;
    }

    const hadRecords = hasHabitRecords(habit.id, days, summaries);
    setDeletingId(habit.id);
    try {
      const result = await deleteHabit(habit.id);
      if (!result?.ok) {
        setError(result?.message ?? "Não foi possível atualizar o hábito.");
        return;
      }
      setDraft((current) =>
        hadRecords
          ? current.map((h) => (h.id === habit.id ? { ...h, enabled: false } : h))
          : current.filter((h) => h.id !== habit.id),
      );
      setConfirmDeleteId(null);
      setFeedback(result.message);
    } finally {
      setDeletingId(null);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setFeedback("");
    try {
      const result = await savePreferences({ ...preferences, habits: draft }, true);
      if (!result?.ok) {
        setError(result?.message ?? "Não foi possível salvar os hábitos.");
        return;
      }
      setFeedback("Hábitos salvos.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="habit-manager-title" className="evoluo-panel-card mb-6 p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="habit-manager-title" className="text-lg font-bold tracking-[-0.02em] text-[#f0f3f7]">Gerenciar hábitos</h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#bac5d2]">
            Ative, renomeie, adicione ou exclua hábitos. Desativar mantém o hábito na lista sem exibir nos gráficos; excluir remove da sua lista.
          </p>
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
              const confirming = confirmDeleteId === habit.id;
              const isDeleting = deletingId === habit.id;
              return (
                <li key={habit.id} className="grid gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div className="flex min-w-0 items-center gap-3">
                    <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${habit.enabled ? "bg-accent" : "bg-faint/50"}`} />
                    {habit.id.startsWith("custom-") ? (
                      <input
                        aria-label={`Nome do hábito ${habit.label}`}
                        className={`${input} min-w-0 flex-1`}
                        value={habit.label}
                        maxLength={40}
                        onChange={(event) => updateHabit(habit.id, { label: event.target.value })}
                      />
                    ) : (
                      <span className={`min-w-0 flex-1 text-sm ${habit.enabled ? "text-foreground" : "text-muted"}`}>{habit.label}</span>
                    )}
                    <span className="hidden shrink-0 text-xs text-muted sm:inline">{HABIT_UNIT_META[habit.unit].shortLabel}</span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pl-5 sm:justify-end sm:pl-0">
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-muted">
                      <span>{habit.enabled ? "Ativo" : "Desativado"}</span>
                      <input
                        type="checkbox"
                        aria-label={`${habit.enabled ? "Desativar" : "Ativar"} ${habit.label}`}
                        className="h-4 w-4 accent-[var(--accent)]"
                        checked={habit.enabled}
                        onChange={(event) => updateHabit(habit.id, { enabled: event.target.checked })}
                      />
                    </label>

                    {confirming ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-[#e5968e]">
                          {hasRecords ? "Desativar (preserva histórico)?" : "Excluir?"}
                        </span>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => void handleConfirmDelete(habit)}
                          className="rounded-full bg-[#e5968e]/20 px-2.5 py-1 text-xs font-medium text-[#f2b3ac] transition hover:bg-[#e5968e]/30 disabled:opacity-50"
                        >
                          {isDeleting ? "Processando…" : hasRecords ? "Desativar" : "Confirmar"}
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-full px-2.5 py-1 text-xs text-muted transition hover:bg-card-2 hover:text-foreground disabled:opacity-50"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(habit.id);
                          setError("");
                          setFeedback("");
                        }}
                        aria-label={`Excluir hábito ${habit.label}`}
                        className="inline-flex items-center gap-1 rounded-full border border-[#e5968e]/25 px-2.5 py-1 text-xs font-medium text-[#e5968e] transition hover:border-[#e5968e]/50 hover:bg-[#e5968e]/10"
                      >
                        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
                        </svg>
                        Excluir
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_200px_auto]">
          <label className="sr-only" htmlFor="new-habit-name">Nome do novo hábito</label>
          <input
            id="new-habit-name"
            className={input}
            value={label}
            maxLength={40}
            onChange={(event) => setLabel(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addHabit(); } }}
            placeholder="Novo hábito (ex: Água, Corrida, Creatina...)"
          />
          <label className="sr-only" htmlFor="new-habit-unit">Como medir</label>
          <select id="new-habit-unit" className={input} value={unit} onChange={(event) => setUnit(event.target.value as Habit["unit"])}>
            {HABIT_UNIT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id} className="bg-[#182638] text-[#eef2f7]">{opt.label}</option>
            ))}
          </select>
          <button type="button" onClick={addHabit} disabled={draft.length >= 30} className="rounded-full border border-border bg-[#33465d] px-5 py-2.5 text-sm font-medium text-[#f4f6f9] transition hover:bg-[#425a75] disabled:opacity-50 whitespace-nowrap">
            Adicionar
          </button>
        </div>

        {(error || feedback) && (
          <p role={error ? "alert" : "status"} className={`mt-3 text-sm ${error ? "text-[#e5968e]" : "text-[#69d6a0]"}`}>
            {error || feedback}
          </p>
        )}
        <div className="mt-4 flex justify-end">
          <button type="submit" disabled={pending} className="rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-accent-ink transition hover:brightness-105 disabled:cursor-wait disabled:opacity-60 whitespace-nowrap">
            {pending ? "Salvando…" : "Salvar hábitos"}
          </button>
        </div>
      </form>
    </section>
  );
}
