"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { DayLite, SummaryLite } from "@/lib/dashboard";
import { brDate } from "@/lib/format";
import {
  createCloudGoalTask,
  createCloudGoalUpdate,
  deleteCloudGoalTask,
  deleteCloudGoalUpdate,
  loadGoalDetails,
  updateCloudGoalTask,
} from "@/lib/firestore-store";
import {
  GOAL_BOUNDS,
  PERIOD_LABEL,
  STATUS_META,
  STORED_STATUS_OPTIONS,
  clampProgress,
  formatGoalValue,
  getAncestorChain,
  getDirectChildren,
  makeSafeId,
  resolveGoalMetrics,
  suggestedChildPeriod,
  type Goal,
  type GoalPeriod,
  type GoalStatus,
  type GoalTask,
  type GoalUpdate,
} from "@/lib/goals";
import type { Habit } from "@/lib/preferences";
import { AreaChart } from "./charts";
import { input } from "./overlays";
import { EASE } from "./ui";

type GoalDetailModalProps = {
  goal: Goal | null;
  allGoals: Goal[];
  uid: string;
  today: string;
  habits: Habit[];
  days: DayLite[];
  summaries: SummaryLite[];
  onClose: () => void;
  onSelectGoal: (goalId: string) => void;
  onEdit: (goal: Goal) => void;
  onDelete: (goal: Goal) => Promise<void>;
  onCreateChild: (parentId: string, period: GoalPeriod) => void;
  onUpdateGoal: (next: Goal) => Promise<void>;
};

