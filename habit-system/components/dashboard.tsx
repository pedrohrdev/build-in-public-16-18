"use client";

import { CloudAuthScreen } from "./cloud-panels";
import { CloudDataProvider, useCloud } from "./firebase-provider";
import { PreferencesContext } from "./preferences-context";
import { activeHabits } from "@/lib/preferences";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { buildDashboard, computeExtras } from "@/lib/dashboard";
import { CommitsSection, GithubProvider } from "./commits";
import { OverlayProvider } from "./overlays";
import { Fab, HabitSection } from "./sections";
import { HabitManager } from "./habit-manager";
import { SettingsPage } from "./settings-page";
import { MonthTab, YearTab } from "./tabs";
import { localToday } from "@/lib/format";
import { EASE, ScrollProgress } from "./ui";
import { HomeDashboard } from "./home-dashboard";

const TABS = [
  { id: "hoje", label: "Hoje" },
  { id: "mes", label: "Mês" },
  { id: "ano", label: "Ano" },
  { id: "habitos", label: "Hábitos" },
] as const;
type TabId = (typeof TABS)[number]["id"];
const PRIMARY_TABS = TABS;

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

function tabOf(hash: string): TabId {
  if (TABS.some((t) => t.id === hash)) return hash as TabId;
  return SECTION_TAB[hash] ?? "hoje";
}

