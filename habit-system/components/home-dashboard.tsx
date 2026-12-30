"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { motion } from "motion/react";
import type { Dashboard } from "@/lib/dashboard";
import { habitAmount } from "@/lib/preferences";
import { addDays, formatDuration, formatHours, longDate } from "@/lib/format";
import { AreaChart, BarChart } from "./charts";
import { useHabits, usePreferences } from "./preferences-context";
import { useOverlays } from "./overlays";

const dayLabel = (iso: string) => ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][new Date(`${iso}T00:00:00Z`).getUTCDay()];

function Glyph({ name }: { name: string }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (name === "programming") return <svg viewBox="0 0 24 24" {...p}><path d="m8 5-7 7 7 7M16 5l7 7-7 7" /></svg>;
  if (name === "english") return <span className="home-flag" aria-hidden="true">EN</span>;
  if (name === "reading") return <svg viewBox="0 0 24 24" {...p}><path d="M12 7c-2-2-5-2-9-1v13c4-1 7-1 9 1 2-2 5-2 9-1V6c-4-1-7-1-9 1ZM12 7v13" /></svg>;
  if (name === "settings") return <svg viewBox="0 0 24 24" {...p}><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 1 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 1 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V2a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 1 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z"/></svg>;
  return <svg viewBox="0 0 24 24" {...p}><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>;
}

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
}

