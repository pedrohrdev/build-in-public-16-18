"use client";

import { useHabits, usePreferences } from "./preferences-context";
import { fieldName, formatHabitInputValue, HABIT_UNIT_META, habitAmount, type HabitUnit } from "@/lib/preferences";
import { AnimatePresence, motion } from "motion/react";
import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useCloud } from "./firebase-provider";
import type { DayLite, NewDayState } from "@/lib/dashboard";
import { brDate, longDate } from "@/lib/format";
import { DayCommits } from "./commits";
import { EASE } from "./ui";

/* ------------------------------------------------------------ contexto */

type OverlayTarget = { date: string; habitId?: string };
type Ctx = { openDay: (date: string, habitId?: string) => void; openNew: () => void };
const OverlayCtx = createContext<Ctx>({ openDay: () => {}, openNew: () => {} });
export const useOverlays = () => useContext(OverlayCtx);

export function OverlayProvider({ days, today, children }: { days: DayLite[]; today: string; children: ReactNode }) {
  const [target, setTarget] = useState<OverlayTarget | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const open = !!target || newOpen;

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
  }, [open]);

  return (
    <OverlayCtx.Provider value={{ openDay: (date, habitId) => setTarget({ date, habitId }), openNew: () => setNewOpen(true) }}>
      {children}
      <AnimatePresence>
        {target && (
          <DayModal
            key="day"
            days={days}
            date={target.date}
            habitId={target.habitId}
            onShowFullDay={() => setTarget((cur) => (cur ? { date: cur.date } : null))}
            onChange={(nextDate) => setTarget((cur) => (cur ? { ...cur, date: nextDate } : { date: nextDate }))}
            onClose={() => setTarget(null)}
          />
        )}
        {newOpen && <NewDayDrawer key="new" today={today} onClose={() => setNewOpen(false)} />}
      </AnimatePresence>
    </OverlayCtx.Provider>
  );
}

function Backdrop({ onClose }: { onClose: () => void }) {
  return (
    <motion.div
      className="fixed inset-0 z-40 bg-[#050d17]/65 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    />
  );
}

/* ------------------------------------------------------------- dia */

function dayHabitDefault(d: DayLite, id: string, unit: HabitUnit) {
  if (unit === "boolean") {
    const raw = d.custom?.[id];
    return raw === 1 ? "1" : raw === 0 ? "0" : "";
  }
  if (unit === "time") {
    const raw = d.custom?.[id];
    return typeof raw === "number" ? formatHabitInputValue(raw, unit) : "";
  }
  return formatHabitInputValue(habitAmount(d, id), unit);
}

function habitHasRecord(d: DayLite, id: string, unit: HabitUnit) {
  if (unit === "boolean") {
    const raw = d.custom?.[id];
    return raw === 0 || raw === 1;
  }
  if (unit === "time") {
    return typeof d.custom?.[id] === "number";
  }
  return habitAmount(d, id) > 0;
}

function HabitValueInput({
  id,
  unit,
  defaultValue,
  monthly = false,
}: {
  id: string;
  unit: HabitUnit;
  defaultValue?: string;
  monthly?: boolean;
}) {
  const meta = HABIT_UNIT_META[unit];
  if (meta.inputKind === "boolean") {
    return (
      <select name={fieldName(id)} defaultValue={defaultValue ?? ""} className={input}>
        <option value="" className="bg-[#182638] text-[#eef2f7]">
          Sem registro
        </option>
        <option value="1" className="bg-[#182638] text-[#eef2f7]">
          Sim
        </option>
        <option value="0" className="bg-[#182638] text-[#eef2f7]">
          Não
        </option>
      </select>
    );
  }
  if (meta.inputKind === "time") {
    return (
      <input
        type="time"
        name={fieldName(id)}
        defaultValue={defaultValue ?? ""}
        className={`${input} [color-scheme:dark]`}
      />
    );
  }
  return (
    <input
      name={fieldName(id)}
      defaultValue={defaultValue}
      placeholder={monthly ? meta.monthlyPlaceholder : meta.placeholder}
      inputMode={meta.inputKind === "duration" ? "text" : meta.inputKind === "decimal" ? "decimal" : "numeric"}
      className={input}
    />
  );
}

