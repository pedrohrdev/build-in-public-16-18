"use client";

// Seções do painel. Cada aba (Hoje, Mês, Ano, ...) monta as suas a partir daqui.

import { useHabits } from "./preferences-context";
import { formatHabit, HABIT_UNIT_META, HABIT_UNIT_OPTIONS, habitAmount } from "@/lib/preferences";
import { motion } from "motion/react";
import { useMemo, useRef, useState } from "react";
import type { Dashboard, HabitKey, HabitStats } from "@/lib/dashboard";
import { brDate, formatDuration, formatHours, longDate, monthName } from "@/lib/format";
import { AreaChart, BarChart, Heatmap } from "./charts";
import { useOverlays } from "./overlays";
import { Card, CountUp, EASE, Legend, Section } from "./ui";

const tickHours = (v: number) => `${Math.round(v / 60)}h`;

/* ------------------------------------------------------- todos os dias */

export function AllDays({ data, from, to }: { data: Dashboard; from?: string; to?: string }) {
  const HABITS = useHabits();
  const KEYS = Object.keys(HABITS);
  const { openDay } = useOverlays();
  const [filter, setFilter] = useState<"all" | HabitKey>("all");
  const opts: { k: "all" | HabitKey; label: string; color: string }[] = [
    { k: "all", label: "Geral", color: "var(--accent)" },
    ...(Object.keys(HABITS) as HabitKey[]).map((k) => ({ k, label: HABITS[k].label, color: HABITS[k].color })),
  ];
  const cur = opts.find((o) => o.k === filter)!;
  const cfg = filter === "all" ? null : HABITS[filter];

  return (
    <Section
      id="dias"
      eyebrow="Todos os dias"
      title="Cada quadrado é um dia"
      subtitle="Passe o mouse para ver os números, clique para abrir o dia completo."
    >
      <Card>
        <div className="mb-6 flex flex-wrap gap-1.5 rounded-full border border-border bg-[#102030] p-1 w-fit">
          {opts.map((o) => (
            <button
              key={o.k}
              onClick={() => setFilter(o.k)}
              className="relative rounded-full px-4 py-1.5 text-sm font-medium whitespace-nowrap transition-colors"
              style={{ color: filter === o.k ? "#0d1b2a" : "var(--muted)" }}
            >
              {filter === o.k && (
                <motion.span layoutId="heat-pill" className="absolute inset-0 rounded-full" style={{ background: o.color }} transition={{ type: "spring", stiffness: 400, damping: 32 }} />
              )}
              <span className="relative">{o.label}</span>
            </button>
          ))}
        </div>
        <Heatmap
          key={filter}
          items={data.days}
          from={from ?? data.firstDate}
          to={to ?? data.today}
          color={cur.color}
          thresholds={cfg ? cfg.thresholds : [45, 120, 240]}
          value={cfg ? cfg.of : (d) => (d.studied ? Math.max(1, d.minutes) : 0)}
          onSelect={(iso) => openDay(iso, filter === "all" ? undefined : filter)}
          tip={(d, iso) => (
            <>
              <div className="mb-1 text-muted first-letter:uppercase">{longDate(iso)}</div>
              {!d ? (
                <div className="text-faint">sem registro</div>
              ) : (
                <>
                  <div className="font-semibold">Day {d.dayNumber ?? "?"}</div>
                  {KEYS.filter((k) => HABITS[k].unit === "time" ? typeof d.custom?.[k] === "number" : habitAmount(d, k) > 0).map(k => <div key={k}>{HABITS[k].label}: {HABITS[k].format(habitAmount(d, k))}</div>)}
                  {!d.studied && <div className="text-faint">sem estudo</div>}
                </>
              )}
            </>
          )}
        />
      </Card>
    </Section>
  );
}

/* ------------------------------------------------------- visão geral */

