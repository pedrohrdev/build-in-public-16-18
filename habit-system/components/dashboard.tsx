"use client";

import { CloudAuthScreen } from "./cloud-panels";
import { CloudDataProvider, useCloud } from "./firebase-provider";
import { PreferencesContext } from "./preferences-context";
import { activeHabits } from "@/lib/preferences";
import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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

function tabOf(hash: string): TabId {
  if (TABS.some((t) => t.id === hash)) return hash as TabId;
  return SECTION_TAB[hash] ?? "hoje";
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
  onCustomize,
  onNavigate,
  settingsActive,
}: {
  tab: TabId;
  onCustomize: () => void;
  onNavigate: () => void;
  settingsActive: boolean;
}) {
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
                <span className="evoluo-nav-icon">
                  <EvoluoNavIcon name={item.glyph} />
                </span>
                {item.label}
              </a>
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
  const hash = useHash();
  const tab = tabOf(hash);
  const settingsActive = editing || !configured;

  useEffect(() => {
    if (settingsActive) {
      mainRef.current?.scrollTo({ top: 0, behavior: "auto" });
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [settingsActive]);

  // Trocou de aba: volta ao topo. Veio de um link para uma seção: rola até ela.
  useEffect(() => {
    if (!hash || TABS.some((t) => t.id === hash)) {
      mainRef.current?.scrollTo({ top: 0 });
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
                      key={tab}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.25, ease: EASE }}
                    >
                      {tab === "hoje" && <HomeDashboard data={all} />}
                      {tab === "mes" && <MonthTab all={all} days={all.days} extras={extras} summaries={summaries} />}
                      {tab === "ano" && <YearTab days={all.days} extras={extras} today={today} />}
                      {tab === "habitos" && (
                        <div className="space-y-2 pt-2">
                          <header className="evoluo-header">
                            <div>
                              <h1>Hábitos</h1>
                              <p>Gerencie o que você acompanha e veja a evolução detalhada de cada área.</p>
                            </div>
                          </header>
                          <HabitManager
                            key={preferences.habits.map((h) => `${h.id}:${h.enabled}`).join("|")}
                            preferences={preferences}
                          />
                          {activeHabits(preferences).map((h) => (
                            <HabitSection key={h.id} k={h.id} stats={all.habits[h.id]} data={all} />
                          ))}
                          {preferences.github && <CommitsSection today={today} loggedDates={loggedDates} />}
                        </div>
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
