"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

const input =
  "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:focus:border-zinc-300";
const button =
  "w-full rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <p className="text-xs font-semibold tracking-widest text-zinc-500">NEXUS · SIMULATION</p>
        <h1 className="mt-1 mb-5 text-lg font-semibold">{title}</h1>
        {children}
      </div>
    </main>
  );
}

function Problem({ message }: { message: string | null }) {
  return message ? <p className="mb-3 text-sm text-red-600 dark:text-red-400">{message}</p> : null;
}

function CodeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="mb-4 block text-sm">
      Code à 6 chiffres
      <input
        className={`${input} text-center text-lg tracking-[0.4em]`}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      />
    </label>
  );
}

function SignIn() {
  const { refresh } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    const { error } = await supabase().auth.signInWithPassword({ email, password });
    setBusy(false);
    // Message volontairement générique : ne révèle pas si l'adresse existe.
    if (error) setProblem("Adresse ou mot de passe incorrect.");
    else await refresh();
  }

  return (
    <Panel title="Connexion">
      <form onSubmit={submit}>
        <Problem message={problem} />
        <label className="mb-3 block text-sm">
          Adresse e-mail
          <input className={input} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="mb-4 block text-sm">
          Mot de passe
          <input
            className={input}
            type="password"
            autoComplete="current-password"
            minLength={12}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button className={button} disabled={busy}>
          {busy ? "Connexion…" : "Se connecter"}
        </button>
      </form>
    </Panel>
  );
}

function Enroll() {
  const { refresh, signOut } = useAuth();
  const [factor, setFactor] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // évite un double enrôlement en développement
    started.current = true;
    void (async () => {
      const sb = supabase();
      // Supprime les tentatives inachevées, sinon Supabase refuse un nouvel enrôlement.
      const { data: existing } = await sb.auth.mfa.listFactors();
      for (const f of existing?.all ?? []) {
        if (f.status === "unverified") await sb.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error } = await sb.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `NEXUS ${new Date().toISOString().slice(0, 16)}`,
      });
      if (error || !data) setProblem("Impossible de préparer la 2FA. Réessaie dans un instant.");
      else setFactor({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    })();
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!factor) return;
    setBusy(true);
    setProblem(null);
    const { error } = await supabase().auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    setBusy(false);
    if (error) setProblem("Code incorrect ou expiré. Utilise le code affiché maintenant.");
    else await refresh();
  }

  return (
    <Panel title="Activer la 2FA (obligatoire)">
      <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
        Scanne ce QR code avec une application d&apos;authentification (Aegis, Google Authenticator,
        1Password…), puis saisis le code affiché.
      </p>
      <Problem message={problem} />
      {factor ? (
        <form onSubmit={submit}>
          {/* eslint-disable-next-line @next/next/no-img-element -- image SVG fournie par Supabase */}
          <img src={factor.qr} alt="QR code d'activation de la 2FA" className="mx-auto mb-3 h-44 w-44 rounded bg-white p-2" />
          <p className="mb-4 break-all text-center text-xs text-zinc-500">
            Clé manuelle : <code>{factor.secret}</code>
          </p>
          <CodeField value={code} onChange={setCode} />
          <button className={button} disabled={busy || code.length !== 6}>
            {busy ? "Vérification…" : "Activer"}
          </button>
        </form>
      ) : (
        !problem && <p className="text-sm text-zinc-500">Préparation…</p>
      )}
      <button className="mt-4 w-full text-sm text-zinc-500 underline" onClick={() => void signOut()}>
        Se déconnecter
      </button>
    </Panel>
  );
}

function Challenge({ factorId }: { factorId: string }) {
  const { refresh, signOut } = useAuth();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    const { error } = await supabase().auth.mfa.challengeAndVerify({ factorId, code });
    setBusy(false);
    if (error) setProblem("Code incorrect ou expiré.");
    else await refresh();
  }

  return (
    <Panel title="Vérification en deux étapes">
      <form onSubmit={submit}>
        <Problem message={problem} />
        <CodeField value={code} onChange={setCode} />
        <button className={button} disabled={busy || code.length !== 6}>
          {busy ? "Vérification…" : "Valider"}
        </button>
      </form>
      <button className="mt-4 w-full text-sm text-zinc-500 underline" onClick={() => void signOut()}>
        Se déconnecter
      </button>
    </Panel>
  );
}

/** Affiche les écrans de connexion tant que la 2FA n'est pas validée. */
export function AuthGate({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  switch (state.status) {
    case "loading":
      return <Panel title="Chargement…">{null}</Panel>;
    case "error":
      return (
        <Panel title="Panel indisponible">
          <Problem message={state.message} />
        </Panel>
      );
    case "signed-out":
      return <SignIn />;
    case "enroll":
      return <Enroll />;
    case "challenge":
      return <Challenge factorId={state.factorId} />;
    case "ready":
      return <>{children}</>;
  }
}