export function Overview({ data }: { data: Dashboard }) {
  const HABITS = useHabits();
  const KEYS = Object.keys(HABITS);
  const { habits, weekday, months } = data;
  const bestWd = weekday.reduce((b, w) => (w.minutes > b.minutes ? w : b));
  const bestMonth = months.length ? months.reduce((b, m) => (m.minutes > b.minutes ? m : b)) : null;
  return (
    <Section
      id="geral"
      eyebrow="Visão geral"
      title="O quadro completo"
      subtitle={
        <>
          Seu melhor mês foi <b className="text-foreground">{bestMonth ? monthName(bestMonth.key) : "—"}</b> e o dia da semana mais forte é{" "}
          <b className="text-foreground">{bestWd.label}</b>.
        </>
      }
    >
      <div className="grid gap-4 lg:grid-cols-5">
        {HABIT_UNIT_OPTIONS.map((o) => o.id).filter(unit => KEYS.some(k => HABITS[k].unit === unit)).map(unit => {
          const keys = KEYS.filter(k => HABITS[k].unit === unit);
          const meta = HABIT_UNIT_META[unit];
          const label = meta.groupLabel;
          const format = (v: number) => formatHabit(v, unit);
          const legend = keys.map(k => ({ label: HABITS[k].label, color: HABITS[k].color }));
          return <div key={unit} className="contents">
            {meta.aggregateMode === "sum" && (
              <Card className="lg:col-span-3"><div className="mb-4 font-medium">{label} acumulado</div><Legend items={legend} /><AreaChart dates={data.timeline} series={keys.map(k => ({ key: k, label: HABITS[k].label, color: HABITS[k].color, values: habits[k].cumulative.map(c => c.value) }))} format={format} tickFormat={format} unit={unit === "min" ? 60 : 1} fill={false} /></Card>
            )}
            <Card className={meta.aggregateMode === "sum" ? "lg:col-span-2" : "lg:col-span-3"}><div className="mb-4 font-medium">{unit === "time" ? `${label} (média mensal)` : meta.aggregateMode === "avg" ? `${label} (soma mensal)` : `${label} por mês`}</div><Legend items={legend} /><BarChart labels={months.map(m => m.label)} series={keys.map(k => ({ key: k, label: HABITS[k].label, color: HABITS[k].color, values: months.map(m => m.values[k] ?? 0) }))} format={format} tickFormat={format} unit={unit === "min" ? 60 : 1} /></Card>
            <Card className="lg:col-span-3"><div className="mb-4 font-medium">{label}: média por dia da semana</div><BarChart labels={weekday.map(w => w.label)} series={keys.map(k => ({ key: k, label: HABITS[k].label, color: HABITS[k].color, values: weekday.map(w => w.values[k] ?? 0) }))} format={format} tickFormat={format} unit={unit === "min" ? 30 : 1} height={180} /></Card>
          </div>;
        })}
        <Card className="lg:col-span-2" delay={0.08}>
          <div className="mb-1 font-medium">Dias com estudo, por dia da semana</div>
          <p className="mb-5 text-sm text-muted">De cada 100 segundas registradas, em quantas você estudou.</p>
          <div className="space-y-2.5">
            {weekday.map((w, i) => (
              <div key={w.label} className="grid grid-cols-[2.5rem_1fr_3rem] items-center gap-3 text-sm">
                <span className="text-muted">{w.label}</span>
                <div className="h-2.5 overflow-hidden rounded-full bg-[var(--empty)]">
                  <motion.div
                    className="h-full rounded-full bg-accent"
                    initial={{ width: 0 }}
                    whileInView={{ width: `${w.studiedPct}%` }}
                    viewport={{ once: true }}
                    transition={{ duration: 1, delay: i * 0.06, ease: EASE }}
                  />
                </div>
                <span className="text-right tabular-nums">{w.studiedPct}%</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------- cada hábito */

export function HabitSection({
  k,
  stats,
  data,
  standalone = false,
}: {
  k: HabitKey;
  stats: HabitStats;
  data: Dashboard;
  standalone?: boolean;
}) {
  const HABITS = useHabits();
  const fmt = (key: string) => HABITS[key].format;
  const extraNote = stats.extra > 0 ? `inclui ${fmt(k)(stats.extra)} de resumos mensais` : null;
  const cfg = HABITS[k];
  const unitMeta = HABIT_UNIT_META[cfg.unit];
  const isAvg = unitMeta.aggregateMode === "avg";
  const isMin = cfg.unit === "min";
  const f = fmt(k);
  const { openDay } = useOverlays();
  const titles: Record<HabitKey, string> = {
    programming: "Horas de código",
    english: "Inglês, dia após dia",
    reading: "Páginas viradas",
  };
  const mainValue = isAvg ? stats.avgPerStudiedDay : stats.total;
  const mainFormat = isMin ? formatHours : isAvg || cfg.unit === "currency" || cfg.unit === "liters" || cfg.unit === "km" ? f : (n: number) => `${Math.round(n).toLocaleString("pt-BR")}`;

  return (
    <Section id={k} eyebrow={cfg.label} color={cfg.color} title={titles[k] ?? cfg.label} compactTop={standalone}>
      <div className="grid gap-4 lg:grid-cols-4">
        <Card className="flex flex-col justify-between lg:row-span-2">
          <div>
            <div className="text-sm text-muted">{isAvg ? "média" : "total"}</div>
            <div className="text-4xl font-semibold tracking-tight md:text-5xl" style={{ color: cfg.color }}>
              <CountUp value={mainValue} format={mainFormat} />
            </div>
            <div className="text-sm text-muted">{unitMeta.totalSuffix}</div>
            {extraNote && <div className="mt-1 text-xs text-faint">{extraNote}</div>}
          </div>
          <dl className="mt-8 space-y-4 text-sm">
            {[
              { l: "dias praticando", v: `${stats.studiedDays}` },
              { l: "média por dia praticado", v: f(stats.avgPerStudiedDay) },
              { l: "sequência atual", v: `${stats.currentStreak} dias` },
              { l: "maior sequência", v: `${stats.bestStreak} dias` },
            ].map((s) => (
              <div key={s.l} className="flex items-baseline justify-between gap-2 border-b border-border pb-2">
                <dt className="text-muted">{s.l}</dt>
                <dd className="font-semibold tabular-nums">{s.v}</dd>
              </div>
            ))}
          </dl>
          {stats.best && (
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => openDay(stats.best!.date, k)}
              className="mt-6 rounded-2xl border border-border bg-card-2 p-4 text-left"
            >
              <div className="text-xs text-muted">🏅 melhor dia</div>
              <div className="mt-1 text-xl font-semibold">{f(stats.best.value)}</div>
              <div className="text-xs text-muted">{brDate(stats.best.date)} · abrir →</div>
            </motion.button>
          )}
        </Card>
        <Card className="lg:col-span-3" delay={0.06}>
          <div className="mb-5 font-medium">{isAvg ? "Registros no período" : "Acumulado"}</div>
          <AreaChart
            dates={isAvg ? data.days.map((d) => d.date) : stats.cumulative.map((c) => c.date)}
            series={[
              {
                key: k,
                label: cfg.label.toLowerCase(),
                color: cfg.color,
                values: isAvg ? data.days.map((d) => cfg.of(d)) : stats.cumulative.map((c) => c.value),
              },
            ]}
            format={cfg.format}
            tickFormat={isMin ? tickHours : cfg.format}
            unit={isMin ? 60 : 1}
            height={220}
          />
        </Card>
        <Card className="lg:col-span-1" delay={0.1}>
          <div className="mb-5 font-medium">Por mês</div>
          <BarChart
            labels={stats.monthly.map((m) => m.label.slice(0, 3))}
            series={[{ key: k, label: cfg.label.toLowerCase(), color: cfg.color, values: stats.monthly.map((m) => m.value) }]}
            format={isMin ? (v) => formatHours(v) : cfg.format}
            unit={isMin ? 60 : 1}
            height={180}
          />
        </Card>
        <Card className="lg:col-span-2" delay={0.14}>
          <div className="mb-5 font-medium">Dias de {cfg.label.toLowerCase()}</div>
          <Heatmap
            items={data.days}
            from={data.firstDate}
            to={data.today}
            color={cfg.color}
            thresholds={cfg.thresholds}
            value={cfg.of}
            onSelect={(iso) => openDay(iso, k)}
            tip={(d, iso) => (
              <>
                <div className="text-muted">{brDate(iso)}</div>
                <div className="font-semibold">{d ? (cfg.unit === "time" ? (typeof d.custom?.[k] === "number" ? f(d.custom[k]) : "—") : (cfg.of(d) ? f(cfg.of(d)) : "—")) : "sem registro"}</div>
              </>
            )}
          />
        </Card>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------ meses */

export function Months({ data }: { data: Dashboard }) {
  const HABITS = useHabits();
  const KEYS = Object.keys(HABITS);
  const { openDay } = useOverlays();
  const byDate = useMemo(() => new Map(data.days.map((d) => [d.date, d])), [data.days]);
  const months = [...data.months].reverse();
  // Setas para navegar no carrossel (no computador não dá para arrastar com a roda do mouse)
  const scroller = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const updateEdges = () => {
    const el = scroller.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
  };
  const slide = (dir: 1 | -1) => {
    const el = scroller.current;
    const card = el?.querySelector("article");
    if (el && card) el.scrollBy({ left: dir * (card.getBoundingClientRect().width + 16), behavior: "smooth" });
  };
  const arrow = "rounded-full border border-border bg-card px-3 py-2 text-lg transition hover:border-accent disabled:opacity-30";

  return (
    <Section
      id="meses"
      eyebrow="Mês a mês"
      title="Cada mês, um capítulo"
      subtitle={
        <span className="flex flex-wrap items-center justify-between gap-3">
          <span>Use as setas ou arraste para o lado para ver os {months.length} meses.</span>
          <span className="flex gap-2">
            <button onClick={() => slide(-1)} disabled={edges.start} className={arrow} aria-label="meses mais recentes">←</button>
            <button onClick={() => slide(1)} disabled={edges.end} className={arrow} aria-label="meses anteriores">→</button>
          </span>
        </span>
      }
    >
      <div className="relative -mx-2 md:-mx-4">
      <div className={`pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-[#0d1b2a] to-transparent transition-opacity ${edges.start ? "opacity-0" : "opacity-100"}`} />
      <div className={`pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-[#0d1b2a] to-transparent transition-opacity ${edges.end ? "opacity-0" : "opacity-100"}`} />
      <div ref={scroller} onScroll={updateEdges} className="no-scrollbar flex snap-x snap-mandatory scroll-px-2 gap-4 overflow-x-auto px-2 pb-4 md:scroll-px-4 md:px-4">
        {months.map((m, i) => {
          const [y, mo] = m.key.split("-").map(Number);
          const offset = new Date(Date.UTC(y, mo - 1, 1)).getUTCDay();
          return (
            <motion.article
              key={m.key}
              className="evoluo-panel-card w-[85vw] max-w-sm shrink-0 snap-start p-6"
              initial={{ opacity: 0, x: 60 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: i * 0.08, ease: EASE }}
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-2xl font-bold tracking-[-0.03em] text-[#f1f4f8] capitalize">{monthName(m.key)}</h3>
                {HABITS.programming && m.progDelta != null && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums whitespace-nowrap ${m.progDelta >= 0 ? "bg-[#54cf98]/15 text-[#69d6a0]" : "bg-[#e5968e]/15 text-[#e5968e]"}`}
                    title="programação vs mês anterior"
                  >
                    {m.progDelta >= 0 ? "↗" : "↘"} {Math.abs(m.progDelta)}%
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-muted">
                {m.studiedDays} de {m.daysInMonth} dias com estudo
                {m.avgScore != null && ` · nota média ${m.avgScore}`}
              </p>
              <div className="mt-5 grid grid-cols-7 gap-1.5">
                {["D", "S", "T", "Q", "Q", "S", "S"].map((l, j) => (
                  <span key={j} className="text-center text-[10px] text-faint">{l}</span>
                ))}
                {Array.from({ length: offset }, (_, j) => <span key={`o${j}`} />)}
                {Array.from({ length: m.daysInMonth }, (_, j) => {
                  const iso = `${m.key}-${String(j + 1).padStart(2, "0")}`;
                  const d = byDate.get(iso);
                  const future = iso > data.today;
                  const lvl = !d || !d.studied ? 0 : d.minutes >= 240 ? 100 : d.minutes >= 120 ? 75 : d.minutes >= 45 ? 50 : 28;
                  return (
                    <button
                      key={iso}
                      disabled={!d}
                      onClick={() => openDay(iso)}
                      title={d ? `${brDate(iso)} · ${formatDuration(d.minutes)}` : brDate(iso)}
                      className={`aspect-square rounded-lg text-[10px] tabular-nums transition hover:scale-110 disabled:hover:scale-100 ${future ? "opacity-30" : ""}`}
                      style={{
                        background: lvl ? `color-mix(in oklab, var(--accent) ${lvl}%, var(--empty))` : d ? "var(--empty)" : "transparent",
                        border: !d && !future ? "1px dashed var(--border)" : undefined,
                        color: lvl >= 75 ? "var(--accent-ink)" : "var(--muted)",
                      }}
                    >
                      {j + 1}
                    </button>
                  );
                })}
              </div>
              <div className="mt-6 grid grid-cols-3 gap-2 text-center">
                {KEYS.map(k => ({ v: HABITS[k].format(m.values[k] ?? 0), l: HABITS[k].label, c: HABITS[k].color })).map((s) => (
                  <div key={s.l} className="rounded-2xl bg-card-2 py-3">
                    <div className="text-lg font-semibold tabular-nums">{s.v}</div>
                    <div className="flex items-center justify-center gap-1 text-[11px] text-muted">
                      <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.c }} />
                      {s.l}
                    </div>
                  </div>
                ))}
              </div>
              {m.extra && <ExtraNote extra={m.extra} />}
              {m.bestDay && (
                <button onClick={() => openDay(m.bestDay!.date)} className="mt-4 w-full text-left text-xs text-muted hover:text-foreground">
                  🏅 melhor dia: {brDate(m.bestDay.date)} ({formatDuration(m.bestDay.minutes)}) →
                </button>
              )}
            </motion.article>
          );
        })}
      </div>
      </div>
    </Section>
  );
}

/* -------------------------------------------------- botão flutuante */

export function Fab({ logged }: { logged: boolean }) {
  const { openNew } = useOverlays();
  return (
    <motion.button
      onClick={openNew}
      className="fixed right-6 bottom-6 z-30 flex items-center gap-2 rounded-full bg-accent px-5 py-3 text-sm font-semibold text-accent-ink shadow-[0_12px_36px_-8px_rgba(0,0,0,0.55)] transition hover:brightness-105 whitespace-nowrap md:right-16"
      initial={{ scale: 0.9, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.96 }}
      transition={{ duration: 0.25, ease: EASE }}
    >
      {logged ? "+ Registrar dia" : "Registrar hoje"}
    </motion.button>
  );
}

/* ------------------------------------------- aviso de resumo mensal */

export function ExtraNote({ extra }: { extra: NonNullable<Dashboard["months"][number]["extra"]> }) {
  const HABITS = useHabits();
  const KEYS = Object.keys(HABITS);
  const parts = KEYS.filter(k => habitAmount(extra, k) > 0).map(k => `${HABITS[k].format(habitAmount(extra, k))} de ${HABITS[k].label}`);
  return (
    <p className="mt-4 rounded-xl bg-card-2 px-3 py-2 text-xs text-muted" title={extra.summary.file}>
      🗂️ resumo mensal{parts.length ? `: ${parts.join(" · ")} sem dia definido` : " (já coberto pelos dias registrados)"}
    </p>
  );
}
