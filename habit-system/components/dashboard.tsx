"use client";

import { Onboarding } from "./onboarding";
import { CloudAuthScreen, FirstTimeImportCard } from "./cloud-panels";
import { CloudDataProvider, useCloud } from "./firebase-provider";
import { PreferencesContext } from "./preferences-context";
import { activeHabits, type Preferences } from "@/lib/preferences";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { buildDashboard, computeExtras, type DayLite, type Report, type SummaryLite } from "@/lib/dashboard";
import { CommitsSection, GithubProvider } from "./commits";
import { OverlayProvider } from "./overlays";
import { Achievements, Backstage, Fab, HabitSection, Journal } from "./sections";
import { MonthTab, TodayTab, YearTab } from "./tabs";
import { EASE, ScrollProgress } from "./ui";

const TABS = [
  { id: "hoje", label: "Hoje" },
  { id: "mes", label: "Mês" },
  { id: "ano", label: "Ano" },
  { id: "habitos", label: "Hábitos" },
  { id: "conquistas", label: "Conquistas" },
  { id: "diario", label: "Diário" },
  { id: "dados", label: "Dados" },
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
  bastidores: "dados",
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

export default function DashboardView({
  days,
  summaries,
  report,
  today,
}: {
  settings: { preferences: Preferences; configured: boolean };
  days: DayLite[];
  summaries: SummaryLite[];
  report: Report;
  today: string;
}) {
  return (
    <CloudDataProvider seedDays={days} seedSummaries={summaries} seedReport={report}>
      <DashboardShell today={today} />
    </CloudDataProvider>
  );
}

function DashboardShell({ today }: { today: string }) {
  const { user, authReady, loadingData, days, summaries, preferences, configured, report, signOut, syncError } = useCloud();
  const [editing, setEditing] = useState(false);
  const [skipSeed, setSkipSeed] = useState(false);
  const extras = useMemo(() => computeExtras(days, summaries), [days, summaries]);
  const all = useMemo(() => buildDashboard(days, extras, today, preferences), [days, extras, today, preferences]);
  const loggedDates = useMemo(() => new Set(days.map((d) => d.date)), [days]);
  const hash = useHash();
  const tab = tabOf(hash);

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

  if (!configured && days.length === 0 && summaries.length === 0 && !skipSeed) {
    return <FirstTimeImportCard onStartEmpty={() => setSkipSeed(true)} />;
  }

  if (!configured || editing) {
    return (
      <Onboarding
        key={configured ? "edit" : "first"}
        initial={preferences}
        editing={configured}
        onClose={() => setEditing(false)}
      />
    );
  }

  return (
    <PreferencesContext.Provider value={preferences}>
    <GithubProvider enabled={preferences.github}>
    <OverlayProvider days={all.days} today={today}>
      <ScrollProgress />
      <nav className="sticky top-0 z-40 border-b border-border bg-background/75 backdrop-blur-xl">
        <div className="no-scrollbar mx-auto flex max-w-6xl items-center gap-4 overflow-x-auto px-4 py-3 md:px-8">
          <a href="#hoje" className="shrink-0 font-semibold tracking-tight">
            16 <span className="text-accent">→</span> 18
          </a>
          <button onClick={() => setEditing(true)} className="shrink-0 rounded-full border border-border px-3 py-1.5 text-sm text-muted">Personalizar</button>
          <div className="flex flex-1 gap-1">
            {TABS.map((t) => (
              <a
                key={t.id}
                href={`#${t.id}`}
                aria-current={tab === t.id ? "page" : undefined}
                className="relative shrink-0 rounded-full px-3.5 py-1.5 text-sm transition-colors md:px-4"
                style={{ color: tab === t.id ? "var(--accent-ink)" : "var(--muted)" }}
              >
                {tab === t.id && (
                  <motion.span layoutId="tab-pill" className="absolute inset-0 rounded-full bg-accent" transition={{ type: "spring", stiffness: 420, damping: 34 }} />
                )}
                <span className="relative">{t.label}</span>
              </a>
            ))}
          </div>
          <button onClick={signOut} className="shrink-0 rounded-full border border-border px-3 py-1.5 text-xs text-muted hover:text-foreground">
            Sair
          </button>
        </div>
      </nav>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.3, ease: EASE }}
        >
          {tab === "hoje" && <TodayTab all={all} />}
          {tab === "mes" && <MonthTab all={all} days={all.days} extras={extras} summaries={summaries} />}
          {tab === "ano" && <YearTab days={all.days} extras={extras} today={today} />}
          {tab !== "hoje" && tab !== "mes" && tab !== "ano" && (
            <main className="mx-auto max-w-6xl px-4 md:px-8">
              {tab === "habitos" && (
                <>
                  {activeHabits(preferences).map(h => h.id).map((k) => (
                    <HabitSection key={k} k={k} stats={all.habits[k]} data={all} />
                  ))}
                  {preferences.github && <CommitsSection today={today} loggedDates={loggedDates} />}
                </>
              )}
              {tab === "conquistas" && <Achievements data={all} />}
              {tab === "diario" && <Journal data={all} />}
              {tab === "dados" && <Backstage data={all} report={report} summaries={summaries} />}
            </main>
          )}
        </motion.div>
      </AnimatePresence>

      <footer className="py-16 text-center text-sm text-faint">
        Sincronizado com Firebase Firestore · {days.length} dias e {summaries.length} resumos salvos na nuvem
      </footer>
      <Fab logged={all.loggedToday} />
    </OverlayProvider>
    </GithubProvider>
    </PreferencesContext.Provider>
  );
}
