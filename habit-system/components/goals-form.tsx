"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { DayLite, SummaryLite } from "@/lib/dashboard";
import {
  GOAL_BOUNDS,
  PERIOD_OPTIONS,
  STORED_STATUS_OPTIONS,
  collectCategories,
  computeHabitTotalInRange,
  defaultDatesForPeriod,
  formatGoalValue,
  getDescendantIds,
  makeSafeId,
  validateGoalPayload,
  type Goal,
  type GoalPeriod,
  type GoalStatus,
  type GoalTrackingType,
} from "@/lib/goals";
import type { Habit } from "@/lib/preferences";
import { input } from "./overlays";

type GoalFormDrawerProps = {
  open: boolean;
  editingGoal: Goal | null;
  defaultParentId?: string | null;
  defaultPeriod?: GoalPeriod;
  selectedYear: number;
  today: string;
  allGoals: Goal[];
  habits: Habit[];
  days: DayLite[];
  summaries: SummaryLite[];
  onClose: () => void;
  onSave: (goal: Goal, isEdit: boolean) => Promise<void>;
};

export function GoalFormDrawer({
  open,
  editingGoal,
  defaultParentId = null,
  defaultPeriod = "annual",
  selectedYear,
  today,
  allGoals,
  habits,
  days,
  summaries,
  onClose,
  onSave,
}: GoalFormDrawerProps) {
  const formKey = editingGoal ? `edit-${editingGoal.id}` : `new-${defaultParentId ?? "root"}-${defaultPeriod}-${selectedYear}`;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="goal-form-backdrop"
            className="fixed inset-0 z-40 bg-[#050d17]/65 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.aside
            key="goal-form-drawer"
            role="dialog"
            aria-modal
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col overflow-y-auto border-l border-border bg-[#132234] p-6 text-foreground shadow-2xl"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 260, damping: 32 }}
          >
            <GoalFormInner
              key={formKey}
              editingGoal={editingGoal}
              defaultParentId={defaultParentId}
              defaultPeriod={defaultPeriod}
              selectedYear={selectedYear}
              today={today}
              allGoals={allGoals}
              habits={habits}
              days={days}
              summaries={summaries}
              onClose={onClose}
              onSave={onSave}
            />
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

function GoalFormInner({
  editingGoal,
  defaultParentId,
  defaultPeriod,
  selectedYear,
  today,
  allGoals,
  habits,
  days,
  summaries,
  onClose,
  onSave,
}: Omit<GoalFormDrawerProps, "open">) {
  const initialDates = editingGoal
    ? { startDate: editingGoal.startDate, endDate: editingGoal.endDate }
    : defaultDatesForPeriod(defaultPeriod ?? "annual", selectedYear, today);

  const categories = useMemo(() => collectCategories(allGoals), [allGoals]);

  const [title, setTitle] = useState(editingGoal?.title ?? "");
  const [description, setDescription] = useState(editingGoal?.description ?? "");
  const [period, setPeriod] = useState<GoalPeriod>(editingGoal?.period ?? defaultPeriod ?? "annual");
  const [startDate, setStartDate] = useState(initialDates.startDate);
  const [endDate, setEndDate] = useState(initialDates.endDate);
  const [category, setCategory] = useState(editingGoal?.category ?? categories[0] ?? "Estudos");
  const [customCategoryMode, setCustomCategoryMode] = useState(false);
  const [parentGoalId, setParentGoalId] = useState(editingGoal?.parentGoalId ?? defaultParentId ?? "");
  const [status, setStatus] = useState<GoalStatus>(editingGoal?.status ?? "not_started");
  const [trackingType, setTrackingType] = useState<GoalTrackingType>(editingGoal?.trackingType ?? "percentage");
  const [progress, setProgress] = useState(String(editingGoal?.progress ?? 0));
  const [startValue, setStartValue] = useState(String(editingGoal?.startValue ?? 0));
  const [currentValue, setCurrentValue] = useState(String(editingGoal?.currentValue ?? 0));
  const [targetValue, setTargetValue] = useState(editingGoal?.targetValue != null ? String(editingGoal.targetValue) : "");
  const [unit, setUnit] = useState(editingGoal?.unit ?? "");
  const [linkedHabitId, setLinkedHabitId] = useState(editingGoal?.linkedHabitId ?? "");
  const [notes, setNotes] = useState(editingGoal?.notes ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const blockedParentIds = useMemo(() => {
    if (!editingGoal) return new Set<string>();
    const blocked = getDescendantIds(editingGoal.id, allGoals);
    blocked.add(editingGoal.id);
    return blocked;
  }, [editingGoal, allGoals]);

  const availableParents = useMemo(
    () =>
      allGoals
        .filter((g) => !blockedParentIds.has(g.id))
        .sort((a, b) => a.year - b.year || a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title)),
    [allGoals, blockedParentIds],
  );

  const linkedPreview = useMemo(() => {
    if (!linkedHabitId || !startDate || !endDate) return null;
    return computeHabitTotalInRange(linkedHabitId, startDate, endDate, unit, days, summaries, habits);
  }, [linkedHabitId, startDate, endDate, unit, days, summaries, habits]);

  function handlePeriodChange(next: GoalPeriod) {
    setPeriod(next);
    if (!editingGoal) {
      const dates = defaultDatesForPeriod(next, selectedYear, today);
      setStartDate(dates.startDate);
      setEndDate(dates.endDate);
    }
  }

  function handleHabitChange(nextHabitId: string) {
    setLinkedHabitId(nextHabitId);
    if (nextHabitId) {
      setTrackingType("quantitative");
      const h = habits.find((item) => item.id === nextHabitId);
      if (h && !unit.trim()) {
        setUnit(h.unit === "min" ? "horas" : h.unit === "pages" ? "pág." : "vezes");
      }
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const draft: Omit<Goal, "createdAt" | "updatedAt"> = {
        id: editingGoal?.id ?? makeSafeId("goal"),
        title,
        description,
        period,
        year: Number(startDate.slice(0, 4)) || selectedYear,
        startDate,
        endDate,
        category,
        parentGoalId: parentGoalId || null,
        status,
        trackingType,
        progress: Number(progress) || 0,
        startValue: trackingType === "quantitative" && startValue.trim() !== "" ? Number(startValue.replace(",", ".")) : null,
        currentValue: trackingType === "quantitative" && currentValue.trim() !== "" ? Number(currentValue.replace(",", ".")) : null,
        targetValue: trackingType === "quantitative" && targetValue.trim() !== "" ? Number(targetValue.replace(",", ".")) : null,
        unit,
        linkedHabitId: linkedHabitId || null,
        notes,
      };
      const valid = validateGoalPayload(draft, allGoals);
      await onSave(valid, Boolean(editingGoal));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar a meta.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <div className="mb-6 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-2xl font-semibold tracking-tight">{editingGoal ? "Editar meta" : "Nova meta"}</h3>
          <p className="mt-1 text-sm text-muted">
            {editingGoal
              ? "Atualize informações, prazos ou vínculos da sua meta."
              : "Defina seu objetivo, vincule a uma meta maior ou a um hábito se quiser."}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full px-2.5 py-1 text-muted transition hover:bg-card-2 hover:text-foreground"
        >
          ✕
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block space-y-1.5">
          <span className="text-sm text-muted">Nome da meta *</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={GOAL_BOUNDS.MAX_TITLE}
            placeholder="Ex: Ler 20 livros em 2027"
            required
            className={input}
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-sm text-muted">Descrição detalhada</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            maxLength={GOAL_BOUNDS.MAX_DESCRIPTION}
            placeholder="Por que essa meta importa e como você pretende alcançá-la?"
            className={input}
          />
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-sm text-muted">Período</span>
            <select value={period} onChange={(e) => handlePeriodChange(e.target.value as GoalPeriod)} className={input}>
              {PERIOD_OPTIONS.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#182638] text-[#eef2f7]">
                  {p.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm text-muted">Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as GoalStatus)} className={input}>
              {STORED_STATUS_OPTIONS.map((s) => (
                <option key={s.id} value={s.id} className="bg-[#182638] text-[#eef2f7]">
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-sm text-muted">Data de início *</span>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required className={input} />
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm text-muted">Data de término *</span>
            <input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} required className={input} />
          </label>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-muted">Categoria *</span>
            <button
              type="button"
              onClick={() => {
                setCustomCategoryMode((v) => !v);
                if (!customCategoryMode) setCategory("");
                else setCategory(categories[0] ?? "Estudos");
              }}
              className="text-xs font-medium text-accent transition hover:brightness-110"
            >
              {customCategoryMode ? "Escolher existente" : "+ Nova categoria"}
            </button>
          </div>
          {customCategoryMode ? (
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              maxLength={GOAL_BOUNDS.MAX_CATEGORY}
              placeholder="Ex: Idiomas, Espiritualidade..."
              required
              className={input}
            />
          ) : (
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={input}>
              {categories.map((c) => (
                <option key={c} value={c} className="bg-[#182638] text-[#eef2f7]">
                  {c}
                </option>
              ))}
            </select>
          )}
        </div>

        <label className="block space-y-1.5">
          <span className="text-sm text-muted">Meta superior vinculada (opcional)</span>
          <select value={parentGoalId} onChange={(e) => setParentGoalId(e.target.value)} className={input}>
            <option value="" className="bg-[#182638] text-[#eef2f7]">
              Nenhuma (meta independente)
            </option>
            {availableParents.map((g) => (
              <option key={g.id} value={g.id} className="bg-[#182638] text-[#eef2f7]">
                [{g.year}] {g.title}
              </option>
            ))}
          </select>
        </label>

        <div className="space-y-3 rounded-2xl border border-border bg-card-2/50 p-4">
          <div className="text-xs font-medium tracking-wider text-muted uppercase">Acompanhamento de progresso</div>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: "percentage", label: "Percentual (%)" },
                { id: "quantitative", label: "Quantitativo" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTrackingType(opt.id)}
                className={`rounded-xl border px-3 py-2 text-sm font-medium transition ${
                  trackingType === opt.id
                    ? "border-accent bg-accent/15 text-foreground"
                    : "border-border bg-[#102030] text-muted hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label className="block space-y-1.5">
            <span className="text-sm text-muted">Vincular a um hábito do Evoluo (opcional)</span>
            <select value={linkedHabitId} onChange={(e) => handleHabitChange(e.target.value)} className={input}>
              <option value="" className="bg-[#182638] text-[#eef2f7]">
                Sem vínculo com hábito
              </option>
              {habits.map((h) => (
                <option key={h.id} value={h.id} className="bg-[#182638] text-[#eef2f7]">
                  {h.label} ({h.unit === "min" ? "tempo" : h.unit === "pages" ? "páginas" : "vezes"})
                </option>
              ))}
            </select>
          </label>

          {linkedPreview?.habit && (
            <p className="rounded-xl border border-[#54cf98]/25 bg-[#54cf98]/10 px-3 py-2 text-xs text-[#69d6a0]">
              Acumulado de <b>{linkedPreview.habit.label}</b> entre {startDate} e {endDate}:{" "}
              <b>
                {formatGoalValue(
                  linkedPreview.convertedTotal,
                  unit || (linkedPreview.habit.unit === "min" ? "horas" : linkedPreview.habit.unit === "pages" ? "pág." : "vezes"),
                )}
              </b>
              {linkedPreview.habit.unit === "min" && " (convertido automaticamente dos registros diários)"}
            </p>
          )}

          {trackingType === "percentage" && !linkedHabitId ? (
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-sm text-muted">
                <span>Progresso atual</span>
                <span className="font-semibold text-foreground tabular-nums">{progress || 0}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Number(progress) || 0}
                onChange={(e) => setProgress(e.target.value)}
                className="w-full accent-[#91b9e6]"
              />
            </label>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block space-y-1.5">
                  <span className="text-xs text-muted">Valor inicial</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={startValue}
                    onChange={(e) => setStartValue(e.target.value)}
                    className={input}
                  />
                </label>

                {!linkedHabitId && (
                  <label className="block space-y-1.5">
                    <span className="text-xs text-muted">Valor atual</span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={currentValue}
                      onChange={(e) => setCurrentValue(e.target.value)}
                      className={input}
                    />
                  </label>
                )}

                <label className={`block space-y-1.5 ${linkedHabitId ? "sm:col-span-2" : ""}`}>
                  <span className="text-xs text-muted">Valor-alvo *</span>
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    value={targetValue}
                    onChange={(e) => setTargetValue(e.target.value)}
                    placeholder="Ex: 300"
                    required
                    className={input}
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs text-muted">Unidade de medida</span>
                <input
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  maxLength={GOAL_BOUNDS.MAX_UNIT}
                  placeholder="Ex: livros, horas, R$, projetos"
                  className={input}
                />
              </label>
            </>
          )}
        </div>

        <label className="block space-y-1.5">
          <span className="text-sm text-muted">Observações</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            maxLength={GOAL_BOUNDS.MAX_NOTES}
            placeholder="Notas, recursos ou estratégias para esta meta..."
            className={input}
          />
        </label>

        {error && (
          <p className="rounded-xl border border-[#e5968e]/30 bg-[#e5968e]/10 px-3 py-2 text-sm text-[#e5968e]">{error}</p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={pending}
            onClick={onClose}
            className="rounded-full border border-border bg-[#33465d] px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-[#425a75] disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={pending}
            className="rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-accent-ink transition hover:brightness-105 disabled:opacity-50"
          >
            {pending ? "Salvando…" : editingGoal ? "Salvar alterações" : "Criar meta"}
          </button>
        </div>
      </form>
    </>
  );
}
