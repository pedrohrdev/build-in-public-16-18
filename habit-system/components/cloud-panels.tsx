"use client";

import { motion } from "motion/react";
import { useRef, useState, type ChangeEvent } from "react";
import { parseExportJson, parseMarkdownEntry } from "@/lib/log-parser";
import { DEFAULT_PREFERENCES } from "@/lib/preferences";
import { brDate } from "@/lib/format";
import type { DayLite, SummaryLite } from "@/lib/dashboard";
import { useCloud } from "./firebase-provider";
import { Card, EASE } from "./ui";

export function CloudAuthScreen() {
  const { signIn, syncError, seedDays, seedSummaries } = useCloud();
  const [busy, setBusy] = useState(false);

  const handleLogin = async () => {
    setBusy(true);
    try {
      await signIn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-12">
      <div className="pointer-events-none absolute inset-0 -z-10 opacity-60">
        <div className="absolute top-[10%] left-[-5%] h-[42vw] w-[42vw] rounded-full bg-[var(--prog)] opacity-25 blur-[110px]" />
        <div className="absolute top-[35%] right-[5%] h-[36vw] w-[36vw] rounded-full bg-[var(--accent)] opacity-25 blur-[110px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: EASE }}
        className="w-full max-w-md rounded-3xl border border-border bg-card/85 p-8 text-center backdrop-blur-xl"
      >
        <div className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-card-2 px-3 py-1 text-xs text-muted">
          <span className="h-2 w-2 rounded-full bg-accent" />
          16 → 18 · Banco em nuvem
        </div>

        <h1 className="text-4xl font-semibold tracking-tight">Seus hábitos, sempre salvos</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Entre com sua conta Google para sincronizar seus registros no Firebase Firestore com segurança.
          {seedDays.length > 0 && (
            <>
              {" "}
              Encontrados <b className="text-foreground">{seedDays.length} dias</b> e{" "}
              <b className="text-foreground">{seedSummaries.length} resumos</b> prontos para importar.
            </>
          )}
        </p>

        <button
          onClick={handleLogin}
          disabled={busy}
          className="mt-8 flex w-full items-center justify-center gap-2 rounded-full bg-accent px-6 py-3.5 text-sm font-medium text-accent-ink transition hover:opacity-95 disabled:opacity-60"
        >
          {busy ? "Conectando…" : "Entrar com Google"}
        </button>

        {syncError && <p className="mt-4 text-sm text-red-600 dark:text-red-400">{syncError}</p>}
      </motion.div>
    </main>
  );
}

export function FirstTimeImportCard({ onStartEmpty }: { onStartEmpty: () => void }) {
  const { seedDays, seedSummaries, importData, user, signOut } = useCloud();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState("");

  const handleImport = async () => {
    setError("");
    const initialName = user?.displayName?.split(" ")[0] || "Pedro Rossi";
    try {
      await importData(
        seedDays,
        seedSummaries,
        false,
        (done, total) => setProgress({ done, total }),
        { ...DEFAULT_PREFERENCES, name: initialName, github: true },
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao importar os dados.");
      setProgress(null);
    }
  };

  const first = seedDays[0]?.date;
  const last = seedDays[seedDays.length - 1]?.date;

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-4 py-12">
      <div className="w-full rounded-3xl border border-border bg-card p-6 md:p-8">
        <div className="mb-4 flex items-center justify-between text-xs text-muted">
          <span>Conectado como {user?.email}</span>
          <button onClick={signOut} className="underline hover:text-foreground">Sair</button>
        </div>

        <h1 className="text-3xl font-semibold tracking-tight">Migrar seu histórico para o banco</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Seu banco Firestore está pronto e vazio. Encontramos{" "}
          <b className="text-foreground">{seedDays.length} dias</b> e{" "}
          <b className="text-foreground">{seedSummaries.length} resumos mensais</b>{" "}
          {first && last && (
            <>
              ({brDate(first)} até {brDate(last)})
            </>
          )}{" "}
          nos arquivos deste repositório.
        </p>

        {progress ? (
          <div className="mt-6 space-y-2">
            <div className="flex justify-between text-xs text-muted tabular-nums">
              <span>Salvando registros no Firestore…</span>
              <span>
                {progress.done}/{progress.total}
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-[var(--empty)]">
              <div
                className="h-full rounded-full bg-accent transition-all duration-200"
                style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            {seedDays.length > 0 && (
              <button
                onClick={handleImport}
                className="flex-1 rounded-full bg-accent px-5 py-3 text-sm font-medium text-accent-ink transition hover:opacity-95"
              >
                Importar meus {seedDays.length} dias agora
              </button>
            )}
            <button
              onClick={onStartEmpty}
              className="rounded-full border border-border px-5 py-3 text-sm text-muted transition hover:border-accent hover:text-foreground"
            >
              Começar do zero
            </button>
          </div>
        )}

        <p className="mt-5 text-xs text-faint">
          Depois você também pode enviar registros mais recentes da sua máquina (.md ou export.json) na aba <b>Dados</b>.
        </p>

        {error && <p className="mt-4 text-sm text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </main>
  );
}

export function LocalImportPanel() {
  const { days, summaries, seedDays, seedSummaries, importData, exportBackup } = useCloud();
  const fileRef = useRef<HTMLInputElement>(null);
  const [staged, setStaged] = useState<{ days: DayLite[]; summaries: SummaryLite[]; source: string } | null>(null);
  const [overwrite, setOverwrite] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const existingDates = new Set(days.map((d) => d.date));
  const existingKeys = new Set(summaries.map((s) => s.key));

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || !list.length) return;
    setMessage(null);
    try {
      const files = Array.from(list);
      const jsonFile = files.find((f) => f.name.endsWith(".json"));
      if (jsonFile) {
        const text = await jsonFile.text();
        const parsed = parseExportJson(text);
        setStaged({ days: parsed.days, summaries: parsed.summaries, source: jsonFile.name });
      } else {
        const mdFiles = files.filter((f) => f.name.endsWith(".md"));
        const entries = await Promise.all(
          mdFiles.map(async (f) => ({
            name: f.name,
            relPath: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
            raw: await f.text(),
          })),
        );
        const parsed = parseMarkdownEntry(entries);
        setStaged({
          days: parsed.days,
          summaries: parsed.summaries,
          source: `${mdFiles.length} arquivo(s) .md`,
        });
      }
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Não foi possível ler os arquivos." });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const commitImport = async (targetDays: DayLite[], targetSummaries: SummaryLite[], forceOverwrite: boolean) => {
    setMessage(null);
    try {
      const res = await importData(targetDays, targetSummaries, forceOverwrite, (done, total) =>
        setProgress({ done, total }),
      );
      setStaged(null);
      setProgress(null);
      setMessage({
        ok: true,
        text: `Sincronizado: ${res.createdDays} novo(s), ${res.updatedDays} atualizado(s), ${res.createdSummaries + res.updatedSummaries} resumo(s).`,
      });
    } catch (err) {
      setProgress(null);
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Erro ao salvar no banco." });
    }
  };

  const stagedNewDays = staged ? staged.days.filter((d) => !existingDates.has(d.date)).length : 0;
  const stagedDupDays = staged ? staged.days.length - stagedNewDays : 0;
  const stagedNewSum = staged ? staged.summaries.filter((s) => !existingKeys.has(s.key)).length : 0;
  const missingRepoDays = seedDays.filter((d) => !existingDates.has(d.date)).length;
  const missingRepoSums = seedSummaries.filter((s) => !existingKeys.has(s.key)).length;

  return (
    <Card className="mt-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <div className="text-lg font-medium">Sincronizar e importar registros</div>
          <p className="mt-1 text-sm text-muted">
            Envie seus arquivos <code className="rounded bg-card-2 px-1 text-xs">.md</code> mais recentes (ex.: de novembro e dezembro)
            ou o <code className="rounded bg-card-2 px-1 text-xs">data/export.json</code> gerado com{" "}
            <code className="rounded bg-card-2 px-1 text-xs">npm run relatorio</code>.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".md,.json"
            onChange={onFiles}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-ink transition hover:opacity-95"
          >
            Selecionar .md ou .json
          </button>
          <button
            type="button"
            onClick={exportBackup}
            className="rounded-full border border-border px-4 py-2 text-sm text-muted transition hover:border-accent hover:text-foreground"
          >
            Exportar backup JSON
          </button>
        </div>
      </div>

      {(missingRepoDays > 0 || missingRepoSums > 0) && !staged && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card-2 px-4 py-3 text-sm">
          <span className="text-muted">
            Há <b className="text-foreground">{missingRepoDays} dias</b> e{" "}
            <b className="text-foreground">{missingRepoSums} resumos</b> do repositório ainda fora do banco.
          </span>
          <button
            type="button"
            onClick={() => void commitImport(seedDays, seedSummaries, false)}
            disabled={!!progress}
            className="rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium hover:border-accent"
          >
            Importar faltantes
          </button>
        </div>
      )}

      {staged && (
        <div className="mt-4 space-y-3 rounded-2xl border border-border bg-card-2 p-4 text-sm">
          <div>
            <b>{staged.source}</b>: {stagedNewDays} dia(s) novo(s), {stagedDupDays} já existente(s), {stagedNewSum} resumo(s) novo(s).
          </div>
          {stagedDupDays > 0 && (
            <label className="flex items-center gap-2 text-xs text-muted">
              <input
                type="checkbox"
                checked={overwrite}
                onChange={(e) => setOverwrite(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Atualizar dias que já existem no banco
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!!progress}
              onClick={() => void commitImport(staged.days, staged.summaries, overwrite)}
              className="rounded-full bg-accent px-4 py-2 text-xs font-medium text-accent-ink disabled:opacity-50"
            >
              {progress ? `Salvando ${progress.done}/${progress.total}…` : "Confirmar importação"}
            </button>
            <button
              type="button"
              disabled={!!progress}
              onClick={() => setStaged(null)}
              className="rounded-full border border-border px-4 py-2 text-xs text-muted"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {progress && !staged && (
        <div className="mt-4 space-y-1.5">
          <div className="flex justify-between text-xs text-muted tabular-nums">
            <span>Sincronizando…</span>
            <span>
              {progress.done}/{progress.total}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--empty)]">
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
            />
          </div>
        </div>
      )}

      {message && (
        <p className={`mt-4 text-sm ${message.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
          {message.ok ? "✓ " : ""}
          {message.text}
        </p>
      )}
    </Card>
  );
}
