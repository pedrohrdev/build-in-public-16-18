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
    <section className="settings-page mx-auto w-full max-w-4xl pb-12 pt-2">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div>
          <p className="mb-1.5 text-xs font-medium tracking-[0.06em] text-muted">Conta e preferências</p>
          <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold tracking-[-0.03em] text-[#f1f4f8] outline-none md:text-4xl">
            Personalizar
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#bac5d2]">
            Ajuste como o Evoluo se apresenta e quais informações ele mostra.
          </p>
        </div>
        {!firstRun && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#33465d] px-4 py-2 text-sm font-medium text-[#f4f6f9] transition hover:bg-[#425a75] whitespace-nowrap"
          >
            Voltar ao painel
          </button>
        )}
      </header>

      <form onSubmit={handleSubmit} className="space-y-6">
        <section aria-labelledby="settings-profile-title" className="evoluo-panel-card p-5 sm:p-6">
          <div className="mb-4">
            <h2 id="settings-profile-title" className="text-lg font-bold tracking-[-0.02em] text-[#f0f3f7]">Perfil</h2>
            <p className="mt-1 text-sm text-[#bac5d2]">Informações que aparecem no seu painel.</p>
          </div>
          <div className="divide-y divide-border border-t border-border">
            <label className="grid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(220px,360px)] sm:items-center sm:gap-8">
              <span>
                <strong className="block text-sm font-medium text-[#f0f3f7]">Nome de exibição</strong>
                <small className="mt-1 block text-xs text-muted">Usado para personalizar a mensagem inicial.</small>
              </span>
              <input
                className={input}
                maxLength={60}
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                autoComplete="given-name"
                placeholder="Seu nome"
              />
            </label>
            <div className="grid gap-3 pt-4 sm:grid-cols-[minmax(0,1fr)_minmax(220px,360px)] sm:items-center sm:gap-8">
              <div>
                <strong className="block text-sm font-medium text-[#f0f3f7]">Atividade do GitHub</strong>
                <small className="mt-1 block text-xs text-muted">Mostra commits e atividade do perfil já configurado para o Evoluo.</small>
              </div>
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 rounded-xl border border-border bg-[#102030] px-3.5 py-2.5 text-sm text-foreground">
                <span>{draft.github ? "Mostrar atividade" : "Ocultar atividade"}</span>
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--accent)]"
                  checked={draft.github}
                  onChange={(event) => setDraft({ ...draft, github: event.target.checked })}
                />
              </label>
            </div>
          </div>
        </section>

        <section aria-labelledby="settings-appearance-title" className="evoluo-panel-card p-5 sm:p-6">
          <div className="mb-4">
            <h2 id="settings-appearance-title" className="text-lg font-bold tracking-[-0.02em] text-[#f0f3f7]">Aparência</h2>
            <p className="mt-1 text-sm text-[#bac5d2]">Visual unificado em todo o Evoluo.</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="flex h-10 w-10 overflow-hidden rounded-xl border border-border">
                <span className="h-full w-1/3 bg-white" />
                <span className="h-full w-2/3 bg-[#0d1b2a]" />
              </span>
              <span>
                <strong className="block text-sm font-medium text-[#f0f3f7]">Evoluo Navy</strong>
                <small className="mt-1 block text-xs text-muted">Navegação clara com painel azul-marinho em todas as abas.</small>
              </span>
            </div>
            <span className="text-xs font-medium text-[#69d6a0]">Ativo</span>
          </div>
        </section>

        <section aria-labelledby="settings-preferences-title" className="evoluo-panel-card p-5 sm:p-6">
          <div className="mb-4">
            <h2 id="settings-preferences-title" className="text-lg font-bold tracking-[-0.02em] text-[#f0f3f7]">Preferências</h2>
            <p className="mt-1 text-sm text-[#bac5d2]">Sincronização e uma cópia dos seus dados.</p>
          </div>
          <div className="border-t border-border pt-4">
            <div className="mb-4 flex items-center justify-between gap-4">
              <span>
                <strong className="block text-sm font-medium text-[#f0f3f7]">Sincronização na nuvem</strong>
                <small className="mt-1 block text-xs text-muted">Registros e preferências são salvos na sua conta.</small>
              </span>
              <span className={`shrink-0 text-xs font-medium ${syncError ? "text-amber-300" : "text-[#69d6a0]"}`}>
                {syncError ? "Verificar conexão" : "Ativa"}
              </span>
            </div>
            {syncError && <p className="mb-4 text-xs text-amber-300">{syncError}</p>}
            <BackupPanel />
          </div>
        </section>

        {(error || saved) && (
          <p role={error ? "alert" : "status"} className={`text-sm ${error ? "text-[#e5968e]" : "text-[#69d6a0]"}`}>
            {error || "Preferências salvas."}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          {!firstRun && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-border px-5 py-2.5 text-sm font-medium text-muted transition hover:border-accent/40 hover:text-foreground whitespace-nowrap"
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            disabled={pending}
            className="rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-accent-ink transition hover:brightness-105 disabled:cursor-wait disabled:opacity-60 whitespace-nowrap"
          >
            {pending ? "Salvando…" : firstRun ? "Salvar e abrir o Evoluo" : "Salvar alterações"}
          </button>
        </div>
      </form>
    </section>
  );
}
