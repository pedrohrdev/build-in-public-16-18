"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { Dashboard } from "@/lib/dashboard";
import { HABIT_UNIT_META, habitAmount } from "@/lib/preferences";
import { addDays, formatDuration, formatHours, longDate } from "@/lib/format";
import { AreaChart, BarChart } from "./charts";
import { useHabits, usePreferences } from "./preferences-context";
import { useOverlays } from "./overlays";
import { EASE } from "./ui";

const dayLabel = (iso: string) => ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][new Date(`${iso}T00:00:00Z`).getUTCDay()];

function Glyph({ name }: { name: string }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (name === "programming") return <svg viewBox="0 0 24 24" {...p}><path d="m8 5-7 7 7 7M16 5l7 7-7 7" /></svg>;
  if (name === "english") return <span className="home-flag" aria-hidden="true">EN</span>;
  if (name === "reading") return <svg viewBox="0 0 24 24" {...p}><path d="M12 7c-2-2-5-2-9-1v13c4-1 7-1 9 1 2-2 5-2 9-1V6c-4-1-7-1-9 1ZM12 7v13" /></svg>;
  return <svg viewBox="0 0 24 24" {...p}><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>;
}

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
}

const formatHabitCount = (v: number) => {
  const n = Math.round(v);
  return `${n} ${n === 1 ? "hábito" : "hábitos"}`;
};

const formatCountTick = (v: number) => `${Math.round(v)}`;

const ROTATE_MS = 8000;

