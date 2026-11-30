"use client";

import { useState } from "react";
import { sendCommand } from "@/lib/data";
import type { CommandName } from "@/lib/types";

export function CommandButton({
  command,
  portfolioId = null,
  label,
  tone = "neutral",
}: {
  command: CommandName;
  portfolioId?: string | null;
  label: string;
  tone?: "neutral" | "danger";
}) {
  const [status, setStatus] = useState<{ busy: boolean; message: string | null; error: boolean }>({
    busy: false,
    message: null,
    error: false,
  });

  async function run() {
    setStatus({ busy: true, message: null, error: false });
    try {
      await sendCommand(command, portfolioId);
      setStatus({ busy: false, message: "Demande envoyée, appliquée sous 5 s.", error: false });
    } catch (e) {
      setStatus({ busy: false, message: e instanceof Error ? e.message : "Échec.", error: true });
    }
  }

  const style =
    tone === "danger"
      ? "border-red-300 text-red-700 hover:bg-red-50 dark:border-red-500/40 dark:text-red-400 dark:hover:bg-red-500/10"
      : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800";

  return (
    <span className="inline-flex flex-col gap-1">
      <button
        onClick={() => void run()}
        disabled={status.busy}
        className={`rounded-md border px-3 py-1.5 text-sm disabled:opacity-50 ${style}`}
      >
        {status.busy ? "Envoi…" : label}
      </button>
      {status.message ? (
        <span className={`text-xs ${status.error ? "text-red-600 dark:text-red-400" : "text-zinc-500"}`}>{status.message}</span>
      ) : null}
    </span>
  );
}
