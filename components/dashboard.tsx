"use client";

import { CloudAuthScreen } from "./cloud-panels";
import { CloudDataProvider, useCloud } from "./firebase-provider";
import { PreferencesContext, useHabits } from "./preferences-context";
import { HABIT_UNIT_META, activeHabits, type Habit, type Preferences } from "@/lib/preferences";
import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { buildDashboard, computeExtras, type Dashboard } from "@/lib/dashboard";
import { CommitsSection, GithubProvider } from "./commits";
import { OverlayProvider } from "./overlays";
import { Fab, HabitSection } from "./sections";
import { HabitManager } from "./habit-manager";
import { SettingsPage } from "./settings-page";
import { MonthTab, YearTab } from "./tabs";
import { localToday } from "@/lib/format";
import { EASE, ScrollProgress } from "./ui";
import { HomeDashboard } from "./home-dashboard";
import { GoalsTab } from "./goals-tab";

const TABS = [
  { id: "hoje", label: "Início", glyph: "home" },
  { id: "mes", label: "Mês", glyph: "calendar" },
  { id: "ano", label: "Ano", glyph: "chart" },
  { id: "habitos", label: "Hábitos", glyph: "habit" },
  { id: "metas", label: "Metas", glyph: "target" },
] as const;
type TabId = (typeof TABS)[number]["id"];

// Seções que moram dentro de uma aba (links antigos como /#diario continuam funcionando)
const SECTION_TAB: Record<string, TabId> = {
  resumo: "hoje",
  "hoje-painel": "hoje",
  dias: "ano",
  geral: "ano",
  meses: "ano",
  programming: "habitos",
  english: "habitos",
  reading: "habitos",
  commits: "habitos",
};

// A aba ativa vive no #hash da URL: recarregar mantém a aba e o "voltar" do navegador funciona.
// Ao salvar algo o Next atualiza a página e tira o #; por isso guardamos o último valor.
let lastHash = "";
const subscribe = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};
const readHash = () => {
  const h = window.location.hash.slice(1);
  if (h) lastHash = h;
  return lastHash;
};
const useHash = () => useSyncExternalStore(subscribe, readHash, () => "");

type HabitSubpage =
  | { kind: "manage" }
  | { kind: "habit"; habitId: string }
  | { kind: "commits" };

const HABIT_HASH_PREFIX = "habito/";

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function habitHref(habitId: string) {
  return `#${HABIT_HASH_PREFIX}${encodeURIComponent(habitId)}`;
}

function tabOf(hash: string): TabId {
  if (TABS.some((t) => t.id === hash)) return hash as TabId;
  if (hash.startsWith(HABIT_HASH_PREFIX)) return "habitos";
  return SECTION_TAB[hash] ?? "hoje";
}

function habitSubpageOf(hash: string, habits: Habit[], githubEnabled: boolean): HabitSubpage {
  if (hash === "commits" && githubEnabled) return { kind: "commits" };
  if (hash.startsWith(HABIT_HASH_PREFIX)) {
    const id = safeDecode(hash.slice(HABIT_HASH_PREFIX.length));
    if (habits.some((h) => h.id === id)) return { kind: "habit", habitId: id };
    return { kind: "manage" };
  }
  if (habits.some((h) => h.id === hash)) return { kind: "habit", habitId: hash };
  return { kind: "manage" };
}

