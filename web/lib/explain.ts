// Petites explications affichées partout dans le panel (icône ⓘ). Une seule source, en français simple.

export const AGENTS: Record<string, { label: string; role: string; detail: string }> = {
  core: {
    label: "Cœur",
    role: "Chef d'orchestre",
    detail:
      "Il réveille les autres agents dans le bon ordre à chaque cycle (environ toutes les minutes) et n'a lui-même aucun pouvoir d'achat ou de vente.",
  },
  market: {
    label: "Marché",
    role: "Observe les prix",
    detail:
      "Il lit les cours de plusieurs sources (Coinbase, Kraken, CoinGecko), refuse une donnée de plus de 60 secondes ou incohérente, et publie un signal d'achat, de vente ou d'attente.",
  },
  strategy: {
    label: "Stratégie",
    role: "Compare les méthodes",
    detail:
      "Chaque heure, il compare le champion (cassure du plus haut de 20 jours) à d'autres méthodes sur les mêmes données. Il classe, il ne décide pas.",
  },
  buy: {
    label: "Achat",
    role: "Propose d'acheter",
    detail:
      "Il transforme un signal d'achat en proposition chiffrée (taille, stop-loss). Une proposition n'est pas un ordre : le Risque doit l'approuver.",
  },
  sell: {
    label: "Vente",
    role: "Propose de vendre",
    detail: "Même rôle côté vente : il propose de sortir quand le signal s'inverse. Les stop-loss restent actifs même en pause.",
  },
  risk: {
    label: "Risque",
    role: "Peut tout refuser",
    detail:
      "Il vérifie chaque proposition (taille maximale, perte journalière, données fraîches). Sans son approbation scellée, la base de données refuse l'ordre.",
  },
  portfolio: {
    label: "Portefeuille",
    role: "Tient les comptes",
    detail:
      "Seul agent qui exécute un ordre simulé, au prix d'ouverture de la bougie suivante, frais et glissement inclus. Tout est écrit en une seule transaction.",
  },
  learning: {
    label: "Apprentissage",
    role: "S'entraîne en continu",
    detail:
      "Il met 8 méthodes en concurrence chaque heure, sur le passé et sur les nouvelles données, et mesure l'écart entre les deux. Il ne change jamais les décisions du robot : une promotion exige l'accord d'un humain.",
  },
};

export const GLOSSARY = {
  simulation:
    "Aucun argent réel. Les prix sont réels, les ordres sont fictifs, exécutés avec de vrais frais pour que le résultat reste honnête.",
  equity: "Valeur totale du portefeuille fictif : l'argent disponible plus la valeur des positions ouvertes.",
  cycle: "Une passe complète du robot : lecture des prix, analyse, décisions. Environ toutes les minutes.",
  champion: "La méthode qui pilote réellement les portefeuilles fictifs aujourd'hui : achat quand une heure clôture au-dessus du plus haut des 20 derniers jours, vente sous le plus bas des 10 derniers jours (stop-loss de 5 % en plus).",
  in_sample: "Rendement moyen par tranche de 30 jours sur la période d'apprentissage (de -180 à -90 jours).",
  out_of_sample:
    "Rendement moyen par tranche de 30 jours sur les 90 derniers jours, que la méthode n'a jamais « vus » pendant son réglage. C'est la mesure qui compte.",
  forward:
    "Rendement depuis le démarrage du laboratoire, sur des données qui n'existaient pas encore. Impossible de tricher : le futur n'était pas connu.",
  overfit:
    "Écart entre la période d'apprentissage et la période jamais vue. Un grand écart signale une méthode qui a « appris par cœur » le passé.",
  drawdown: "La pire baisse entre un sommet et le creux suivant. Plus elle est faible, plus le parcours est supportable.",
  score: "Rendement hors échantillon moins la moitié de la baisse maximale : récompense la régularité, pas la chance.",
  random: "Des achats et ventes tirés au hasard, au même rythme. Une méthode qui ne bat pas le hasard n'a rien appris.",
  buy_and_hold: "Tout investir au début et ne jamais vendre. La référence à battre pour justifier de trader.",
  live_price:
    "Cours reçu en direct de Coinbase par ton navigateur. C'est de l'affichage : le robot, lui, décide uniquement sur les données qu'il a vérifiées.",
  significance:
    "Part des 100 stratégies au hasard (même rythme d'achats que le champion) que la méthode bat sur la période jamais vue. Sous 90 %, le résultat peut s'expliquer par la chance. Attention : une méthode qui achète rarement perd moins que le hasard dans un marché qui baisse, sans être meilleure pour autant.",
  cost_stress:
    "Le même test avec des frais et un glissement doublés. Une méthode qui s'effondre ici dépend trop de frais bas pour être fiable.",
  regimes:
    "Résultat de chaque tranche de 30 jours selon le marché : en hausse (plus de 5 %), en baisse (moins de 5 %) ou plat. Une bonne méthode ne doit pas briller dans un seul type de marché.",
  promotion:
    "Une méthode ne remplace le champion que si elle le bat sur chaque tranche, bat le hasard et tient 14 jours en conditions réelles. Même alors, un humain décide.",
} as const;

export type GlossaryKey = keyof typeof GLOSSARY;

export const MESSAGE_LABELS: Record<string, string> = {
  signal: "Signal de marché",
  proposal: "Proposition d'ordre",
  review: "Revue du Risque",
  fill: "Ordre exécuté",
  stop: "Stop-loss déclenché",
  cancel: "Ordre annulé",
  pause: "Pause décidée",
  comparison: "Comparaison horaire",
  lab_verdict: "Verdict du laboratoire",
  daily_report: "Bilan quotidien",
};
