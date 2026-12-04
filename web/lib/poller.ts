// Rafraîchissement périodique économe : rien quand l'onglet est caché, jamais deux chargements
// en même temps. Les chiffres affichés ne changent pas : on évite seulement les requêtes que
// personne ne voit ou qui s'empilent derrière une réponse lente.

export type Visibility = {
  hidden(): boolean;
  /** Appelle `onChange` à chaque changement de visibilité ; retourne la fonction d'arrêt. */
  subscribe(onChange: () => void): () => void;
};

/** Visibilité de la page dans le navigateur (toujours visible hors navigateur). */
export function documentVisibility(): Visibility {
  if (typeof document === "undefined") return { hidden: () => false, subscribe: () => () => {} };
  return {
    hidden: () => document.visibilityState === "hidden",
    subscribe(onChange) {
      document.addEventListener("visibilitychange", onChange);
      return () => document.removeEventListener("visibilitychange", onChange);
    },
  };
}

/**
 * Lance `load` tout de suite, puis toutes les `everyMs` tant que la page est visible.
 * Au retour sur la page : rechargement immédiat, puis reprise du rythme. Retourne l'arrêt.
 */
export function startPolling(load: () => Promise<void>, everyMs: number, visibility: Visibility = documentVisibility()): () => void {
  let inFlight = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const run = () => {
    if (inFlight) return; // une réponse lente ne s'empile pas
    inFlight = true;
    const done = () => {
      inFlight = false;
    };
    load().then(done, done); // l'appelant gère ses erreurs ; ici, seulement libérer le tour
  };
  const start = () => {
    if (timer === undefined) timer = setInterval(run, everyMs);
  };
  const stop = () => {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  };
  const unsubscribe = visibility.subscribe(() => {
    if (visibility.hidden()) {
      stop();
    } else {
      run();
      start();
    }
  });

  run();
  if (!visibility.hidden()) start();
  return () => {
    stop();
    unsubscribe();
  };
}

/** Résultat d'un chargement gardé `ttlMs` : pour des données qui changent au plus une fois par heure. */
export function cached<T>(load: () => Promise<T>, ttlMs: number, now: () => number = Date.now): () => Promise<T> {
  let entry: { at: number; value: Promise<T> } | null = null;
  return () => {
    if (entry && now() - entry.at < ttlMs) return entry.value;
    const value = load();
    entry = { at: now(), value };
    value.catch(() => {
      if (entry?.value === value) entry = null; // un échec n'est jamais gardé en cache
    });
    return value;
  };
}