export function GoalDetailModal(props: GoalDetailModalProps) {
  const { goal, onClose } = props;

  useEffect(() => {
    if (!goal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goal, onClose]);

  return (
    <AnimatePresence>
      {goal && (
        <>
          <motion.div
            key="goal-detail-backdrop"
            className="fixed inset-0 z-40 bg-[#050d17]/70 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            key="goal-detail-dialog"
            role="dialog"
            aria-modal
            className="fixed inset-x-3 top-[4vh] bottom-[4vh] z-50 mx-auto flex max-w-3xl flex-col overflow-hidden rounded-[22px] border border-border bg-[#132234] text-foreground shadow-2xl"
            initial={{ opacity: 0, y: 36, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.97 }}
            transition={{ duration: 0.35, ease: EASE }}
          >
            <GoalDetailInner key={goal.id} {...props} goal={goal} />
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function GoalDetailInner({
  goal,
  allGoals,
  uid,
  today,
  habits,
  days,
  summaries,
  onClose,
  onSelectGoal,
  onEdit,
  onDelete,
  onCreateChild,
  onUpdateGoal,
}: Omit<GoalDetailModalProps, "goal"> & { goal: Goal }) {
  const [tasks, setTasks] = useState<GoalTask[]>([]);
  const [updates, setUpdates] = useState<GoalUpdate[]>([]);
  const [loadingSub, setLoadingSub] = useState(true);
  const [subError, setSubError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Progress update form state
  const resolved = useMemo(
    () => resolveGoalMetrics(goal, days, summaries, habits, today),
    [goal, days, summaries, habits, today],
  );
  const [progInput, setProgInput] = useState(String(Math.round(resolved.progress)));
  const [valInput, setValInput] = useState(resolved.currentValue != null ? String(resolved.currentValue) : "0");
  const [updateNote, setUpdateNote] = useState("");
  const [updateDate, setUpdateDate] = useState(today);
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  // Task form state
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskDue, setTaskDue] = useState("");
  const [savingTask, setSavingTask] = useState(false);

  // Notes editor
  const [notesDraft, setNotesDraft] = useState(goal.notes);
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesMsg, setNotesMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadGoalDetails(uid, goal.id)
      .then((res) => {
        if (!active) return;
        setTasks(res.tasks);
        setUpdates(res.updates);
      })
      .catch((err) => {
        if (!active) return;
        setSubError(err instanceof Error ? err.message : "Não foi possível carregar tarefas e histórico.");
      })
      .finally(() => {
        if (active) setLoadingSub(false);
      });
    return () => {
      active = false;
    };
  }, [uid, goal.id]);

  const ancestors = useMemo(() => getAncestorChain(goal.id, allGoals), [goal.id, allGoals]);
  const children = useMemo(() => getDirectChildren(goal.id, allGoals), [goal.id, allGoals]);
  const statusMeta = STATUS_META[resolved.displayStatus];

  const completedTasks = tasks.filter((t) => t.completed).length;

  async function handleStatusChange(nextStatus: GoalStatus) {
    setSubError(null);
    try {
      await onUpdateGoal({
        ...goal,
        status: nextStatus,
        progress: nextStatus === "completed" ? 100 : goal.progress,
      });
    } catch (err) {
      setSubError(err instanceof Error ? err.message : "Erro ao alterar status.");
    }
  }

  async function handleRecordUpdate(e: FormEvent) {
    e.preventDefault();
    setSavingUpdate(true);
    setSubError(null);
    setUpdateMsg(null);
    try {
      const isQuant = goal.trackingType === "quantitative" && !resolved.linkedHabit;
      let nextProg = resolved.progress;
      let nextVal: number | null = resolved.currentValue;

      if (resolved.linkedHabit) {
        nextVal = resolved.currentValue;
        nextProg = resolved.progress;
      } else if (isQuant) {
        const parsedVal = Number(valInput.replace(",", "."));
        if (!Number.isFinite(parsedVal) || parsedVal < 0) throw new Error("Informe um valor válido.");
        nextVal = parsedVal;
        const start = goal.startValue ?? 0;
        const target = goal.targetValue ?? 0;
        nextProg = target > start ? clampProgress(((parsedVal - start) / (target - start)) * 100) : 0;
      } else {
        const parsedProg = Number(progInput.replace(",", "."));
        if (!Number.isFinite(parsedProg) || parsedProg < 0 || parsedProg > 100) {
          throw new Error("Informe um percentual entre 0 e 100.");
        }
        nextProg = clampProgress(parsedProg);
        nextVal = null;
      }

      const snap: GoalUpdate = {
        id: makeSafeId("upd"),
        goalId: goal.id,
        date: updateDate || today,
        progress: nextProg,
        value: nextVal,
        note: updateNote.trim().slice(0, GOAL_BOUNDS.MAX_UPDATE_NOTE),
        createdAt: Date.now(),
      };

      await createCloudGoalUpdate(uid, snap);
      setUpdates((prev) => [...prev, snap].sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt ?? 0) - (b.createdAt ?? 0)));

      if (!resolved.linkedHabit) {
        const nextStatus: GoalStatus = nextProg >= 100 ? "completed" : nextProg > 0 && goal.status === "not_started" ? "in_progress" : goal.status;
        await onUpdateGoal({
          ...goal,
          progress: nextProg,
          currentValue: isQuant ? nextVal : goal.currentValue,
          status: nextStatus,
        });
      }

      setUpdateNote("");
      setUpdateMsg("Atualização registrada!");
    } catch (err) {
      setSubError(err instanceof Error ? err.message : "Erro ao registrar atualização.");
    } finally {
      setSavingUpdate(false);
    }
  }

  async function handleDeleteUpdate(updateId: string) {
    setSubError(null);
    try {
      await deleteCloudGoalUpdate(uid, goal.id, updateId);
      setUpdates((prev) => prev.filter((u) => u.id !== updateId));
    } catch (err) {
      setSubError(err instanceof Error ? err.message : "Erro ao excluir atualização.");
    }
  }

  async function handleAddTask(e: FormEvent) {
    e.preventDefault();
    const title = taskTitle.trim();
    if (!title) return;
    setSavingTask(true);
    setSubError(null);
    try {
      const task: GoalTask = {
        id: makeSafeId("tsk"),
        goalId: goal.id,
        title: title.slice(0, GOAL_BOUNDS.MAX_TASK_TITLE),
        description: taskDesc.trim().slice(0, GOAL_BOUNDS.MAX_TASK_DESCRIPTION),
        completed: false,
        dueDate: taskDue || null,
        createdAt: Date.now(),
      };
      await createCloudGoalTask(uid, task);
      setTasks((prev) => [task, ...prev]);
      setTaskTitle("");
      setTaskDesc("");
      setTaskDue("");
    } catch (err) {
      setSubError(err instanceof Error ? err.message : "Erro ao criar tarefa.");
    } finally {
      setSavingTask(false);
    }
  }

  async function handleToggleTask(task: GoalTask) {
    setSubError(null);
    const updated: GoalTask = { ...task, completed: !task.completed };
    setTasks((prev) =>
      prev
        .map((t) => (t.id === task.id ? updated : t))
        .sort((a, b) => Number(a.completed) - Number(b.completed) || (a.createdAt ?? 0) - (b.createdAt ?? 0)),
    );
    try {
      await updateCloudGoalTask(uid, updated);
    } catch (err) {
      setTasks((prev) => prev.map((t) => (t.id === task.id ? task : t)));
      setSubError(err instanceof Error ? err.message : "Erro ao atualizar tarefa.");
    }
  }

  async function handleDeleteTask(taskId: string) {
    setSubError(null);
    try {
      await deleteCloudGoalTask(uid, goal.id, taskId);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    } catch (err) {
      setSubError(err instanceof Error ? err.message : "Erro ao excluir tarefa.");
    }
  }

  async function handleSaveNotes() {
    setSavingNotes(true);
    setNotesMsg(null);
    setSubError(null);
    try {
      await onUpdateGoal({ ...goal, notes: notesDraft.trim().slice(0, GOAL_BOUNDS.MAX_NOTES) });
      setNotesMsg("Anotações salvas.");
    } catch (err) {
      setSubError(err instanceof Error ? err.message : "Erro ao salvar anotações.");
    } finally {
      setSavingNotes(false);
    }
  }

  async function handleConfirmDelete() {
    setDeleting(true);
    try {
      await onDelete(goal);
      onClose();
    } catch (err) {
      setSubError(err instanceof Error ? err.message : "Erro ao excluir meta.");
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3">
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted">
          <span className="truncate">{PERIOD_LABEL[goal.period]}</span>
          <span>·</span>
          <span className="truncate">{goal.category}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onEdit(goal)}
            className="rounded-full border border-border bg-[#33465d] px-3.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-[#425a75]"
          >
            Editar
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete((v) => !v)}
            className="rounded-full border border-[#e5968e]/30 bg-[#e5968e]/10 px-3.5 py-1.5 text-xs font-medium text-[#e5968e] transition hover:bg-[#e5968e]/20"
          >
            Excluir
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-2.5 py-1 text-sm text-muted transition hover:bg-card-2 hover:text-foreground"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto p-6 md:p-8">
        {confirmDelete && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e5968e]/35 bg-[#e5968e]/10 p-4">
            <p className="text-sm text-[#e5968e]">
              Excluir <b>{goal.title}</b>?
              {children.length > 0 && ` As ${children.length} submetas vinculadas ficarão independentes.`}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-full border border-border bg-[#33465d] px-3.5 py-1.5 text-xs font-medium text-foreground"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="rounded-full bg-[#e5968e] px-4 py-1.5 text-xs font-semibold text-[#0d1b2a] disabled:opacity-50"
              >
                {deleting ? "Excluindo…" : "Confirmar exclusão"}
              </button>
            </div>
          </div>
        )}

        {subError && (
          <p className="rounded-2xl border border-[#e5968e]/35 bg-[#e5968e]/10 px-4 py-2.5 text-sm text-[#e5968e]">{subError}</p>
        )}

        {/* Hierarquia breadcrumb */}
        {ancestors.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
            {ancestors.map((anc) => (
              <span key={anc.id} className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onSelectGoal(anc.id)}
                  className="rounded-md bg-card-2 px-2 py-1 transition hover:bg-[#2a3f59] hover:text-foreground"
                >
                  {anc.title}
                </button>
                <span className="text-faint">›</span>
              </span>
            ))}
            <span className="px-1 font-medium text-foreground">{goal.title}</span>
          </div>
        )}

        {/* Informações gerais */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="text-2xl font-bold tracking-tight text-[#eef2f7] md:text-3xl">{goal.title}</h3>
              <p className="mt-1.5 text-sm text-muted">
                {brDate(goal.startDate)} até {brDate(goal.endDate)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="rounded-full border px-3 py-1 text-xs font-medium"
                style={{ color: statusMeta.color, background: statusMeta.bg, borderColor: statusMeta.border }}
              >
                {statusMeta.label}
              </span>
              <select
                value={goal.status}
                aria-label="Alterar status da meta"
                onChange={(e) => handleStatusChange(e.target.value as GoalStatus)}
                className="rounded-full border border-border bg-[#102030] px-3 py-1 text-xs text-foreground outline-none focus:border-accent"
              >
                {STORED_STATUS_OPTIONS.map((s) => (
                  <option key={s.id} value={s.id} className="bg-[#182638] text-[#eef2f7]">
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {goal.description && <p className="leading-relaxed whitespace-pre-line text-[#d6dfeb]">{goal.description}</p>}

          {resolved.linkedHabit && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-[#54cf98]/30 bg-[#54cf98]/10 px-3 py-1.5 text-xs text-[#69d6a0]">
              <span className="h-2 w-2 rounded-full bg-[#54cf98]" />
              Sincronizada com hábito: <b>{resolved.linkedHabit.label}</b> ({formatGoalValue(resolved.habitContribution, resolved.unitLabel)} no período)
            </div>
          )}
        </div>

        {/* Progresso e atualização */}
        <section className="space-y-4 rounded-2xl border border-border bg-card-2/60 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-xs font-medium tracking-wider text-muted uppercase">Progresso</span>
            <div className="flex items-baseline gap-2">
              {resolved.targetValue != null && (
                <span className="text-sm text-muted tabular-nums">
                  {formatGoalValue(resolved.currentValue, resolved.unitLabel)} / {formatGoalValue(resolved.targetValue, resolved.unitLabel)}
                </span>
              )}
              <span className="text-2xl font-bold text-accent tabular-nums">{Math.round(resolved.progress)}%</span>
            </div>
          </div>

          <div className="h-3 overflow-hidden rounded-full bg-[var(--empty)]">
            <motion.div
              className="h-full rounded-full"
              style={{ background: statusMeta.color }}
              initial={{ width: 0 }}
              animate={{ width: `${Math.min(100, resolved.progress)}%` }}
              transition={{ duration: 0.5, ease: EASE }}
            />
          </div>

          <form onSubmit={handleRecordUpdate} className="grid gap-3 pt-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            {resolved.linkedHabit ? (
              <p className="text-xs text-muted sm:col-span-2">
                O progresso atual vem automaticamente dos seus registros de <b>{resolved.linkedHabit.label}</b>. Salve um snapshot abaixo para registrar no gráfico de evolução.
              </p>
            ) : goal.trackingType === "quantitative" ? (
              <label className="block space-y-1">
                <span className="text-xs text-muted">Valor atual ({resolved.unitLabel || "un."})</span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={valInput}
                  onChange={(e) => setValInput(e.target.value)}
                  className={input}
                />
              </label>
            ) : (
              <label className="block space-y-1">
                <span className="text-xs text-muted">Percentual (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="1"
                  value={progInput}
                  onChange={(e) => setProgInput(e.target.value)}
                  className={input}
                />
              </label>
            )}

            {!resolved.linkedHabit && (
              <label className="block space-y-1">
                <span className="text-xs text-muted">Data</span>
                <input type="date" value={updateDate} onChange={(e) => setUpdateDate(e.target.value)} className={input} />
              </label>
            )}

            <button
              type="submit"
              disabled={savingUpdate}
              className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition hover:brightness-105 disabled:opacity-50"
            >
              {savingUpdate ? "Salvando…" : "Registrar"}
            </button>

            <input
              value={updateNote}
              onChange={(e) => setUpdateNote(e.target.value)}
              maxLength={GOAL_BOUNDS.MAX_UPDATE_NOTE}
              placeholder="Nota opcional sobre esta atualização..."
              className={`${input} sm:col-span-3`}
            />
          </form>

          {updateMsg && <p className="text-xs text-[#69d6a0]">{updateMsg}</p>}

          {updates.length >= 2 && (
            <div className="pt-2">
              <div className="mb-2 text-xs text-muted">Evolução ao longo do tempo</div>
              <AreaChart
                dates={updates.map((u) => u.date)}
                series={[{ key: `goal-${goal.id}`, label: "Progresso", color: statusMeta.color, values: updates.map((u) => u.progress) }]}
                format={(v) => `${Math.round(v)}%`}
                tickFormat={(v) => `${Math.round(v)}%`}
                height={150}
                unit={25}
              />
            </div>
          )}

          {loadingSub ? (
            <p className="text-xs text-muted">Carregando histórico…</p>
          ) : updates.length > 0 ? (
            <div className="space-y-2 pt-1">
              <div className="text-xs text-muted">Histórico de atualizações ({updates.length})</div>
              <ul className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                {[...updates].reverse().map((u) => (
                  <li key={u.id} className="flex items-start justify-between gap-3 rounded-xl border border-border bg-[#102030] px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-foreground tabular-nums">{Math.round(u.progress)}%</span>
                      {u.value != null && (
                        <span className="ml-1.5 text-muted tabular-nums">({formatGoalValue(u.value, resolved.unitLabel)})</span>
                      )}
                      <span className="ml-2 text-faint">{brDate(u.date)}</span>
                      {u.note && <p className="mt-0.5 text-muted">{u.note}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteUpdate(u.id)}
                      className="text-faint transition hover:text-[#e5968e]"
                      title="Remover registro"
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        {/* Submetas */}
        <section className="space-y-3 rounded-2xl border border-border bg-card-2/60 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-medium tracking-wider text-muted uppercase">Submetas ({children.length})</h4>
              <p className="mt-0.5 text-xs text-faint">Divida esta meta em etapas menores.</p>
            </div>
            <button
              type="button"
              onClick={() => onCreateChild(goal.id, suggestedChildPeriod(goal.period))}
              className="rounded-full border border-border bg-[#33465d] px-3.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-[#425a75]"
            >
              + Nova submeta
            </button>
          </div>
          {children.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma submeta vinculada ainda.</p>
          ) : (
            <div className="space-y-2">
              {children.map((child) => {
                const cm = resolveGoalMetrics(child, days, summaries, habits, today);
                const cMeta = STATUS_META[cm.displayStatus];
                return (
                  <button
                    key={child.id}
                    type="button"
                    onClick={() => onSelectGoal(child.id)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-[#102030] p-3 text-left transition hover:border-accent/50"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">{child.title}</span>
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                          style={{ color: cMeta.color, background: cMeta.bg }}
                        >
                          {cMeta.label}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--empty)]">
                        <div className="h-full rounded-full" style={{ width: `${Math.min(100, cm.progress)}%`, background: cMeta.color }} />
                      </div>
                    </div>
                    <span className="text-sm font-semibold tabular-nums" style={{ color: cMeta.color }}>
                      {Math.round(cm.progress)}%
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Tarefas e ações */}
        <section className="space-y-3 rounded-2xl border border-border bg-card-2/60 p-5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-medium tracking-wider text-muted uppercase">
              Tarefas e ações ({completedTasks}/{tasks.length})
            </h4>
          </div>

          <form onSubmit={handleAddTask} className="space-y-2">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                maxLength={GOAL_BOUNDS.MAX_TASK_TITLE}
                placeholder="Nova tarefa ou ação..."
                className={input}
              />
              <input
                type="date"
                value={taskDue}
                onChange={(e) => setTaskDue(e.target.value)}
                aria-label="Data de vencimento"
                className={`${input} sm:w-44`}
              />
              <button
                type="submit"
                disabled={savingTask || !taskTitle.trim()}
                className="rounded-full bg-accent px-4 py-2 text-sm font-semibold whitespace-nowrap text-accent-ink transition hover:brightness-105 disabled:opacity-50"
              >
                Adicionar
              </button>
            </div>
            <input
              value={taskDesc}
              onChange={(e) => setTaskDesc(e.target.value)}
              maxLength={GOAL_BOUNDS.MAX_TASK_DESCRIPTION}
              placeholder="Descrição opcional da tarefa..."
              className={input}
            />
          </form>

          {loadingSub ? (
            <p className="text-xs text-muted">Carregando tarefas…</p>
          ) : tasks.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma tarefa adicionada.</p>
          ) : (
            <ul className="space-y-2">
              {tasks.map((t) => (
                <li key={t.id} className="flex items-start gap-3 rounded-xl border border-border bg-[#102030] p-3">
                  <input
                    type="checkbox"
                    checked={t.completed}
                    onChange={() => handleToggleTask(t)}
                    className="mt-0.5 h-4 w-4 cursor-pointer accent-[#54cf98]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className={`text-sm font-medium ${t.completed ? "text-faint line-through" : "text-foreground"}`}>
                      {t.title}
                    </div>
                    {t.description && <p className="mt-0.5 text-xs text-muted">{t.description}</p>}
                    {t.dueDate && (
                      <div className="mt-1 text-[11px] text-faint">Prazo: {brDate(t.dueDate)}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteTask(t.id)}
                    className="text-xs text-faint transition hover:text-[#e5968e]"
                    title="Excluir tarefa"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Anotações */}
        <section className="space-y-3 rounded-2xl border border-border bg-card-2/60 p-5">
          <h4 className="text-xs font-medium tracking-wider text-muted uppercase">Anotações</h4>
          <textarea
            rows={4}
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            maxLength={GOAL_BOUNDS.MAX_NOTES}
            placeholder="Registre aprendizados, bloqueios ou próximos passos..."
            className={input}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#69d6a0]">{notesMsg ?? ""}</span>
            <button
              type="button"
              disabled={savingNotes}
              onClick={handleSaveNotes}
              className="rounded-full border border-border bg-[#33465d] px-4 py-2 text-xs font-medium text-foreground transition hover:bg-[#425a75] disabled:opacity-50"
            >
              {savingNotes ? "Salvando…" : "Salvar anotações"}
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