function DayModal({
  days,
  date,
  habitId,
  onShowFullDay,
  onChange,
  onClose,
}: {
  days: DayLite[];
  date: string;
  habitId?: string;
  onShowFullDay: () => void;
  onChange: (d: string) => void;
  onClose: () => void;
}) {
  const HABITS = useHabits();
  const preferences = usePreferences();
  const { updateDay } = useCloud();
  const i = days.findIndex((d) => d.date === date);
  const d = days[i];
  const prev = days[i - 1];
  const next = days[i + 1];
  const [dir, setDir] = useState(0);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<NewDayState>(null);

  const go = (to: DayLite | undefined, step: number) => {
    if (!to) return;
    setDir(step);
    setFeedback(null);
    onChange(to.date);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") go(prev, -1);
      if (e.key === "ArrowRight") go(next, 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!d) return null;

  const focusedHabit = habitId ? HABITS[habitId] : undefined;
  const focusedAmount = focusedHabit ? habitAmount(d, focusedHabit.id) : 0;
  const focusedHasRecord = focusedHabit ? habitHasRecord(d, focusedHabit.id, focusedHabit.unit) : false;

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setFeedback(null);
    try {
      const res = await updateDay(d.date, new FormData(e.currentTarget), focusedHabit?.id);
      setFeedback(res);
    } finally {
      setPending(false);
    }
  }

  const chips = [
    ...Object.values(HABITS).map((h) => ({
      label: h.label,
      value: habitHasRecord(d, h.id, h.unit) ? h.format(habitAmount(d, h.id)) : null,
      color: h.color,
    })),
    { label: "nota do dia", value: d.score != null ? `${d.score}/10` : null, color: "var(--accent)" },
  ].filter((c) => c.value);

  return (
    <>
      <Backdrop onClose={onClose} />
      <motion.div
        role="dialog"
        aria-modal
        className="fixed inset-x-3 top-[6vh] bottom-[6vh] z-50 mx-auto flex max-w-2xl flex-col overflow-hidden rounded-[22px] border border-border bg-[#132234] text-foreground shadow-2xl"
        initial={{ opacity: 0, y: 40, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 30, scale: 0.97 }}
        transition={{ duration: 0.4, ease: EASE }}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3">
          <button
            disabled={!prev}
            onClick={() => go(prev, -1)}
            className="rounded-full px-3 py-1.5 text-sm text-muted transition hover:bg-card-2 hover:text-foreground disabled:opacity-30"
          >
            ← anterior
          </button>
          <button onClick={onClose} className="rounded-full px-3 py-1.5 text-sm text-muted hover:bg-card-2 hover:text-foreground">
            fechar ✕
          </button>
          <button
            disabled={!next}
            onClick={() => go(next, 1)}
            className="rounded-full px-3 py-1.5 text-sm text-muted transition hover:bg-card-2 hover:text-foreground disabled:opacity-30"
          >
            próximo →
          </button>
        </div>
        <div className="relative flex-1 overflow-y-auto">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={d.date}
              className="space-y-6 p-6 md:p-8"
              initial={{ opacity: 0, x: dir * 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: dir * -40 }}
              transition={{ duration: 0.25, ease: EASE }}
            >
              <div>
                <div className="text-sm text-muted">
                  Day {d.dayNumber ?? "?"} · {brDate(d.date)}
                </div>
                <h3 className="mt-1 text-3xl font-semibold tracking-tight first-letter:uppercase">{longDate(d.date)}</h3>
                {focusedHabit && (
                  <div className="mt-2 inline-flex items-center gap-2 rounded-full border border-border bg-card-2 px-3 py-1 text-xs text-muted">
                    <span className="h-2 w-2 rounded-full" style={{ background: focusedHabit.color }} />
                    {focusedHabit.label}
                  </div>
                )}
              </div>

              {focusedHabit ? (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-border bg-card-2 p-5">
                    <div className="text-3xl font-semibold tabular-nums" style={{ color: focusedHabit.color }}>
                      {focusedHasRecord ? focusedHabit.format(focusedAmount) : "Sem registro"}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-sm text-muted">
                      <span className="h-2 w-2 rounded-full" style={{ background: focusedHabit.color }} />
                      {focusedHabit.label} em {brDate(d.date)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onShowFullDay();
                      setFeedback(null);
                    }}
                    className="rounded-full border border-border px-4 py-2 text-xs font-medium text-muted transition hover:bg-card-2 hover:text-foreground"
                  >
                    Ver dia completo →
                  </button>
                </div>
              ) : (
                <>
                  {chips.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {chips.map((c, k) => (
                        <motion.div
                          key={c.label}
                          className="rounded-2xl border border-border bg-card-2 px-4 py-3"
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.05 * k }}
                        >
                          <div className="text-xl font-semibold tabular-nums">{c.value}</div>
                          <div className="flex items-center gap-1.5 text-xs text-muted">
                            <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
                            {c.label}
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-2xl bg-card-2 px-4 py-3 text-sm text-muted">Dia sem tempo registrado.</p>
                  )}
                  {d.study && <Block label="Estudo">{d.study}</Block>}
                  {d.learned && <Block label="O que aprendi">{d.learned}</Block>}
                  {d.notes && <Block label="Notas">{d.notes}</Block>}
                  {preferences.github && <DayCommits date={d.date} />}
                  {d.groupedWith.length > 0 && (
                    <p className="text-sm text-muted">Agrupado com {d.groupedWith.map(brDate).join(", ")}.</p>
                  )}
                  {d.warnings.map((w) => (
                    <p key={w} className="text-sm text-amber-400">⚠ {w}</p>
                  ))}
                </>
              )}

              <form
                key={`${d.date}-${focusedHabit?.id ?? "all"}`}
                onSubmit={handleSave}
                className="space-y-4 rounded-2xl border border-border bg-card-2/60 p-4 md:p-5"
              >
                <div className="text-xs font-medium tracking-wider text-muted uppercase">
                  {focusedHabit ? `Editar ${focusedHabit.label}` : "Editar dia"}
                </div>

                {focusedHabit ? (
                  <>
                    <label className="block space-y-1.5">
                      <span className="flex items-center gap-1.5 text-sm text-muted">
                        <span className="h-2 w-2 rounded-full" style={{ background: focusedHabit.color }} />
                        {focusedHabit.label}{" "}
                        <span className="text-xs">({HABIT_UNIT_META[focusedHabit.unit].hint})</span>
                      </span>
                      <HabitValueInput
                        id={focusedHabit.id}
                        unit={focusedHabit.unit}
                        defaultValue={dayHabitDefault(d, focusedHabit.id, focusedHabit.unit)}
                      />
                    </label>
                    <p className="text-xs text-muted">
                      Apenas <span className="font-medium text-foreground">{focusedHabit.label}</span> será alterado neste dia. Deixe em branco para remover este registro.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {Object.values(HABITS).map((h) => (
                        <label key={h.id} className="block space-y-1.5">
                          <span className="flex items-center gap-1.5 text-sm text-muted">
                            <span className="h-2 w-2 rounded-full" style={{ background: h.color }} />
                            {h.label}{" "}
                            <span className="text-xs">({HABIT_UNIT_META[h.unit].shortLabel})</span>
                          </span>
                          <HabitValueInput
                            id={h.id}
                            unit={h.unit}
                            defaultValue={dayHabitDefault(d, h.id, h.unit)}
                          />
                        </label>
                      ))}
                      <label className="block space-y-1.5">
                        <span className="flex items-center gap-1.5 text-sm text-muted">
                          <span className="h-2 w-2 rounded-full bg-accent" />
                          Nota do dia <span className="text-xs">(0 a 10)</span>
                        </span>
                        <input
                          type="number"
                          name="score"
                          min="0"
                          max="10"
                          step="0.5"
                          defaultValue={d.score ?? ""}
                          placeholder="8"
                          className={input}
                        />
                      </label>
                    </div>
                    <label className="block space-y-1.5">
                      <span className="text-sm text-muted">Estudo</span>
                      <textarea name="study" rows={3} defaultValue={d.study} className={input} />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-sm text-muted">O que aprendi</span>
                      <textarea name="learned" rows={4} defaultValue={d.learned} className={input} />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-sm text-muted">Notas</span>
                      <textarea name="notes" rows={3} defaultValue={d.notes} className={input} />
                    </label>
                  </>
                )}

                {feedback && (
                  <p
                    className={`rounded-xl border px-3 py-2 text-sm ${
                      feedback.ok
                        ? "border-[#54cf98]/30 bg-[#54cf98]/10 text-[#69d6a0]"
                        : "border-[#e5968e]/30 bg-[#e5968e]/10 text-[#e5968e]"
                    }`}
                  >
                    {feedback.message}
                  </p>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={pending}
                    className="rounded-full bg-accent px-5 py-2 text-sm font-semibold text-accent-ink transition hover:brightness-105 disabled:opacity-50"
                  >
                    {pending ? "Salvando…" : focusedHabit ? "Salvar alteração" : "Salvar alterações"}
                  </button>
                </div>
              </form>
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>
    </>
  );
}

function Block({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-xs font-medium tracking-wider text-muted uppercase">{label}</div>
      <p className="leading-relaxed whitespace-pre-line">{children}</p>
    </div>
  );
}

/* ------------------------------------------------------- registrar dia */

export const input =
  "w-full rounded-xl border border-border bg-[#102030] px-3.5 py-2.5 text-sm text-foreground placeholder:text-faint outline-none transition focus:border-accent focus:ring-2 focus:ring-[var(--glow)]";

function NewDayDrawer({ today, onClose }: { today: string; onClose: () => void }) {
  const { createDay } = useCloud();
  const [state, setState] = useState<NewDayState>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    try {
      const res = await createDay(new FormData(e.currentTarget));
      setState(res);
    } finally {
      setPending(false);
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <Backdrop onClose={onClose} />
      <motion.aside
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col overflow-y-auto border-l border-border bg-[#132234] p-6 text-foreground shadow-2xl"
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", stiffness: 260, damping: 32 }}
      >
        <div className="mb-6 flex items-start justify-between">
          <div>
            <h3 className="text-2xl font-semibold">Registrar dia</h3>
            <p className="mt-1 text-sm text-muted">Salva direto no Firebase Firestore. Nunca sobrescreve um dia existente.</p>
          </div>
          <button onClick={onClose} className="rounded-full px-2 py-1 text-muted hover:bg-card-2">✕</button>
        </div>

        <AnimatePresence mode="wait">
          {state?.ok ? (
            <motion.div key="ok" className="relative flex flex-1 flex-col items-center justify-center text-center" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
              <Burst />
              <motion.div className="text-6xl" initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 300, damping: 12 }}>
                🔥
              </motion.div>
              <p className="mt-4 text-xl font-semibold">{state.message}</p>
              <button onClick={onClose} className="mt-8 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-accent-ink">
                Ver no painel
              </button>
            </motion.div>
          ) : (
            <motion.form key="form" onSubmit={handleSubmit} className="space-y-4" exit={{ opacity: 0, y: -10 }}>
              <DayFields defaultDate={today} max={today} />
              <motion.button
                whileTap={{ scale: 0.97 }}
                disabled={pending}
                className="w-full rounded-full bg-accent py-3 text-sm font-semibold text-accent-ink transition hover:brightness-105 disabled:opacity-50"
              >
                {pending ? "Salvando…" : "Salvar dia"}
              </motion.button>
              {state && !state.ok && (
                <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="text-sm text-[#e5968e]">
                  {state.message}
                </motion.p>
              )}
            </motion.form>
          )}
        </AnimatePresence>
      </motion.aside>
    </>
  );
}