export function HomeDashboard({ data }: { data: Dashboard }) {
  const prefs = usePreferences();
  const habits = useHabits();
  const habitEntries = useMemo(() => Object.entries(habits), [habits]);
  const hasTimeHabits = useMemo(() => habitEntries.some(([, cfg]) => cfg.unit === "min"), [habitEntries]);
  const { openDay, openNew } = useOverlays();
  const [period, setPeriod] = useState<7 | 30 | 90>(7);
  const [activeHabitIdx, setActiveHabitIdx] = useState(0);
  const [chartHovered, setChartHovered] = useState(false);

  const byDate = useMemo(() => new Map(data.days.map((d) => [d.date, d])), [data.days]);
  const today = data.today;
  const now = byDate.get(today);
  const weekStart = addDays(today, -(new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7);
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const lastWeek = week.map((d) => addDays(d, -7));

  const dayHabitCount = (iso: string) => {
    const entry = byDate.get(iso);
    if (!entry) return 0;
    return habitEntries.reduce((sum, [key, cfg]) => {
      if (cfg.unit === "time") return sum + (typeof entry.custom?.[key] === "number" ? 1 : 0);
      return sum + (habitAmount(entry, key) > 0 ? 1 : 0);
    }, 0);
  };

  const minutesFor = (dates: string[]) => dates.reduce((sum, date) => sum + (byDate.get(date)?.minutes ?? 0), 0);
  const checkinsFor = (dates: string[]) => dates.reduce((sum, date) => sum + dayHabitCount(date), 0);

  const weeklyValue = hasTimeHabits ? minutesFor(week) : checkinsFor(week);
  const previousValue = hasTimeHabits ? minutesFor(lastWeek) : checkinsFor(lastWeek);
  const change = previousValue ? Math.round(((weeklyValue - previousValue) / previousValue) * 100) : null;
  const loggedDays = week.filter((d) => (byDate.get(d)?.minutes ?? 0) > 0 || dayHabitCount(d) > 0).length;

  const evolution = Array.from({ length: period }, (_, i) => addDays(today, i - period + 1));
  const evolutionDays = evolution.map((d) => byDate.get(d)).filter((d): d is NonNullable<typeof d> => !!d);
  const eligible = evolution.filter((d) => d <= today && d >= data.firstDate).length;
  const consistency = eligible ? evolutionDays.filter((d) => d.studied).length / eligible : 0;

  useEffect(() => {
    if (habitEntries.length <= 1 || chartHovered) return;
    const timer = window.setInterval(() => {
      setActiveHabitIdx((cur) => (cur + 1) % habitEntries.length);
    }, ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [habitEntries.length, chartHovered]);

  const safeHabitIdx = habitEntries.length ? activeHabitIdx % habitEntries.length : 0;
  const activeHabitEntry = habitEntries[safeHabitIdx] ?? null;

  const name = prefs.name || "aí";

  const generalValues = hasTimeHabits
    ? evolution.map((d) => byDate.get(d)?.minutes ?? 0)
    : evolution.map((d) => dayHabitCount(d));

  const metric4Value = hasTimeHabits
    ? formatHours(data.overall.totalMinutes)
    : habitEntries.length === 1
      ? (() => {
          const [key, cfg] = habitEntries[0];
          const stat = data.habits[key];
          if (!stat) return "0";
          const isAvg = HABIT_UNIT_META[cfg.unit].aggregateMode === "avg";
          return isAvg ? cfg.format(stat.avgPerStudiedDay) : cfg.format(stat.total);
        })()
      : `${data.overall.studiedDays} dias`;

  const metric4Label = hasTimeHabits
    ? "Total acumulado"
    : habitEntries.length === 1
      ? HABIT_UNIT_META[habitEntries[0][1].unit].aggregateMode === "avg"
        ? "Média geral"
        : "Total acumulado"
      : "Dias com registro";

  return (
    <>
      <header className="evoluo-header">
        <div><h1>{greeting()}, {name}.</h1><p>{longDate(today)} <span>·</span> Continue evoluindo.</p></div>
        <div className="evoluo-account"><span className="evoluo-streak"><b>✓</b> Sequência: {data.overall.currentStreak} dias</span></div>
      </header>

      <div className="evoluo-top-grid">
        <section className="evoluo-card daily-card">
          <div className="evoluo-card-head"><span className="evoluo-feature-icon"><NavGlyph name="target"/></span><div className="evoluo-card-title"><h2>Foco de hoje</h2><p>Suas atividades de hoje em um só lugar.</p></div><button className="evoluo-action" onClick={() => now ? openDay(today) : openNew()}><NavGlyph name={now ? "edit" : "play"}/>{now ? "Ver registros" : "Registrar hoje"}</button></div>
          <div className="evoluo-activity-list">
            {habitEntries.map(([key, cfg]) => {
              const value = now ? habitAmount(now, key) : 0;
              const isBool = cfg.unit === "boolean";
              const isTime = cfg.unit === "time";
              const boolRecorded = isBool && now && (now.custom?.[key] === 0 || now.custom?.[key] === 1);
              const timeRecorded = isTime && now && typeof now.custom?.[key] === "number";
              const goal = isBool || isTime ? 1 : Math.max(1, data.habits[key]?.avgPerStudiedDay ?? 1);
              const done = isTime ? !!timeRecorded : value >= goal;
              const valueText = isBool
                ? boolRecorded
                  ? cfg.format(value)
                  : "Pendente"
                : isTime
                  ? timeRecorded
                    ? cfg.format(value)
                    : "Pendente"
                  : `${value ? cfg.format(value) : "0"}`;
              const progressPct = isTime ? (timeRecorded ? 100 : 0) : Math.min(100, (value / goal) * 100);
              const statusClass = done ? "done" : !isTime && value ? "progress" : "pending";
              const statusLabel = isTime
                ? timeRecorded
                  ? "Registrado"
                  : "Pendente"
                : done
                  ? "Concluído"
                  : value
                    ? "Em andamento"
                    : "Pendente";
              return <button key={key} className="evoluo-activity" onClick={() => now ? openDay(today, key) : openNew()}>
                <span className="evoluo-habit-icon"><Glyph name={key}/></span><span className="evoluo-habit-name">{cfg.label}</span><span className="evoluo-habit-value">{valueText}{!isBool && !isTime && <> <i>/ {cfg.format(goal)}</i></>}</span><span className="evoluo-progress"><span style={{ width: `${progressPct}%` }}/></span><span className={`evoluo-status ${statusClass}`}><i/>{statusLabel}</span>
              </button>;
            })}
            {!habitEntries.length && <p className="evoluo-empty">Ative um hábito em Personalizar para acompanhar seu dia.</p>}
          </div>
        </section>
        <section className="evoluo-card weekly-card">
          <div className="evoluo-card-head compact"><div className="evoluo-card-title"><h2>Seu progresso da semana</h2></div><span className={`evoluo-change ${change != null && change < 0 ? "negative" : ""}`}>{change == null ? "—" : `${change >= 0 ? "+" : ""}${change}%`}</span></div>
          <div className="evoluo-week-stats">
            <div>
              <strong>{hasTimeHabits ? formatDuration(weeklyValue) : `${weeklyValue}`}</strong>
              <span>{hasTimeHabits ? "Total de horas registradas" : "Registros de hábitos na semana"}</span>
            </div>
            <div><strong>{loggedDays} / 7</strong><span>Dias com registros</span></div>
          </div>
          <BarChart
            labels={week.map(dayLabel)}
            series={[
              {
                key: hasTimeHabits ? "tempo" : "habitos",
                label: hasTimeHabits ? "Tempo" : "Hábitos",
                color: "#8fb9e8",
                values: week.map((d) => (hasTimeHabits ? byDate.get(d)?.minutes ?? 0 : dayHabitCount(d))),
              },
            ]}
            format={hasTimeHabits ? formatDuration : formatHabitCount}
            tickFormat={hasTimeHabits ? formatDuration : formatCountTick}
            unit={hasTimeHabits ? 60 : 1}
            height={100}
            values="peak"
            gapPct={5}
          />
        </section>
      </div>

      <section className="evoluo-card evolution-card">
        <div className="evoluo-evolution-top">
          <div className="evoluo-card-head">
            <span className="evoluo-feature-icon"><NavGlyph name="chart"/></span>
            <div className="evoluo-card-title"><h2>Sua evolução</h2><p>Consistência e progresso, dia após dia.</p></div>
          </div>
          <div className="evoluo-period" role="group" aria-label="Período da evolução">
            {([7, 30, 90] as const).map((n) => (
              <button key={n} onClick={() => setPeriod(n)} className={period === n ? "selected" : ""} aria-pressed={period === n}>
                {n} dias
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4">
          <div className="evoluo-metrics">
            <div className="evoluo-consistency">
              <div className="evoluo-ring" style={{ "--ring-progress": `${Math.round(consistency * 100)}%` } as CSSProperties}>
                <strong>{Math.round(consistency * 100)}%</strong>
              </div>
              <b>Consistência</b>
              <span>últimos {period} dias</span>
            </div>
            <Metric value={`${data.overall.bestStreak} dias`} label="Maior sequência" icon="trophy"/>
            <Metric value={`${data.overall.currentStreak} dias`} label="Sequência atual" icon="flame"/>
            <Metric value={metric4Value} label={metric4Label} icon="bars"/>
          </div>
        </div>

        <div className={`mt-4 grid gap-3.5 ${activeHabitEntry ? "lg:grid-cols-2" : "grid-cols-1"}`}>
          <div className="evoluo-line-chart rounded-xl border border-border bg-[#0e1c2b]/70 p-3.5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-[#f0f3f7]">
                <span className="h-2 w-2 rounded-full bg-[#91bde9]" />
                <span>Geral</span>
              </div>
              <span className="text-xs text-muted">{hasTimeHabits ? "Tempo total" : "Hábitos registrados"}</span>
            </div>
            <AreaChart
              dates={evolution}
              series={[{ key: "geral", label: hasTimeHabits ? "Tempo" : "Hábitos", color: "#91bde9", values: generalValues }]}
              format={hasTimeHabits ? formatDuration : formatHabitCount}
              tickFormat={hasTimeHabits ? formatDuration : formatCountTick}
              height={138}
              unit={hasTimeHabits ? 60 : 1}
            />
          </div>

          {activeHabitEntry && (() => {
            const [habitKey, habitCfg] = activeHabitEntry;
            const habitValues = evolution.map((d) => {
              const entry = byDate.get(d);
              return entry ? habitAmount(entry, habitKey) : 0;
            });
            return (
              <div
                className="evoluo-line-chart rounded-xl border border-border bg-[#0e1c2b]/70 p-3.5"
                onMouseEnter={() => setChartHovered(true)}
                onMouseLeave={() => setChartHovered(false)}
              >
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2 text-sm font-medium text-[#f0f3f7]">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: habitCfg.color }} />
                    <span className="truncate">{habitCfg.label}</span>
                    <span className="shrink-0 text-xs font-normal text-muted">
                      {HABIT_UNIT_META[habitCfg.unit].shortLabel}
                    </span>
                  </div>
                  {habitEntries.length > 1 && (
                    <div className="flex items-center gap-1.5" role="tablist" aria-label="Alternar hábito no gráfico">
                      {habitEntries.map(([key, cfg], idx) => (
                        <button
                          key={key}
                          type="button"
                          role="tab"
                          aria-selected={idx === safeHabitIdx}
                          aria-label={`Ver gráfico de ${cfg.label}`}
                          title={cfg.label}
                          onClick={() => setActiveHabitIdx(idx)}
                          className={`h-2 rounded-full transition-all ${
                            idx === safeHabitIdx ? "w-5" : "w-2 opacity-40 hover:opacity-80"
                          }`}
                          style={{ background: cfg.color }}
                        />
                      ))}
                    </div>
                  )}
                </div>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={`${habitKey}-${period}`}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.25, ease: EASE }}
                  >
                    <AreaChart
                      dates={evolution}
                      series={[
                        {
                          key: habitKey,
                          label: habitCfg.label,
                          color: habitCfg.color,
                          values: habitValues,
                        },
                      ]}
                      format={habitCfg.format}
                      tickFormat={habitCfg.unit === "min" ? formatDuration : habitCfg.format}
                      height={138}
                      unit={habitCfg.unit === "min" ? 60 : 1}
                    />
                  </motion.div>
                </AnimatePresence>
              </div>
            );
          })()}
        </div>
      </section>

      <section className="evoluo-summary"><h2>Resumo geral</h2><div className="evoluo-summary-grid">{habitEntries.map(([key, cfg]) => {
        const stat = data.habits[key];
        const trend = stat.monthly.slice(-6).map((m) => m.value);
        const max = Math.max(1, ...trend);
        const recent = stat.monthly.slice(-1)[0]?.value ?? 0;
        const prior = stat.monthly.slice(-2, -1)[0]?.value ?? 0;
        const delta = prior ? Math.round(((recent - prior) / prior) * 100) : null;
        const isAvg = HABIT_UNIT_META[cfg.unit].aggregateMode === "avg";
        const displayValue = isAvg ? cfg.format(stat.avgPerStudiedDay) : cfg.unit === "min" ? formatHours(stat.total) : cfg.format(stat.total);
        return <article key={key} className="evoluo-summary-card"><span className="evoluo-habit-icon"><Glyph name={key}/></span><h3>{cfg.label}</h3><strong>{displayValue}</strong>{delta != null && <span className={`evoluo-summary-change ${delta < 0 ? "negative" : ""}`}>{delta >= 0 ? "↑" : "↓"} {Math.abs(delta)}%</span>}<div className="evoluo-spark" aria-label="Tendência mensal">{trend.map((v, i) => <i key={i} style={{ height: `${Math.max(8, v / max * 100)}%` }}/>)}</div></article>;
      })}</div></section>
    </>
  );
}

function Metric({ value, label, icon }: { value: string; label: string; icon: string }) { return <div className="evoluo-metric"><NavGlyph name={icon}/><strong>{value}</strong><span>{label}</span></div>; }
function NavGlyph({ name }: { name: string }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (name === "chart") return <svg viewBox="0 0 24 24" {...p}><path d="M3 20h18M5 16l5-5 4 3 6-8M16 6h4v4"/></svg>;
  if (name === "target") return <svg viewBox="0 0 24 24" {...p}><circle cx="11" cy="13" r="8"/><circle cx="11" cy="13" r="4"/><path d="m21 3-8 8m3-8h5v5"/></svg>;
  if (name === "play") return <svg viewBox="0 0 24 24" {...p}><path d="m8 5 12 7-12 7Z"/></svg>;
  if (name === "edit") return <svg viewBox="0 0 24 24" {...p}><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>;
  if (name === "trophy") return <svg viewBox="0 0 24 24" {...p}><path d="M8 21h8m-4-4v4M7 4h10v5a5 5 0 0 1-10 0Zm0 2H4v2a4 4 0 0 0 4 4m9-6h3v2a4 4 0 0 1-4 4"/></svg>;
  if (name === "flame") return <svg viewBox="0 0 24 24" {...p}><path d="M12 22a8 8 0 0 0 8-8c0-4-3-6-4-9-2 2-2 4-2 5-3-2-4-5-4-8-1 4-6 7-6 13a8 8 0 0 0 8 7Z"/><path d="M12 22a4 4 0 0 0 4-4c0-2-1-3-2-4-1 2-2 2-3 3-1-1-1-2-1-3-2 2-2 3-2 4a4 4 0 0 0 4 4Z"/></svg>;
  if (name === "bars") return <svg viewBox="0 0 24 24" {...p}><path d="M4 20v-7h4v7Zm6 0V5h4v15Zm6 0V9h4v11Z"/></svg>;
  return <svg viewBox="0 0 24 24" {...p}><circle cx="12" cy="12" r="9"/></svg>;
}
