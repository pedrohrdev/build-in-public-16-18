"use client";

import { motion } from "motion/react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { MONTH_SHORT, brDate } from "@/lib/format";
import {
  createCloudGoal,
  deleteCloudGoal,
  loadGoals,
  recordCloudGoalProgressAtomic,
  updateCloudGoal,
} from "@/lib/firestore-store";
import { computeGoalProgressUpdate } from "@/lib/integrity";
import {
  PERIOD_LABEL,
  PERIOD_OPTIONS,
  STATUS_META,
  categoryColor,
  collectCategories,
  countAllDescendants,
  formatGoalValue,
  getDirectChildren,
  makeSafeId,
  resolveGoalMetrics,
  suggestedChildPeriod,
  type DisplayGoalStatus,
  type Goal,
  type GoalPeriod,
  type GoalUpdate,
  type ResolvedGoal,
} from "@/lib/goals";
import { BarChart } from "./charts";
import { useCloud } from "./firebase-provider";
import { GoalDetailModal } from "./goals-detail";
import { GoalFormDrawer } from "./goals-form";
import { Card, CountUp, EASE, Legend, Ring, Section } from "./ui";

type PeriodFilter = "all" | GoalPeriod;
type ViewMode = "cards" | "tree";

export function GoalsTab({ today }: { today: string }) {
  const { user, days, summaries, preferences } = useCloud();
  const uid = user?.uid ?? "";

  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [selectedYear, setSelectedYear] = useState(() => Math.max(2027, Number(today.slice(0, 4))));
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<DisplayGoalStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("cards");

  // Overlays state
  const [formOpen, setFormOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [defaultParentId, setDefaultParentId] = useState<string | null>(null);
  const [defaultPeriod, setDefaultPeriod] = useState<GoalPeriod>("annual");
  const [detailGoalId, setDetailGoalId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [quickEditId, setQuickEditId] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    loadGoals(uid)
      .then((list) => {
        if (!active) return;
        setGoals(list);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar metas do Firestore.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [uid]);

  const years = useMemo(() => {
    const currentYear = Number(today.slice(0, 4));
    const set = new Set<number>([2027, currentYear, ...goals.map((g) => g.year)]);
    return [...set].sort((a, b) => b - a);
  }, [goals, today]);

  const categories = useMemo(() => collectCategories(goals), [goals]);
  const goalsById = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);

  const yearGoals = useMemo(() => goals.filter((g) => g.year === selectedYear), [goals, selectedYear]);

  const resolvedMap = useMemo(() => {
    const map = new Map<string, ResolvedGoal>();
    for (const g of goals) {
      map.set(g.id, resolveGoalMetrics(g, days, summaries, preferences.habits, today));
    }
    return map;
  }, [goals, days, summaries, preferences.habits, today]);

  const stats = useMemo(() => {
    const total = yearGoals.length;
    let inProgress = 0;
    let completed = 0;
    let overdue = 0;
    let notStarted = 0;
    let paused = 0;
    let progressSum = 0;

    for (const g of yearGoals) {
      const m = resolvedMap.get(g.id)!;
      progressSum += m.progress;
      if (m.displayStatus === "completed") completed++;
      else if (m.displayStatus === "overdue") overdue++;
      else if (m.displayStatus === "in_progress") inProgress++;
      else if (m.displayStatus === "paused") paused++;
      else notStarted++;
    }

    const avgPct = total > 0 ? Math.round(progressSum / total) : 0;
    return { total, inProgress, completed, overdue, notStarted, paused, avgPct };
  }, [yearGoals, resolvedMap]);

  const filteredGoals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return yearGoals.filter((g) => {
      if (periodFilter !== "all" && g.period !== periodFilter) return false;
      if (categoryFilter !== "all" && g.category !== categoryFilter) return false;
      const m = resolvedMap.get(g.id)!;
      if (statusFilter !== "all" && m.displayStatus !== statusFilter) return false;
      if (q && !g.title.toLowerCase().includes(q) && !g.description.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [yearGoals, periodFilter, categoryFilter, statusFilter, search, resolvedMap]);

  const periodChartData = useMemo(() => {
    return PERIOD_OPTIONS.map((p) => {
      const list = yearGoals.filter((g) => g.period === p.id);
      const done = list.filter((g) => resolvedMap.get(g.id)?.displayStatus === "completed").length;
      const open = list.length - done;
      return { label: p.label.slice(0, 6), done, open };
    });
  }, [yearGoals, resolvedMap]);

  const categoryChartData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of yearGoals) counts.set(g.category, (counts.get(g.category) ?? 0) + 1);
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7)
      .map(([name, count]) => ({ label: name.length > 10 ? `${name.slice(0, 9)}…` : name, full: name, count }));
  }, [yearGoals]);

  const monthlyChartData = useMemo(() => {
    return MONTH_SHORT.map((label, idx) => {
      const mKey = `${selectedYear}-${String(idx + 1).padStart(2, "0")}`;
      const ending = yearGoals.filter((g) => g.endDate.startsWith(mKey));
      const completed = ending.filter((g) => resolvedMap.get(g.id)?.displayStatus === "completed").length;
      const active = ending.length - completed;
      return { label, completed, active };
    });
  }, [yearGoals, selectedYear, resolvedMap]);

  async function handleSaveGoal(goal: Goal, isEdit: boolean) {
    if (!uid) return;
    setError(null);
    if (isEdit) {
      await updateCloudGoal(uid, goal);
      setGoals((prev) =>
        prev.map((g) => (g.id === goal.id ? goal : g)).sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title)),
      );
      showToast("Meta atualizada com sucesso.");
    } else {
      await createCloudGoal(uid, goal);
      setGoals((prev) => [...prev, goal].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title)));
      showToast("Meta criada com sucesso.");
    }
  }

  async function handleUpdateGoal(next: Goal) {
    if (!uid) return;
    setError(null);
    await updateCloudGoal(uid, next);
    setGoals((prev) => prev.map((g) => (g.id === next.id ? next : g)));
  }

  function handleGoalUpdatedLocally(next: Goal) {
    setGoals((prev) => prev.map((g) => (g.id === next.id ? next : g)));
  }

  async function handleDeleteGoal(goal: Goal) {
    if (!uid) return;
    setError(null);
    try {
      const summary = await deleteCloudGoal(uid, goal.id);
      setGoals((prev) =>
        prev
          .filter((g) => g.id !== goal.id)
          .map((g) => (g.parentGoalId === goal.id ? { ...g, parentGoalId: null } : g)),
      );
      setConfirmDeleteId(null);
      const extras: string[] = [];
      if (summary.deletedTasks > 0) extras.push(`${summary.deletedTasks} tarefa(s)`);
      if (summary.deletedUpdates > 0) extras.push(`${summary.deletedUpdates} registro(s)`);
      if (summary.unlinkedChildren > 0) extras.push(`${summary.unlinkedChildren} submeta(s) desvinculada(s)`);
      showToast(extras.length ? `Meta excluída (${extras.join(", ")}).` : "Meta excluída.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro ao excluir meta.";
      setError(message);
      // Sync local state with persisted state in case a multi-batch delete partially committed.
      try {
        setGoals(await loadGoals(uid));
      } catch {
        // Keep the primary deletion error visible.
      }
      throw err;
    }
  }

  async function handleQuickProgress(goal: Goal, value: number) {
    if (!uid) return;
    setError(null);
    const isQuant = goal.trackingType === "quantitative";
    try {
      const { nextProgress, nextValue, nextStatus } = computeGoalProgressUpdate(goal, value, isQuant);
      const updated: Goal = {
        ...goal,
        progress: nextProgress,
        currentValue: isQuant ? nextValue : goal.currentValue,
        status: nextStatus,
      };
      const snapshot: GoalUpdate = {
        id: makeSafeId("upd"),
        goalId: goal.id,
        date: today,
        progress: nextProgress,
        value: isQuant ? nextValue : null,
        note: "Atualização rápida",
      };
      await recordCloudGoalProgressAtomic(uid, updated, snapshot);
      setGoals((prev) => prev.map((g) => (g.id === goal.id ? updated : g)));
      setQuickEditId(null);
      showToast("Progresso atualizado.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro ao atualizar progresso.";
      setError(message);
      throw err;
    }
  }

  function openNewRoot() {
    setEditingGoal(null);
    setDefaultParentId(null);
    setDefaultPeriod("annual");
    setFormOpen(true);
  }

  function openEdit(goal: Goal) {
    setDetailGoalId(null);
    setEditingGoal(goal);
    setDefaultParentId(goal.parentGoalId);
    setDefaultPeriod(goal.period);
    setFormOpen(true);
  }

  function openCreateChild(parentId: string, period: GoalPeriod) {
    setDetailGoalId(null);
    setEditingGoal(null);
    setDefaultParentId(parentId);
    setDefaultPeriod(period);
    setFormOpen(true);
  }

  const detailGoal = detailGoalId ? goalsById.get(detailGoalId) ?? null : null;

  const treeRoots = useMemo(() => {
    const visibleIds = new Set(filteredGoals.map((g) => g.id));
    return filteredGoals.filter((g) => !g.parentGoalId || !visibleIds.has(g.parentGoalId));
  }, [filteredGoals]);

  return (
    <div className="space-y-6 pt-2">
      {/* 3.1 Cabeçalho */}
      <header className="evoluo-header flex-wrap gap-4">
        <div className="min-w-0">
          <h1>Metas</h1>
          <p>Planeje seus objetivos, acompanhe seu progresso e transforme seus planos em conquistas.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedYear}
            aria-label="Selecionar ano das metas"
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="rounded-full border border-border bg-[#102030] px-4 py-2.5 text-sm font-medium text-foreground outline-none transition focus:border-accent"
          >
            {years.map((y) => (
              <option key={y} value={y} className="bg-[#182638] text-[#eef2f7]">
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={openNewRoot}
            className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition hover:brightness-105"
          >
            + Nova meta
          </button>
        </div>
      </header>

      {toast && (
        <div className="rounded-2xl border border-[#54cf98]/30 bg-[#54cf98]/10 px-4 py-2.5 text-sm text-[#69d6a0]">{toast}</div>
      )}

      {error && (
        <div className="rounded-2xl border border-[#e5968e]/35 bg-[#e5968e]/10 px-4 py-3 text-sm text-[#e5968e]">{error}</div>
      )}

      {/* 3.2 Dashboard de metas */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[
          { label: "Total de metas", value: stats.total, suffix: "", color: "var(--accent)" },
          { label: "Em andamento", value: stats.inProgress, suffix: "", color: "#7bb5f5" },
          { label: "Concluídas", value: stats.completed, suffix: "", color: "#69d6a0" },
          { label: "Atrasadas", value: stats.overdue, suffix: "", color: "#e5968e" },
          { label: "Percentual geral", value: stats.avgPct, suffix: "%", color: "var(--accent)" },
        ].map((item, i) => (
          <Card key={item.label} delay={i * 0.04} className={i === 4 ? "col-span-2 sm:col-span-1" : ""}>
            <div className="text-3xl font-bold tracking-[-0.03em] tabular-nums" style={{ color: item.color }}>
              <CountUp value={item.value} format={(n) => `${Math.round(n)}${item.suffix}`} duration={0.9} />
            </div>
            <div className="mt-1 text-xs text-muted">{item.label}</div>
          </Card>
        ))}
      </div>

      {/* 3.3 Navegação por períodos + Filtros */}
      <div className="evoluo-panel-card space-y-4 p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-border bg-[#102030] p-1">
            {[{ id: "all" as const, plural: "Todas" }, ...PERIOD_OPTIONS].map((opt) => {
              const active = periodFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriodFilter(opt.id)}
                  className="relative rounded-xl px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors md:text-sm"
                  style={{ color: active ? "#0d1b2a" : "var(--muted)" }}
                >
                  {active && (
                    <motion.span
                      layoutId="goals-period-pill"
                      className="absolute inset-0 rounded-xl bg-accent"
                      transition={{ type: "spring", stiffness: 400, damping: 32 }}
                    />
                  )}
                  <span className="relative">{opt.plural}</span>
                </button>
              );
            })}
          </div>

          <div className="flex gap-1 rounded-xl border border-border bg-[#102030] p-1">
            {(
              [
                { id: "cards", label: "Cards" },
                { id: "tree", label: "Hierarquia" },
              ] as const
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewMode(v.id)}
                className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                  viewMode === v.id ? "bg-[#33465d] text-foreground" : "text-muted hover:text-foreground"
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar meta pelo nome..."
            className="w-full rounded-xl border border-border bg-[#102030] px-3.5 py-2 text-sm text-foreground placeholder:text-faint outline-none transition focus:border-accent"
          />
          <select
            value={categoryFilter}
            aria-label="Filtrar por categoria"
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full rounded-xl border border-border bg-[#102030] px-3.5 py-2 text-sm text-foreground outline-none transition focus:border-accent"
          >
            <option value="all" className="bg-[#182638] text-[#eef2f7]">
              Todas as categorias
            </option>
            {categories.map((c) => (
              <option key={c} value={c} className="bg-[#182638] text-[#eef2f7]">
                {c}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            aria-label="Filtrar por status"
            onChange={(e) => setStatusFilter(e.target.value as DisplayGoalStatus | "all")}
            className="w-full rounded-xl border border-border bg-[#102030] px-3.5 py-2 text-sm text-foreground outline-none transition focus:border-accent"
          >
            <option value="all" className="bg-[#182638] text-[#eef2f7]">
              Todos os status
            </option>
            {Object.entries(STATUS_META).map(([k, m]) => (
              <option key={k} value={k} className="bg-[#182638] text-[#eef2f7]">
                {m.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 3.4 Lista de metas (Cards ou Hierarquia) */}
      {loading ? (
        <div className="evoluo-panel-card flex items-center justify-center gap-3 py-16 text-sm text-muted">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-border border-t-accent" />
          Carregando metas…
        </div>
      ) : filteredGoals.length === 0 ? (
        <div className="evoluo-panel-card flex flex-col items-center justify-center px-6 py-16 text-center">
          <h3 className="text-lg font-semibold text-foreground">
            {yearGoals.length === 0 ? `Nenhuma meta cadastrada para ${selectedYear}` : "Nenhuma meta corresponde aos filtros"}
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-muted">
            {yearGoals.length === 0
              ? "Comece criando um grande objetivo anual ou uma meta independente e divida em etapas menores."
              : "Tente ajustar o período, categoria, status ou termo de busca."}
          </p>
          {yearGoals.length === 0 && (
            <button
              type="button"
              onClick={openNewRoot}
              className="mt-6 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition hover:brightness-105"
            >
              Criar primeira meta
            </button>
          )}
        </div>
      ) : viewMode === "tree" ? (
        <div className="evoluo-panel-card space-y-2 p-4 md:p-6">
          {treeRoots.map((root) => (
            <GoalTreeNode
              key={root.id}
              goal={root}
              allGoals={filteredGoals}
              resolvedMap={resolvedMap}
              depth={0}
              onOpen={(id) => setDetailGoalId(id)}
              onAddChild={openCreateChild}
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredGoals.map((goal) => {
            const m = resolvedMap.get(goal.id)!;
            const sMeta = STATUS_META[m.displayStatus];
            const catColor = categoryColor(goal.category, categories);
            const parent = goal.parentGoalId ? goalsById.get(goal.parentGoalId) : null;
            const subCount = countAllDescendants(goal.id, goals);
            const confirming = confirmDeleteId === goal.id;
            const quickOpen = quickEditId === goal.id;

            return (
              <article
                key={goal.id}
                className="evoluo-panel-card flex flex-col justify-between gap-4 p-5 transition hover:border-accent/40"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
                      <span className="rounded-full border border-border bg-[#102030] px-2.5 py-0.5 text-muted">
                        {PERIOD_LABEL[goal.period]}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[#102030] px-2.5 py-0.5 text-muted">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: catColor }} />
                        {goal.category}
                      </span>
                    </div>
                    <span
                      className="rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                      style={{ color: sMeta.color, background: sMeta.bg, borderColor: sMeta.border }}
                    >
                      {sMeta.label}
                    </span>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => setDetailGoalId(goal.id)}
                      className="text-left text-lg font-semibold tracking-tight text-[#eef2f7] transition hover:text-accent"
                    >
                      {goal.title}
                    </button>
                    {goal.description && (
                      <p className="mt-1 line-clamp-2 text-sm text-muted">{goal.description}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-faint">
                    <span>
                      {brDate(goal.startDate)} → {brDate(goal.endDate)}
                    </span>
                    {subCount > 0 && <span>{subCount} {subCount === 1 ? "meta vinculada" : "metas vinculadas"}</span>}
                  </div>

                  {parent && (
                    <button
                      type="button"
                      onClick={() => setDetailGoalId(parent.id)}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-[#102030] px-2.5 py-1 text-xs text-muted transition hover:text-foreground"
                    >
                      <span className="text-faint">↑</span>
                      <span className="truncate">{parent.title}</span>
                    </button>
                  )}

                  {m.linkedHabit && (
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#54cf98]/25 bg-[#54cf98]/10 px-2.5 py-1 text-[11px] text-[#69d6a0]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#54cf98]" />
                      Hábito: {m.linkedHabit.label}
                    </div>
                  )}
                </div>

                <div className="space-y-3 border-t border-border pt-3.5">
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="text-muted tabular-nums">
                        {m.targetValue != null
                          ? `${formatGoalValue(m.currentValue, m.unitLabel)} / ${formatGoalValue(m.targetValue, m.unitLabel)}`
                          : "Progresso"}
                      </span>
                      <span className="text-sm font-semibold tabular-nums" style={{ color: sMeta.color }}>
                        {Math.round(m.progress)}%
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[var(--empty)]">
                      <motion.div
                        className="h-full rounded-full"
                        style={{ background: sMeta.color }}
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, m.progress)}%` }}
                        transition={{ duration: 0.45, ease: EASE }}
                      />
                    </div>
                  </div>

                  {quickOpen && !m.linkedHabit && (
                    <QuickProgressBar
                      goal={goal}
                      resolved={m}
                      onCancel={() => setQuickEditId(null)}
                      onSubmit={(val) => handleQuickProgress(goal, val)}
                    />
                  )}

                  {confirming ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e5968e]/30 bg-[#e5968e]/10 px-3 py-2">
                      <span className="text-xs text-[#e5968e]">Confirmar exclusão?</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-full border border-border bg-[#33465d] px-3 py-1 text-[11px] font-medium text-foreground"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteGoal(goal).catch(() => {})}
                          className="rounded-full bg-[#e5968e] px-3 py-1 text-[11px] font-semibold text-[#0d1b2a]"
                        >
                          Excluir
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailGoalId(goal.id)}
                          className="rounded-full border border-border bg-[#33465d] px-3.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-[#425a75]"
                        >
                          Detalhes
                        </button>
                        {!m.linkedHabit && (
                          <button
                            type="button"
                            onClick={() => setQuickEditId(quickOpen ? null : goal.id)}
                            className="rounded-full border border-border bg-[#102030] px-3 py-1.5 text-xs font-medium text-muted transition hover:text-foreground"
                          >
                            Atualizar %
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(goal)}
                          className="rounded-full px-2.5 py-1 text-xs text-muted transition hover:bg-card-2 hover:text-foreground"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(goal.id)}
                          className="rounded-full px-2.5 py-1 text-xs text-[#e5968e]/85 transition hover:bg-[#e5968e]/10 hover:text-[#e5968e]"
                        >
                          Excluir
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 7. Visualização de progresso (Análise) */}
      {yearGoals.length > 0 && (
        <Section
          id="metas-analise"
          eyebrow="Análise"
          title={`Progresso de ${selectedYear}`}
          subtitle="Acompanhe como suas metas se distribuem por período, categoria e mês."
        >
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="flex flex-col items-center justify-center gap-6 sm:flex-row">
              <Ring value={stats.avgPct / 100} size={136} stroke={12} color="var(--accent)">
                <span className="text-3xl font-bold tabular-nums">{stats.avgPct}%</span>
                <span className="text-[11px] text-muted">conclusão média</span>
              </Ring>
              <dl className="grid w-full max-w-xs grid-cols-2 gap-3 text-sm">
                {(
                  [
                    { label: "Concluídas", value: stats.completed, color: STATUS_META.completed.color },
                    { label: "Em andamento", value: stats.inProgress, color: STATUS_META.in_progress.color },
                    { label: "Atrasadas", value: stats.overdue, color: STATUS_META.overdue.color },
                    { label: "Pausadas", value: stats.paused, color: STATUS_META.paused.color },
                    { label: "Não iniciadas", value: stats.notStarted, color: STATUS_META.not_started.color },
                  ] as const
                ).map((s) => (
                  <div key={s.label} className="rounded-xl border border-border bg-[#102030] px-3 py-2">
                    <dt className="flex items-center gap-1.5 text-[11px] text-muted">
                      <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                      {s.label}
                    </dt>
                    <dd className="mt-0.5 text-lg font-semibold tabular-nums">{s.value}</dd>
                  </div>
                ))}
              </dl>
            </Card>

            <Card>
              <div className="mb-3 font-medium">Metas por período</div>
              <Legend
                items={[
                  { label: "Concluídas", color: "#54cf98" },
                  { label: "Em aberto", color: "#6aa9ef" },
                ]}
              />
              <div className="mt-4">
                <BarChart
                  labels={periodChartData.map((p) => p.label)}
                  series={[
                    { key: "done", label: "Concluídas", color: "#54cf98", values: periodChartData.map((p) => p.done) },
                    { key: "open", label: "Em aberto", color: "#6aa9ef", values: periodChartData.map((p) => p.open) },
                  ]}
                  format={(v) => `${Math.round(v)}`}
                  tickFormat={(v) => `${Math.round(v)}`}
                  height={190}
                />
              </div>
            </Card>

            <Card>
              <div className="mb-3 font-medium">Distribuição por categoria</div>
              <BarChart
                labels={categoryChartData.map((c) => c.label)}
                series={[
                  {
                    key: "cat",
                    label: "Metas",
                    color: "#91b9e6",
                    values: categoryChartData.map((c) => c.count),
                  },
                ]}
                format={(v) => `${Math.round(v)}`}
                tickFormat={(v) => `${Math.round(v)}`}
                height={190}
              />
            </Card>

            <Card>
              <div className="mb-3 font-medium">Evolução mensal de prazos ({selectedYear})</div>
              <Legend
                items={[
                  { label: "Concluídas", color: "#54cf98" },
                  { label: "Em aberto", color: "#eb8a5d" },
                ]}
              />
              <div className="mt-4">
                <BarChart
                  labels={monthlyChartData.map((m) => m.label)}
                  series={[
                    { key: "m-done", label: "Concluídas", color: "#54cf98", values: monthlyChartData.map((m) => m.completed) },
                    { key: "m-open", label: "Em aberto", color: "#eb8a5d", values: monthlyChartData.map((m) => m.active) },
                  ]}
                  format={(v) => `${Math.round(v)}`}
                  tickFormat={(v) => `${Math.round(v)}`}
                  height={190}
                />
              </div>
            </Card>
          </div>
        </Section>
      )}

      {/* Modais */}
      <GoalFormDrawer
        open={formOpen}
        editingGoal={editingGoal}
        defaultParentId={defaultParentId}
        defaultPeriod={defaultPeriod}
        selectedYear={selectedYear}
        today={today}
        allGoals={goals}
        habits={preferences.habits}
        days={days}
        summaries={summaries}
        onClose={() => setFormOpen(false)}
        onSave={handleSaveGoal}
      />

      <GoalDetailModal
        goal={detailGoal}
        allGoals={goals}
        uid={uid}
        today={today}
        habits={preferences.habits}
        days={days}
        summaries={summaries}
        onClose={() => setDetailGoalId(null)}
        onSelectGoal={(id) => setDetailGoalId(id)}
        onEdit={openEdit}
        onDelete={handleDeleteGoal}
        onCreateChild={openCreateChild}
        onUpdateGoal={handleUpdateGoal}
        onGoalUpdated={handleGoalUpdatedLocally}
      />
    </div>
  );
}

function QuickProgressBar({
  goal,
  resolved,
  onSubmit,
  onCancel,
}: {
  goal: Goal;
  resolved: ResolvedGoal;
  onSubmit: (value: number) => Promise<void>;
  onCancel: () => void;
}) {
  const isQuant = goal.trackingType === "quantitative";
  const [val, setVal] = useState(String(isQuant ? (resolved.currentValue ?? 0) : Math.round(resolved.progress)));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function handle(e: FormEvent) {
    e.preventDefault();
    const num = Number(val.replace(",", "."));
    if (!Number.isFinite(num) || num < 0) {
      setFormError("Informe um valor numérico válido.");
      return;
    }
    if (!isQuant && num > 100) {
      setFormError("Informe um percentual entre 0 e 100.");
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      await onSubmit(num);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Erro ao salvar progresso.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handle} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-[#102030] p-2.5">
      <input
        type="number"
        min={0}
        max={isQuant ? undefined : 100}
        step={isQuant ? "any" : "1"}
        value={val}
        onChange={(e) => setVal(e.target.value)}
        aria-label={isQuant ? "Novo valor atual" : "Novo percentual"}
        className="w-28 rounded-lg border border-border bg-[#182638] px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-accent"
      />
      <span className="text-xs text-muted">{isQuant ? resolved.unitLabel || "un." : "%"}</span>
      <div className="ml-auto flex gap-1.5">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-full px-2.5 py-1 text-[11px] text-muted hover:text-foreground"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={saving}
          className="rounded-full bg-accent px-3 py-1 text-[11px] font-semibold text-accent-ink disabled:opacity-50"
        >
          {saving ? "…" : "Salvar"}
        </button>
      </div>
      {formError && <p className="w-full text-[11px] text-[#e5968e]">{formError}</p>}
    </form>
  );
}

function GoalTreeNode({
  goal,
  allGoals,
  resolvedMap,
  depth,
  onOpen,
  onAddChild,
}: {
  goal: Goal;
  allGoals: Goal[];
  resolvedMap: Map<string, ResolvedGoal>;
  depth: number;
  onOpen: (id: string) => void;
  onAddChild: (parentId: string, period: GoalPeriod) => void;
}) {
  const m = resolvedMap.get(goal.id)!;
  const sMeta = STATUS_META[m.displayStatus];
  const children = getDirectChildren(goal.id, allGoals);

  return (
    <div className={depth > 0 ? "ml-5 border-l border-border pl-4 md:ml-7" : ""}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-[#102030] p-3 transition hover:border-accent/40">
        <button type="button" onClick={() => onOpen(goal.id)} className="min-w-0 flex-1 text-left">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold text-foreground">{goal.title}</span>
            <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted">
              {PERIOD_LABEL[goal.period]}
            </span>
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-medium"
              style={{ color: sMeta.color, background: sMeta.bg }}
            >
              {sMeta.label}
            </span>
          </div>
          <div className="mt-2 h-1.5 max-w-md overflow-hidden rounded-full bg-[var(--empty)]">
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, m.progress)}%`, background: sMeta.color }} />
          </div>
        </button>
        <div className="flex items-center gap-2.5">
          <span className="text-sm font-semibold tabular-nums" style={{ color: sMeta.color }}>
            {Math.round(m.progress)}%
          </span>
          <button
            type="button"
            onClick={() => onAddChild(goal.id, suggestedChildPeriod(goal.period))}
            className="rounded-full border border-border bg-[#182638] px-2.5 py-1 text-[11px] text-muted transition hover:border-accent hover:text-foreground"
            title="Adicionar submeta"
          >
            + Submeta
          </button>
        </div>
      </div>

      {children.map((child) => (
        <GoalTreeNode
          key={child.id}
          goal={child}
          allGoals={allGoals}
          resolvedMap={resolvedMap}
          depth={depth + 1}
          onOpen={onOpen}
          onAddChild={onAddChild}
        />
      ))}
    </div>
  );
}