// Campos de um dia (usados na gaveta "Registrar dia" e no registro retroativo da aba Mês)
export function DayFields({ defaultDate, max, min }: { defaultDate: string; max: string; min?: string }) {
  return (
    <>
      <label className="block space-y-1.5">
        <span className="text-sm text-muted">Data</span>
        <input type="date" name="date" defaultValue={defaultDate} min={min} max={max} required className={input} />
      </label>
      <HabitFields />
      <label className="block space-y-1.5">
        <span className="flex items-center gap-1.5 text-sm text-muted">
          <span className="h-2 w-2 rounded-full bg-accent" />
          Nota do dia <span className="text-xs">(0 a 10, opcional)</span>
        </span>
        <input type="number" name="score" min="0" max="10" step="0.5" placeholder="8" className={input} />
      </label>
      <label className="block space-y-1.5">
        <span className="text-sm text-muted">O que aprendi</span>
        <textarea name="learned" rows={5} className={input} />
      </label>
      <label className="block space-y-1.5">
        <span className="text-sm text-muted">Notas</span>
        <textarea name="notes" rows={3} className={input} />
      </label>
    </>
  );
}

// Explosão de partículas ao salvar
function Burst() {
  const colors = ["var(--prog)", "var(--eng)", "var(--read)", "var(--accent)"];
  return (
    <div className="pointer-events-none absolute top-1/2 left-1/2">
      {Array.from({ length: 28 }, (_, i) => {
        const angle = (i / 28) * Math.PI * 2;
        const dist = 90 + (i % 4) * 30;
        return (
          <motion.span
            key={i}
            className="absolute h-2 w-2 rounded-full"
            style={{ background: colors[i % 4] }}
            initial={{ x: 0, y: -60, opacity: 1, scale: 1 }}
            animate={{ x: Math.cos(angle) * dist, y: Math.sin(angle) * dist - 60, opacity: 0, scale: 0.4 }}
            transition={{ duration: 1.1, ease: "easeOut" }}
          />
        );
      })}
    </div>
  );
}

export function HabitFields({ monthly = false }: { monthly?: boolean }) {
  const habits = useHabits();
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {Object.values(habits).map((h) => (
        <label key={h.id} className="block space-y-1.5">
          <span className="flex items-center gap-1.5 text-sm text-muted">
            <span className="h-2 w-2 rounded-full" style={{ background: h.color }} />
            {h.label} <span className="text-xs">({HABIT_UNIT_META[h.unit].shortLabel})</span>
          </span>
          <HabitValueInput id={h.id} unit={h.unit} monthly={monthly} />
        </label>
      ))}
    </div>
  );
}