function EvoluoNavIcon({ name }: { name: string }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" {...p}>
      {name === "home" && <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z" />}
      {name === "calendar" && <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4m8-4v4M3 10h18M8 14h.01M12 14h.01M16 14h.01" /></>}
      {name === "chart" && <path d="M3 20h18M5 16l5-5 4 3 6-8M16 6h4v4" />}
      {name === "habit" && <path d="M12 21V11M12 13C6 13 4 9 4 4c5 0 8 3 8 9Zm0 4c0-5 3-8 8-8 0 5-3 8-8 8Z" />}
      {name === "target" && <><circle cx="11" cy="13" r="8" /><circle cx="11" cy="13" r="4" /><path d="m21 3-8 8m3-8h5v5" /></>}
      {name === "settings" && <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 1 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 1 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V2a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 1 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z" /></>}
      {name === "exit" && <path d="M10 17l5-5-5-5m5 5H3m9-9h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" />}
    </svg>
  );
}

function AppNavigation({
  tab,
  subpage,
  activeList,
  showCommits,
  onCustomize,
  onNavigate,
  settingsActive,
}: {
  tab: TabId;
  subpage: HabitSubpage;
  activeList: Habit[];
  showCommits: boolean;
  onCustomize: () => void;
  onNavigate: () => void;
  settingsActive: boolean;
}) {
  const habitsMeta = useHabits();
  return (
    <>
      <aside className="evoluo-sidebar" aria-label="Navegação do Evoluo">
        <a href="#hoje" onClick={onNavigate} className="evoluo-brand" aria-label="Evoluo, início">
          <Image
            src="/assets/aistudio/Logo_moderno_de_crescimento_ascendente_46baf991.png"
            alt="Logo do Evoluo"
            width={38}
            height={38}
            priority
          />
          <b>evoluo.</b>
        </a>
        <div className="evoluo-nav-caption">ACOMPANHAMENTO</div>
        <nav className="evoluo-nav" aria-label="Navegação principal">
          {TABS.map((item) => {
            const isHabitsParent = item.id === "habitos";
            const inHabitsSubpage = !settingsActive && tab === "habitos" && subpage.kind !== "manage";
            const active = !settingsActive && tab === item.id && (!isHabitsParent || subpage.kind === "manage");
            return (
              <div key={item.id} className="evoluo-nav-group">
                <a
                  href={`#${item.id}`}
                  onClick={onNavigate}
                  title={item.label}
                  aria-label={item.label}
                  aria-current={active ? "page" : undefined}
                  className={active ? "active" : isHabitsParent && inHabitsSubpage ? "parent-active" : ""}
                >
                  <span className="evoluo-nav-icon">
                    <EvoluoNavIcon name={item.glyph} />
                  </span>
                  {item.label}
                </a>
                {isHabitsParent && (activeList.length > 0 || showCommits) && (
                  <div className="evoluo-subnav" role="group" aria-label="Hábitos">
                    {activeList.map((h) => {
                      const subActive =
                        !settingsActive &&
                        tab === "habitos" &&
                        subpage.kind === "habit" &&
                        subpage.habitId === h.id;
                      return (
                        <a
                          key={h.id}
                          href={habitHref(h.id)}
                          onClick={onNavigate}
                          title={h.label}
                          aria-current={subActive ? "page" : undefined}
                          className={`evoluo-subnav-link ${subActive ? "active" : ""}`}
                        >
                          <span
                            className="evoluo-subnav-dot"
                            style={{ background: habitsMeta[h.id]?.color ?? "var(--accent)" }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{h.label}</span>
                        </a>
                      );
                    })}
                    {showCommits && (
                      <a
                        href="#commits"
                        onClick={onNavigate}
                        title="Commits"
                        aria-current={
                          !settingsActive && tab === "habitos" && subpage.kind === "commits" ? "page" : undefined
                        }
                        className={`evoluo-subnav-link ${
                          !settingsActive && tab === "habitos" && subpage.kind === "commits" ? "active" : ""
                        }`}
                      >
                        <span
                          className="evoluo-subnav-dot"
                          style={{ background: "#6e8fb5" }}
                          aria-hidden="true"
                        />
                        <span className="truncate">Commits</span>
                      </a>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </aside>
      <nav className="evoluo-mobile-nav" aria-label="Navegação principal">
        {TABS.map((item) => {
          const active = !settingsActive && tab === item.id;
          return (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={onNavigate}
              title={item.label}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
              className={active ? "active" : ""}
            >
              <EvoluoNavIcon name={item.glyph} />
              <span>{item.label}</span>
            </a>
          );
        })}
        <button
          type="button"
          title="Personalizar"
          aria-label="Personalizar"
          aria-current={settingsActive ? "page" : undefined}
          className={settingsActive ? "active" : ""}
          onClick={onCustomize}
        >
          <EvoluoNavIcon name="settings" />
          <span>Perfil</span>
        </button>
      </nav>
    </>
  );
}

export default function DashboardView({ today }: { today: string }) {
  return (
    <CloudDataProvider>
      <DashboardShell today={today} />
    </CloudDataProvider>
  );
}

const noopSubscribe = () => () => {};

function DashboardShell({ today: serverToday }: { today: string }) {
  const { user, authReady, loadingData, days, summaries, preferences, configured, signOut, syncError } = useCloud();
  const [editing, setEditing] = useState(false);
  const today = useSyncExternalStore(noopSubscribe, localToday, () => serverToday);
  const extras = useMemo(() => computeExtras(days, summaries), [days, summaries]);
  const all = useMemo(() => buildDashboard(days, extras, today, preferences), [days, extras, today, preferences]);
  const loggedDates = useMemo(() => new Set(days.map((d) => d.date)), [days]);
  const mainRef = useRef<HTMLElement>(null);
  const activeList = useMemo(() => activeHabits(preferences), [preferences]);
  const hash = useHash();
  const tab = tabOf(hash);
  const subpage = useMemo(
    () => habitSubpageOf(hash, activeList, preferences.github),
    [hash, activeList, preferences.github],
  );
  const settingsActive = editing || !configured;
  const pageKey =
    tab === "habitos"
      ? `habitos:${subpage.kind === "habit" ? subpage.habitId : subpage.kind}`
      : tab;

  useEffect(() => {
    if (settingsActive) {
      mainRef.current?.scrollTo({ top: 0, behavior: "auto" });
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [settingsActive]);

  // Trocou de aba ou subpágina: volta ao topo. Veio de um link para uma seção interna: rola até ela.
  useEffect(() => {
    if (
      !hash ||
      TABS.some((t) => t.id === hash) ||
      hash.startsWith(HABIT_HASH_PREFIX) ||
      hash === "commits" ||
      activeList.some((h) => h.id === hash)
    ) {
      mainRef.current?.scrollTo({ top: 0 });
      window.scrollTo({ top: 0 });
      return;
    }
    const t = setTimeout(() => document.getElementById(hash)?.scrollIntoView({ behavior: "smooth" }), 350);
    return () => clearTimeout(t);
  }, [hash, activeList]);

  // Recoloca o # na URL se o Next o tirou (para recarregar continuar na mesma aba)
  useEffect(() => {
    if (hash && window.location.hash.slice(1) !== hash) history.replaceState(null, "", `#${hash}`);
  });

  if (!authReady) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--background)] text-sm text-muted">
        Carregando…
      </main>
    );
  }

  if (!user) return <CloudAuthScreen />;

  if (loadingData) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--background)] text-sm text-muted">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-border border-t-accent" />
        Sincronizando com o banco…
      </main>
    );
  }

  if (syncError && !days.length && !summaries.length) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center bg-[var(--background)] px-6 text-center">
        <div className="evoluo-card w-full text-center">
          <p className="text-sm text-[#e5968e]">{syncError}</p>
          <button onClick={signOut} className="mt-5 rounded-full border border-border bg-card-2 px-5 py-2 text-sm text-foreground transition hover:border-accent">
            Sair
          </button>
        </div>
      </main>
    );
  }

  const userInitial = (preferences.name || user.displayName || "E").trim().slice(0, 1).toUpperCase();

  return (
    <PreferencesContext.Provider value={preferences}>
      <GithubProvider enabled={preferences.github}>
        <OverlayProvider days={all.days} today={today}>
          <div className="evoluo-layout">
            <AppNavigation
              tab={tab}
              subpage={subpage}
              activeList={activeList}
              showCommits={preferences.github}
              onCustomize={() => setEditing(true)}
              onNavigate={() => setEditing(false)}
              settingsActive={settingsActive}
            />
            <div className="evoluo-content">
              <header className="evoluo-topbar" aria-label="Ações da conta">
                <a
                  href="#hoje"
                  onClick={() => setEditing(false)}
                  className="evoluo-topbar-brand"
                  aria-label="Evoluo, início"
                >
                  <Image
                    src="/assets/aistudio/Logo_moderno_de_crescimento_ascendente_46baf991.png"
                    alt="Logo do Evoluo"
                    width={32}
                    height={32}
                  />
                  <b>evoluo.</b>
                </a>
                <div className="evoluo-topbar-actions">
                  <button
                    type="button"
                    onClick={signOut}
                    title="Sair"
                    aria-label="Sair"
                    className="evoluo-icon-btn"
                  >
                    <EvoluoNavIcon name="exit" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    title={preferences.name || user.displayName || "Perfil"}
                    aria-label="Perfil"
                    aria-current={settingsActive ? "page" : undefined}
                    className={`evoluo-topbar-avatar ${settingsActive ? "ring-2 ring-[#1f446b] ring-offset-2 ring-offset-[#f9fafc]" : ""}`}
                  >
                    {userInitial}
                  </button>
                </div>
              </header>
              <main ref={mainRef} className="evoluo-main">
              <ScrollProgress container={mainRef} />
              {settingsActive ? (
                <SettingsPage initial={preferences} firstRun={!configured} onClose={() => setEditing(false)} />
              ) : (
                <>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={pageKey}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.25, ease: EASE }}
                    >
                      {tab === "hoje" && <HomeDashboard data={all} />}
                      {tab === "mes" && <MonthTab all={all} days={all.days} extras={extras} summaries={summaries} />}
                      {tab === "ano" && <YearTab days={all.days} extras={extras} today={today} />}
                      {tab === "habitos" && (
                        <HabitsView
                          subpage={subpage}
                          activeList={activeList}
                          preferences={preferences}
                          all={all}
                          today={today}
                          loggedDates={loggedDates}
                        />
                      )}
                      {tab === "metas" && <GoalsTab today={today} />}
                    </motion.div>
                  </AnimatePresence>

                  <footer className="mt-12 border-t border-border pt-7 pb-6 text-center text-xs text-faint">
                    Sincronizado com Firebase Firestore · {days.length} dias e {summaries.length} resumos salvos na nuvem
                  </footer>
                  {tab !== "hoje" && tab !== "metas" && <Fab logged={all.loggedToday} />}
                </>
              )}
              </main>
            </div>
          </div>
        </OverlayProvider>
      </GithubProvider>
    </PreferencesContext.Provider>
  );
}

function HabitsView({
  subpage,
  activeList,
  preferences,
  all,
  today,
  loggedDates,
}: {
  subpage: HabitSubpage;
  activeList: Habit[];
  preferences: Preferences;
  all: Dashboard;
  today: string;
  loggedDates: Set<string>;
}) {
  const habitsMeta = useHabits();
  const showCommits = preferences.github;

  if (subpage.kind === "habit" && all.habits[subpage.habitId]) {
    const habitId = subpage.habitId;
    return (
      <div className="pt-1">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
          <a
            href="#habitos"
            className="inline-flex items-center gap-1.5 text-sm text-muted transition hover:text-foreground"
          >
            <span aria-hidden="true">←</span>
            <span>Hábitos</span>
          </a>
          {(activeList.length > 1 || showCommits) && (
            <nav
              aria-label="Trocar hábito"
              className="flex max-w-full items-center gap-1.5 overflow-x-auto pb-1 min-[901px]:hidden"
            >
              {activeList.map((h) => {
                const isCurrent = h.id === habitId;
                return (
                  <a
                    key={h.id}
                    href={habitHref(h.id)}
                    aria-current={isCurrent ? "page" : undefined}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                      isCurrent
                        ? "border-accent/60 bg-accent/15 text-foreground"
                        : "border-border bg-card-2 text-muted hover:text-foreground"
                    }`}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ background: habitsMeta[h.id]?.color ?? "var(--accent)" }}
                      aria-hidden="true"
                    />
                    {h.label}
                  </a>
                );
              })}
              {showCommits && (
                <a
                  href="#commits"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card-2 px-3 py-1.5 text-xs font-medium text-muted transition hover:text-foreground"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-[#6e8fb5]" aria-hidden="true" />
                  Commits
                </a>
              )}
            </nav>
          )}
        </div>
        <HabitSection key={habitId} k={habitId} stats={all.habits[habitId]} data={all} standalone />
      </div>
    );
  }

  if (subpage.kind === "commits" && showCommits) {
    return (
      <div className="pt-1">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
          <a
            href="#habitos"
            className="inline-flex items-center gap-1.5 text-sm text-muted transition hover:text-foreground"
          >
            <span aria-hidden="true">←</span>
            <span>Hábitos</span>
          </a>
          {activeList.length > 0 && (
            <nav
              aria-label="Trocar hábito"
              className="flex max-w-full items-center gap-1.5 overflow-x-auto pb-1 min-[901px]:hidden"
            >
              {activeList.map((h) => (
                <a
                  key={h.id}
                  href={habitHref(h.id)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card-2 px-3 py-1.5 text-xs font-medium text-muted transition hover:text-foreground"
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ background: habitsMeta[h.id]?.color ?? "var(--accent)" }}
                    aria-hidden="true"
                  />
                  {h.label}
                </a>
              ))}
              <a
                href="#commits"
                aria-current="page"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-accent/60 bg-accent/15 px-3 py-1.5 text-xs font-medium text-foreground"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#6e8fb5]" aria-hidden="true" />
                Commits
              </a>
            </nav>
          )}
        </div>
        <CommitsSection today={today} loggedDates={loggedDates} />
      </div>
    );
  }

  return (
    <div className="space-y-6 pt-2">
      <header className="evoluo-header">
        <div>
          <h1>Hábitos</h1>
          <p>Escolha um hábito na barra lateral ou abaixo para ver os detalhes, ou gerencie sua lista.</p>
        </div>
      </header>

      {(activeList.length > 0 || showCommits) && (
        <section aria-label="Atalhos dos hábitos" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {activeList.map((h) => {
            const meta = habitsMeta[h.id];
            const stat = all.habits[h.id];
            const unitMeta = HABIT_UNIT_META[h.unit];
            const isAvg = unitMeta.aggregateMode === "avg";
            const summaryValue = stat
              ? meta
                ? meta.format(isAvg ? stat.avgPerStudiedDay : stat.total)
                : ""
              : "";
            return (
              <a
                key={h.id}
                href={habitHref(h.id)}
                className="evoluo-panel-card group flex flex-col justify-between gap-4 p-4 transition hover:border-accent/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: meta?.color ?? "var(--accent)" }}
                      aria-hidden="true"
                    />
                    <span className="truncate font-semibold text-[#f1f4f8]">{h.label}</span>
                  </div>
                  <span className="shrink-0 text-xs text-muted">{unitMeta.shortLabel}</span>
                </div>
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <div className="text-lg font-semibold tabular-nums text-[#f1f4f8]">
                      {stat && stat.studiedDays > 0 ? summaryValue : "—"}
                    </div>
                    <div className="text-xs text-muted">
                      {stat
                        ? stat.studiedDays > 0
                          ? `${stat.studiedDays} ${stat.studiedDays === 1 ? "dia" : "dias"} · seq. ${stat.currentStreak}d`
                          : "Sem registros ainda"
                        : "Sem registros ainda"}
                    </div>
                  </div>
                  <span className="text-xs font-medium text-muted transition group-hover:translate-x-0.5 group-hover:text-foreground">
                    Ver →
                  </span>
                </div>
              </a>
            );
          })}
          {showCommits && (
            <a
              href="#commits"
              className="evoluo-panel-card group flex flex-col justify-between gap-4 p-4 transition hover:border-accent/50"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#6e8fb5]" aria-hidden="true" />
                  <span className="truncate font-semibold text-[#f1f4f8]">Commits</span>
                </div>
                <span className="shrink-0 text-xs text-muted">GitHub</span>
              </div>
              <div className="flex items-end justify-between gap-2">
                <div className="text-xs text-muted">Atividade pública nos seus repositórios</div>
                <span className="text-xs font-medium text-muted transition group-hover:translate-x-0.5 group-hover:text-foreground">
                  Ver →
                </span>
              </div>
            </a>
          )}
        </section>
      )}

      <HabitManager preferences={preferences} />
    </div>
  );
}

