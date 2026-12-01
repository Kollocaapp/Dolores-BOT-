"use client";

import { useId, useState } from "react";
import { GLOSSARY, type GlossaryKey } from "@/lib/explain";

/** Petit ⓘ : un appui ouvre une explication en français simple. */
export function Info({ term, text }: { term?: GlossaryKey; text?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const content = text ?? (term ? GLOSSARY[term] : "");
  return (
    <span className="relative inline-block align-middle">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label="Explication"
        onClick={() => setOpen((v) => !v)}
        className="ml-1 inline-flex h-4 w-4 items-center justify-center rounded-full border border-slate-500/50 text-[10px] leading-none text-slate-400 hover:border-cyan-400 hover:text-cyan-300"
      >
        i
      </button>
      {open ? (
        <span
          id={id}
          role="note"
          className="nx-in absolute left-1/2 z-30 mt-2 w-64 max-w-[80vw] -translate-x-1/2 rounded-lg border border-white/10 bg-slate-900/95 p-3 text-left text-xs font-normal leading-relaxed text-slate-200 shadow-xl backdrop-blur"
        >
          {content}
        </span>
      ) : null}
    </span>
  );
}
