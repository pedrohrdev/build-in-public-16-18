"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { useCloud } from "./firebase-provider";
import { EASE } from "./ui";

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
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#0d1b2a] px-4 py-12 text-foreground">
      <div className="pointer-events-none absolute inset-0 -z-10 opacity-50">
        <div className="absolute top-[8%] left-[-8%] h-[42vw] w-[42vw] rounded-full bg-[#3a6fa8] opacity-20 blur-[120px]" />
        <div className="absolute right-[-6%] bottom-[5%] h-[36vw] w-[36vw] rounded-full bg-[#91b9e6] opacity-15 blur-[120px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: EASE }}
        className="evoluo-card w-full max-w-md p-8 text-center"
      >
        <div className="mx-auto mb-6 flex w-fit items-center gap-3">
          <img
            src="/assets/aistudio/Logo_moderno_de_crescimento_ascendente_46baf991.png"
            alt="Logo do Evoluo"
            className="h-11 w-11 rounded-[13px] object-cover shadow-md"
          />
          <b className="text-2xl font-bold tracking-[-0.055em] text-[#f1f4f8]">evoluo.</b>
        </div>

        <h1 className="text-3xl font-bold tracking-[-0.03em] text-[#f1f4f8]">Seus hábitos, sempre salvos</h1>
        <p className="mt-3 text-sm leading-relaxed text-[#bac5d2]">
          Entre com sua conta Google para acompanhar e salvar seus registros direto no Firebase Firestore.
        </p>

        <button
          onClick={handleLogin}
          disabled={busy}
          className="mt-8 flex w-full items-center justify-center gap-2 rounded-full bg-accent px-6 py-3.5 text-sm font-semibold text-accent-ink transition hover:brightness-105 disabled:opacity-60"
        >
          {busy ? "Conectando…" : "Entrar com Google"}
        </button>

        {syncError && <p className="mt-4 text-sm text-[#e5968e]">{syncError}</p>}
      </motion.div>
    </main>
  );
}

export function BackupPanel() {
  const { days, summaries, exportBackup } = useCloud();
  return (
    <div className="mt-4 rounded-2xl border border-border bg-[#102030] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-xl">
          <div className="text-sm font-semibold text-[#f0f3f7]">Backup dos seus dados</div>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Baixe uma cópia em JSON com seus {days.length} dias, {summaries.length} resumos mensais e preferências salvas no banco.
          </p>
        </div>
        <button
          type="button"
          onClick={exportBackup}
          className="rounded-full bg-[#33465d] px-4 py-2 text-xs font-medium text-[#f4f6f9] transition hover:bg-[#425a75] whitespace-nowrap"
        >
          Exportar backup JSON
        </button>
      </div>
    </div>
  );
}
