// Paires affichées par le panel. Même liste que NEXUS_PAIRS du moteur (3 maximum en V1).
// Réglable par NEXT_PUBLIC_NEXUS_PAIRS (ex. « BTC/EUR,ETH/EUR,SOL/EUR ») ; valeurs par défaut inchangées.

export const KNOWN_PAIRS = ["BTC/EUR", "ETH/EUR", "SOL/EUR", "XRP/EUR", "ADA/EUR", "LINK/EUR"] as const;
const DEFAULT_PAIRS = ["BTC/EUR", "ETH/EUR"];

export function parsePairs(raw: string | undefined): string[] {
  const list = (raw ?? "")
    .split(",")
    .map((p) => p.trim().toUpperCase())
    .filter((p, i, all) => (KNOWN_PAIRS as readonly string[]).includes(p) && all.indexOf(p) === i)
    .slice(0, 3);
  return list.length > 0 ? list : DEFAULT_PAIRS;
}

export const PAIRS: string[] = parsePairs(process.env.NEXT_PUBLIC_NEXUS_PAIRS);
/** Identifiant Coinbase : « SOL/EUR » devient « SOL-EUR ». */
export const productOf = (pair: string): string => pair.replace("/", "-");
