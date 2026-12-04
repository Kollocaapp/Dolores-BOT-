"use client";

import { useEffect, useRef, useState } from "react";
import { startPolling } from "./poller";

export type DataState<T> = {
  data: T | undefined;
  error: string | undefined;
  loading: boolean;
  updatedAt: Date | undefined;
};

/** Charge des données puis les rafraîchit périodiquement (30 s par défaut). */
export function useData<T>(loader: () => Promise<T>, refreshMs = 30_000): DataState<T> {
  const [state, setState] = useState<DataState<T>>({
    data: undefined,
    error: undefined,
    loading: true,
    updatedAt: undefined,
  });
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    let alive = true;
    const run = async () => {
      try {
        const data = await loaderRef.current();
        if (alive) setState({ data, error: undefined, loading: false, updatedAt: new Date() });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Erreur inattendue.";
        if (alive) setState((s) => ({ ...s, error: message, loading: false }));
      }
    };
    // En pause quand l'onglet est caché, rechargé dès qu'il redevient visible.
    const stop = startPolling(run, refreshMs);
    return () => {
      alive = false;
      stop();
    };
  }, [refreshMs]);

  return state;
}