export function HomeDashboard({ data, onCustomize, onSignOut }: { data: Dashboard; onCustomize: () => void; onSignOut: () => void }) {
  const prefs = usePreferences();
  const habits = useHabits();
  const { openDay, openNew } = useOverlays();
  const [period, setPeriod] = useState<7 | 30 | 90>(7);
  const byDate = useMemo(() => new Map(data.days.map(d => [d.date, d])), [data.days]);
  const today = data.today;
  const now = byDate.get(today);
  const weekStart = addDays(today, -(new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7);
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const lastWeek = week.map(d => addDays(d, -7));
  const minutesFor = (dates: string[]) => dates.reduce((sum, date) => sum + (byDate.get(date)?.minutes ?? 0), 0);
  const weeklyTotal = minutesFor(week);
  const previousTotal = minutesFor(lastWeek);
  const change = previousTotal ? Math.round((weeklyTotal - previousTotal) / previousTotal * 100) : null;
  const loggedDays = week.filter(d => (byDate.get(d)?.minutes ?? 0) > 0 || Object.keys(habits).some(k => habitAmount(byDate.get(d) ?? { prog: null, eng: null, pages: null }, k) > 0)).length;
  const evolution = Array.from({ length: period }, (_, i) => addDays(today, i - period + 1));
  const evolutionDays = evolution.map(d => byDate.get(d)).filter((d): d is NonNullable<typeof d> => !!d);
  const eligible = evolution.filter(d => d <= today && d >= data.firstDate).length;
  const consistency = eligible ? evolutionDays.filter(d => d.studied).length / eligible : 0;
  const name = prefs.name || "aí";
  const userInitial = (prefs.name || "E").trim().slice(0, 1).toUpperCase();

  return <div className="evoluo-layout">
    <aside className="evoluo-sidebar" aria-label="Navegação do Evoluo">
      <a className="evoluo-brand" href="#hoje" aria-label="Evoluo, início"><span>e.</span><b>evoluo.</b></a>
      <div className="evoluo-nav-caption">ACOMPANHAMENTO</div>
      <nav className="evoluo-nav">
        {[{ id: "hoje", label: "Início", glyph: "home" }, { id: "mes", label: "Mês", glyph: "calendar" }, { id: "ano", label: "Ano", glyph: "chart" }, { id: "habitos", label: "Hábitos", glyph: "habit" }].map((item, i) => <a key={item.id} href={i === 0 ? "#hoje" : `#${item.id}`} className={i === 0 ? "active" : ""}><span className="evoluo-nav-icon"><NavGlyph name={item.glyph}/></span>{item.label}</a>)}
      </nav>
      <div className="evoluo-side-bottom">
        <button onClick={onCustomize}><Glyph name="settings"/>Personalizar</button>
        <button onClick={onSignOut}><NavGlyph name="exit"/>Sair</button>
      </div>
    </aside>
    <nav className="evoluo-mobile-nav" aria-label="Navegação principal">
      {[{ id: "hoje", label: "Início", glyph: "home" }, { id: "mes", label: "Mês", glyph: "calendar" }, { id: "ano", label: "Ano", glyph: "chart" }, { id: "habitos", label: "Hábitos", glyph: "habit" }].map((item, i) => <a key={item.id} href={i === 0 ? "#hoje" : `#${item.id}`} className={i === 0 ? "active" : ""}><NavGlyph name={item.glyph}/><span>{item.label}</span></a>)}
      <button onClick={onCustomize}><Glyph name="settings"/><span>Perfil</span></button>
    </nav>
    <main className="evoluo-main">
      <header className="evoluo-header">
        <div><h1>{greeting()}, {name}.</h1><p>{longDate(today)} <span>·</span> Continue evoluindo.</p></div>
        <div className="evoluo-account"><span className="evoluo-streak"><b>✓</b> Sequência: {data.overall.currentStreak} dias</span><button className="evoluo-avatar" aria-label="Conta de usuário">{userInitial}</button></div>
      </header>

      <div className="evoluo-top-grid">
        <section className="evoluo-card daily-card">
          <div className="evoluo-card-head"><span className="evoluo-feature-icon"><NavGlyph name="target"/></span><div className="evoluo-card-title"><h2>Foco de hoje</h2><p>Suas atividades de hoje em um só lugar.</p></div><button className="evoluo-action" onClick={() => now ? openDay(today) : openNew()}><NavGlyph name={now ? "edit" : "play"}/>{now ? "Ver registros" : "Registrar hoje"}</button></div>
          <div className="evoluo-activity-list">
            {Object.entries(habits).map(([key, cfg]) => {
              const value = now ? habitAmount(now, key) : 0;
              const goal = Math.max(1, data.habits[key]?.avgPerStudiedDay ?? 1);
              const done = value >= goal;
              return <button key={key} className="evoluo-activity" onClick={() => now ? openDay(today) : openNew()}>
                <span className="evoluo-habit-icon"><Glyph name={key}/></span><span className="evoluo-habit-name">{cfg.label}</span><span className="evoluo-habit-value">{value ? cfg.format(value) : "0"} <i>/ {cfg.format(goal)}</i></span><span className="evoluo-progress"><span style={{ width: `${Math.min(100, value / goal * 100)}%` }}/></span><span className={`evoluo-status ${done ? "done" : value ? "progress" : "pending"}`}><i/>{done ? "Concluído" : value ? "Em andamento" : "Pendente"}</span>
              </button>;
            })}
            {!Object.keys(habits).length && <p className="evoluo-empty">Ative um hábito em Personalizar para acompanhar seu dia.</p>}
          </div>
        </section>
        <section className="evoluo-card weekly-card">
          <div className="evoluo-card-head compact"><div className="evoluo-card-title"><h2>Seu progresso da semana</h2></div><span className={`evoluo-change ${change != null && change < 0 ? "negative" : ""}`}>{change == null ? "—" : `${change >= 0 ? "+" : ""}${change}%`}</span></div>
          <div className="evoluo-week-stats"><div><strong>{formatDuration(weeklyTotal)}</strong><span>Total de horas registradas</span></div><div><strong>{loggedDays} / 7</strong><span>Dias com registros</span></div></div>
          <BarChart labels={week.map(dayLabel)} series={[{ key: "tempo", label: "Tempo", color: "#8fb9e8", values: week.map(d => byDate.get(d)?.minutes ?? 0) }]} format={formatDuration} tickFormat={formatDuration} height={100} values="peak" gapPct={5}/>
        </section>
      </div>

      <section className="evoluo-card evolution-card">
        <div className="evoluo-evolution-top"><div className="evoluo-card-head"><span className="evoluo-feature-icon"><NavGlyph name="chart"/></span><div className="evoluo-card-title"><h2>Sua evolução</h2><p>Consistência e progresso, dia após dia.</p></div></div><div className="evoluo-period" role="group" aria-label="Período da evolução">{([7, 30, 90] as const).map(n => <button key={n} onClick={() => setPeriod(n)} className={period === n ? "selected" : ""} aria-pressed={period === n}>{n} dias</button>)}</div></div>
        <div className="evoluo-evolution-body">
          <div className="evoluo-metrics">
            <div className="evoluo-consistency"><div className="evoluo-ring" style={{ "--ring-progress": `${Math.round(consistency * 100)}%` } as CSSProperties}><strong>{Math.round(consistency * 100)}%</strong></div><b>Consistência</b><span>últimos {period} dias</span></div>
            <Metric value={`${data.overall.bestStreak} dias`} label="Maior sequência" icon="trophy"/><Metric value={`${data.overall.currentStreak} dias`} label="Sequência atual" icon="flame"/><Metric value={formatHours(data.overall.totalMinutes)} label="Total acumulado" icon="bars"/>
          </div>
          <div className="evoluo-line-chart"><AreaChart dates={evolution} series={[{ key: "minutos", label: "Tempo", color: "#91bde9", values: evolution.map(d => byDate.get(d)?.minutes ?? 0) }]} format={formatDuration} tickFormat={formatDuration} height={176} unit={60}/></div>
        </div>
      </section>

      <section className="evoluo-summary"><h2>Resumo geral</h2><div className="evoluo-summary-grid">{Object.entries(habits).map(([key, cfg]) => {
        const stat = data.habits[key];
        const trend = stat.monthly.slice(-6).map(m => m.value);
        const max = Math.max(1, ...trend);
        const recent = stat.monthly.slice(-1)[0]?.value ?? 0;
        const prior = stat.monthly.slice(-2, -1)[0]?.value ?? 0;
        const delta = prior ? Math.round((recent - prior) / prior * 100) : null;
        return <article key={key} className="evoluo-summary-card"><span className="evoluo-habit-icon"><Glyph name={key}/></span><h3>{cfg.label}</h3><strong>{cfg.unit === "min" ? formatHours(stat.total) : cfg.format(stat.total)}</strong>{delta != null && <span className={`evoluo-summary-change ${delta < 0 ? "negative" : ""}`}>{delta >= 0 ? "↑" : "↓"} {Math.abs(delta)}%</span>}<div className="evoluo-spark" aria-label="Tendência mensal">{trend.map((v, i) => <i key={i} style={{ height: `${Math.max(8, v / max * 100)}%` }}/>)}</div></article>;
      })}</div></section>
    </main>
  </div>;
}

function Metric({ value, label, icon }: { value: string; label: string; icon: string }) { return <div className="evoluo-metric"><NavGlyph name={icon}/><strong>{value}</strong><span>{label}</span></div>; }
function NavGlyph({ name }: { name: string }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (name === "home") return <svg viewBox="0 0 24 24" {...p}><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/></svg>;
  if (name === "calendar") return <svg viewBox="0 0 24 24" {...p}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 10h18M8 14h.01M12 14h.01M16 14h.01"/></svg>;
  if (name === "chart") return <svg viewBox="0 0 24 24" {...p}><path d="M3 20h18M5 16l5-5 4 3 6-8M16 6h4v4"/></svg>;
  if (name === "habit") return <svg viewBox="0 0 24 24" {...p}><path d="M12 21V11M12 13C6 13 4 9 4 4c5 0 8 3 8 9Zm0 4c0-5 3-8 8-8 0 5-3 8-8 8Z"/></svg>;
  if (name === "target") return <svg viewBox="0 0 24 24" {...p}><circle cx="11" cy="13" r="8"/><circle cx="11" cy="13" r="4"/><path d="m21 3-8 8m3-8h5v5"/></svg>;
  if (name === "play") return <svg viewBox="0 0 24 24" {...p}><path d="m8 5 12 7-12 7Z"/></svg>;
  if (name === "edit") return <svg viewBox="0 0 24 24" {...p}><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>;
  if (name === "exit") return <svg viewBox="0 0 24 24" {...p}><path d="M10 17l5-5-5-5m5 5H3m9-9h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5"/></svg>;
  if (name === "trophy") return <svg viewBox="0 0 24 24" {...p}><path d="M8 21h8m-4-4v4M7 4h10v5a5 5 0 0 1-10 0Zm0 2H4v2a4 4 0 0 0 4 4m9-6h3v2a4 4 0 0 1-4 4"/></svg>;
  if (name === "flame") return <svg viewBox="0 0 24 24" {...p}><path d="M12 22a8 8 0 0 0 8-8c0-4-3-6-4-9-2 2-2 4-2 5-3-2-4-5-4-8-1 4-6 7-6 13a8 8 0 0 0 8 7Z"/><path d="M12 22a4 4 0 0 0 4-4c0-2-1-3-2-4-1 2-2 2-3 3-1-1-1-2-1-3-2 2-2 3-2 4a4 4 0 0 0 4 4Z"/></svg>;
  if (name === "bars") return <svg viewBox="0 0 24 24" {...p}><path d="M4 20v-7h4v7Zm6 0V5h4v15Zm6 0V9h4v11Z"/></svg>;
  return <svg viewBox="0 0 24 24" {...p}><circle cx="12" cy="12" r="9"/></svg>;
}
