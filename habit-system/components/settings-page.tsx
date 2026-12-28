"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { input } from "./overlays";
import { useCloud } from "./firebase-provider";
import type { Preferences } from "@/lib/preferences";
import { BackupPanel } from "./cloud-panels";

export function SettingsPage({
  initial,
  firstRun,
  onClose,
}: {
  initial: Preferences;
  firstRun: boolean;
  onClose: () => void;
}) {
  const { savePreferences, syncError } = useCloud();
  const [draft, setDraft] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setSaved(false);
    try {
      const result = await savePreferences({ ...draft, habits: initial.habits }, true);
      if (!result?.ok) {
        setError(result?.message ?? "Não foi possível salvar as preferências.");
        return;
      }
      setSaved(true);
      if (firstRun) onClose();
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="settings-page mx-auto w-full max-w-4xl px-4 pb-16 pt-9 md:px-8 md:pt-12">
      <header className="mb-9 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-7">
        <div>
          <p className="mb-2 text-sm text-muted">Conta e preferências</p>
          <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold tracking-tight outline-none md:text-4xl">Personalizar</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">Ajuste como o Evoluo se apresenta e quais informações ele mostra.</p>
        </div>
        {!firstRun && <button type="button" onClick={onClose} className="rounded-lg border border-border px-3.5 py-2 text-sm text-muted transition hover:border-accent/50 hover:text-foreground">Voltar ao painel</button>}
      </header>

      <form onSubmit={handleSubmit} className="space-y-9">
        <section aria-labelledby="settings-profile-title">
          <div className="mb-4">
            <h2 id="settings-profile-title" className="text-lg font-semibold">Perfil</h2>
            <p className="mt-1 text-sm text-muted">Informações que aparecem no seu painel.</p>
          </div>
          <div className="divide-y divide-border border-y border-border">
            <label className="grid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(220px,360px)] sm:items-center sm:gap-8">
              <span><strong className="block text-sm font-medium">Nome de exibição</strong><small className="mt-1 block text-xs text-muted">Usado para personalizar a mensagem inicial.</small></span>
              <input className={input} maxLength={60} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} autoComplete="given-name" placeholder="Seu nome" />
            </label>
            <div className="grid gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(220px,360px)] sm:items-center sm:gap-8">
              <div><strong className="block text-sm font-medium">Atividade do GitHub</strong><small className="mt-1 block text-xs text-muted">Mostra commits e atividade do perfil já configurado para o Evoluo.</small></div>
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm">
                <span>{draft.github ? "Mostrar atividade" : "Ocultar atividade"}</span>
                <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={draft.github} onChange={(event) => setDraft({ ...draft, github: event.target.checked })} />
              </label>
            </div>
          </div>
        </section>

        <section aria-labelledby="settings-appearance-title">
          <div className="mb-4">
            <h2 id="settings-appearance-title" className="text-lg font-semibold">Aparência</h2>
            <p className="mt-1 text-sm text-muted">O tema disponível atualmente no Evoluo.</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 border-y border-border py-4">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-[#08080c] text-[#aeb1ff]">◐</span>
              <span><strong className="block text-sm font-medium">Tema escuro</strong><small className="mt-1 block text-xs text-muted">Aparência padrão do Evoluo.</small></span>
            </div>
            <span className="rounded-full border border-border px-2.5 py-1 text-xs text-muted">Ativo</span>
          </div>
        </section>

        <section aria-labelledby="settings-preferences-title">
          <div className="mb-4">
            <h2 id="settings-preferences-title" className="text-lg font-semibold">Preferências</h2>
            <p className="mt-1 text-sm text-muted">Sincronização e uma cópia dos seus dados.</p>
          </div>
          <div className="border-y border-border py-4">
            <div className="mb-4 flex items-center justify-between gap-4">
              <span><strong className="block text-sm font-medium">Sincronização na nuvem</strong><small className="mt-1 block text-xs text-muted">Registros e preferências são salvos na sua conta.</small></span>
              <span className={`flex shrink-0 items-center gap-2 text-xs ${syncError ? "text-amber-300" : "text-emerald-400"}`}><span className={`h-1.5 w-1.5 rounded-full ${syncError ? "bg-amber-300" : "bg-emerald-400"}`} />{syncError ? "Verificar conexão" : "Ativa"}</span>
            </div>
            {syncError && <p className="mb-4 text-xs text-amber-300">{syncError}</p>}
            <BackupPanel />
          </div>
        </section>

        {(error || saved) && <p role={error ? "alert" : "status"} className={`text-sm ${error ? "text-red-400" : "text-emerald-400"}`}>{error || "Preferências salvas."}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-5">
          {!firstRun && <button type="button" onClick={onClose} className="rounded-lg border border-border px-4 py-2.5 text-sm text-muted transition hover:text-foreground">Cancelar</button>}
          <button type="submit" disabled={pending} className="rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60">{pending ? "Salvando…" : firstRun ? "Salvar e abrir o Evoluo" : "Salvar alterações"}</button>
        </div>
      </form>
    </section>
  );
}
