"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { useCloud } from "./firebase-provider";
import { Card, EASE } from "./ui";

export function CloudAuthScreen() {
  const { signIn, syncError } = useCloud();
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
          Entre com sua conta Google para acompanhar e salvar seus registros direto no Firebase Firestore.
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

export function BackupPanel() {
  const { days, summaries, exportBackup } = useCloud();
  return (
    <Card className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-xl">
          <div className="text-lg font-medium">Backup dos seus dados</div>
          <p className="mt-1 text-sm text-muted">
            Baixe uma cópia em JSON com seus {days.length} dias, {summaries.length} resumos mensais e preferências salvas no banco.
          </p>
        </div>
        <button
          type="button"
          onClick={exportBackup}
          className="rounded-full border border-border px-4 py-2 text-sm text-muted transition hover:border-accent hover:text-foreground"
        >
          Exportar backup JSON
        </button>
      </div>
    </Card>
  );
}