function NavIcon({ name }: { name: string }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" {...common}>
    {name === "hoje" && <><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M8 3v4M16 3v4M3.5 10h17M8 14h3M8 17h2" /></>}
    {name === "mes" && <><rect x="3.5" y="4" width="17" height="17" rx="2.5" /><path d="M8 2.5v3M16 2.5v3M3.5 9h17M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01" /></>}
    {name === "ano" && <><path d="M4 19V5M4 19h16" /><path d="m7 15 3-4 3 2 5-6" /><path d="M15 7h3v3" /></>}
    {name === "habitos" && <><path d="M12 20V10" /><path d="M12 12C7 12 4 9 4 4c5 0 8 3 8 8ZM12 15c0-4 3-7 8-7 0 5-3 8-8 8" /></>}
    {name === "settings" && <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 1 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 1 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V2a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 1 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z" /></>}
    {name === "exit" && <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" /></>}
  </svg>;
}

function AppNavigation({ tab, onCustomize, onSignOut, onNavigate, settingsActive }: { tab: TabId; onCustomize: () => void; onSignOut: () => void; onNavigate: () => void; settingsActive: boolean }) {
  const links = (variant: "sidebar" | "mobile") => PRIMARY_TABS.map((item) => <a key={item.id} href={`#${item.id}`} onClick={onNavigate} title={item.label} aria-label={item.label} aria-current={tab === item.id ? "page" : undefined} className={`app-nav-link ${tab === item.id ? "is-active" : ""}`}>
    <NavIcon name={item.id} /><span className="app-nav-label">{item.label}</span>
    {tab === item.id && <motion.span layoutId={`active-nav-line-${variant}`} className="app-nav-indicator" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
  </a>);
  return <>
    <aside className="app-sidebar" aria-label="Navegação do Evoluo">
      <a href="#hoje" onClick={onNavigate} className="app-brand" aria-label="Evoluo, início"><span className="app-brand-mark">e</span><span className="app-brand-name">evoluo<span>.</span></span></a>
      <div className="app-nav-group"><p className="app-nav-caption">VISÃO GERAL</p><nav aria-label="Navegação principal" className="app-nav-list">{links("sidebar")}</nav></div>
      <div className="app-sidebar-bottom">
        <button title="Personalizar" className={`app-customize ${settingsActive ? "is-active" : ""}`} aria-current={settingsActive ? "page" : undefined} onClick={onCustomize}><span className="app-customize-icon"><NavIcon name="settings" /></span><span className="app-customize-copy"><strong>Personalizar</strong><small>Perfil e preferências</small></span><span className="app-customize-arrow" aria-hidden="true">↗</span></button>
        <button className="app-exit" onClick={onSignOut}><NavIcon name="exit" /><span className="app-nav-label">Sair</span></button>
      </div>
    </aside>
    <nav className="app-mobile-nav" aria-label="Navegação principal">{links("mobile")}<button type="button" title="Personalizar" aria-label="Personalizar" aria-current={settingsActive ? "page" : undefined} onClick={onCustomize} className={`app-nav-link app-mobile-settings ${settingsActive ? "is-active" : ""}`}><NavIcon name="settings" /><span>Perfil</span></button></nav>
  </>;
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
  const hash = useHash();
  const tab = tabOf(hash);

  useEffect(() => {
    if (editing || !configured) window.scrollTo({ top: 0, behavior: "auto" });
  }, [editing, configured]);

  // Trocou de aba: volta ao topo. Veio de um link para uma seção: rola até ela.
  useEffect(() => {
    if (!hash || TABS.some((t) => t.id === hash)) {
      window.scrollTo({ top: 0 });
      return;
    }
    const t = setTimeout(() => document.getElementById(hash)?.scrollIntoView({ behavior: "smooth" }), 350);
    return () => clearTimeout(t);
  }, [hash]);

  // Recoloca o # na URL se o Next o tirou (para recarregar continuar na mesma aba)
  useEffect(() => {
    if (hash && window.location.hash.slice(1) !== hash) history.replaceState(null, "", `#${hash}`);
  });

  if (!authReady) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-muted">
        Carregando…
      </main>
    );
  }

  if (!user) return <CloudAuthScreen />;

  if (loadingData) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-2 text-sm text-muted">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-border border-t-accent" />
        Sincronizando com o banco…
      </main>
    );
  }

  if (syncError && !days.length && !summaries.length) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center">
        <div className="rounded-3xl border border-border bg-card p-6">
          <p className="text-sm text-red-600 dark:text-red-400">{syncError}</p>
          <button onClick={signOut} className="mt-4 rounded-full border border-border px-4 py-2 text-sm">
            Sair
          </button>
        </div>
      </main>
    );
  }

  return (
    <PreferencesContext.Provider value={preferences}>
    <GithubProvider enabled={preferences.github}>
    <OverlayProvider days={all.days} today={today}>
      <ScrollProgress />
      <div className="app-shell">
      {(tab !== "hoje" || editing || !configured) && <AppNavigation tab={tab} onCustomize={() => setEditing(true)} onSignOut={signOut} onNavigate={() => setEditing(false)} settingsActive={editing || !configured} />}
      <main className="app-main">
      {(editing || !configured) ? (
        <SettingsPage initial={preferences} firstRun={!configured} onClose={() => setEditing(false)} />
      ) : <>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.3, ease: EASE }}
        >
          {tab === "hoje" && <HomeDashboard data={all} onCustomize={() => setEditing(true)} onSignOut={signOut} />}
          {tab === "mes" && <MonthTab all={all} days={all.days} extras={extras} summaries={summaries} />}
          {tab === "ano" && <YearTab days={all.days} extras={extras} today={today} />}
          {tab === "habitos" && (
            <div className="mx-auto max-w-6xl px-4 md:px-8">
              <HabitManager preferences={preferences} />
              {activeHabits(preferences).map(h => h.id).map((k) => (
                <HabitSection key={k} k={k} stats={all.habits[k]} data={all} />
              ))}
              {preferences.github && <CommitsSection today={today} loggedDates={loggedDates} />}
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      <footer className="py-16 text-center text-sm text-faint">
        Sincronizado com Firebase Firestore · {days.length} dias e {summaries.length} resumos salvos na nuvem
      </footer>
      <Fab logged={all.loggedToday} />
      </>}
      </main>
      </div>
    </OverlayProvider>
    </GithubProvider>
    </PreferencesContext.Provider>
  );
}
