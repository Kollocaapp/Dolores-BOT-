"""Stratégies candidates. Chacune est fixée À L'AVANCE : on n'ajuste jamais un paramètre en
regardant la période qui sert à la juger (c'est ce qui fabrique les faux champions)."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from decimal import Decimal

from nexus_engine.backtest.simulation import Strategy
from nexus_engine.backtest.strategies import (
    BollingerReversion,
    ChandelierExit,
    ConfirmedSma,
    DonchianBreakout,
    MacdCrossover,
    Momentum,
    PriceAboveSma,
    RsiReversion,
    SmaCrossover,
    TrendEnsemble,
    TrendFilteredSma,
    VolatilitySized,
    VolatilityStop,
)

# La stratégie qui pilote réellement les portefeuilles fictifs (NEXUS_STRATEGY, « cassure » par
# défaut : Turtle 20 jours). Changée le 22 décembre 2026 après un backtest 2020-2026 : la
# version 20/50 + filtre perdait environ la moitié du capital, voir docs/phases/suivi-production.md.
CHAMPION_ID = "turtle_20j"


@dataclass(frozen=True)
class Variant:
    id: str
    label: str
    family: str  # sma, breakout, rsi, macd, bollinger
    params: dict[str, int]
    explanation: str
    build: Callable[[Sequence[Decimal]], Strategy]
    warmup: int  # bougies nécessaires avant le premier signal fiable


def _sma(fast: int, slow: int) -> Variant:
    return Variant(
        id=f"sma_{fast}_{slow}",
        label=f"Moyennes {fast}/{slow} h",
        family="sma",
        params={"fast": fast, "slow": slow},
        explanation=(
            f"Achète quand la moyenne des {fast} dernières heures passe au-dessus de celle des "
            f"{slow} dernières : le prix accélère. Vend au croisement inverse."
        ),
        build=lambda closes: SmaCrossover(closes, fast=fast, slow=slow),
        warmup=slow + 2,
    )


VARIANTS: tuple[Variant, ...] = (
    _sma(5, 20),
    _sma(10, 30),
    _sma(20, 50),
    _sma(24, 72),
    _sma(50, 150),
    # Ajoutées le 1er décembre 2026, figées avant toute lecture de leurs résultats.
    _sma(10, 50),
    _sma(12, 26),
    _sma(30, 90),
    # Plus réactives (ajoutées le 1er décembre 2026, figées avant lecture de leurs résultats).
    _sma(3, 12),
    Variant(
        id="breakout_24_12",
        label="Cassure 24/12 h",
        family="breakout",
        params={"entry": 24, "exit": 12},
        explanation=(
            "Achète quand le prix dépasse son plus haut des 24 dernières heures (il sort de sa "
            "plage). Vend s'il tombe sous son plus bas des 12 dernières."
        ),
        build=lambda closes: DonchianBreakout(closes, entry=24, exit_=12),
        warmup=26,
    ),
    Variant(
        id="breakout_72_24",
        label="Cassure 72/24 h",
        family="breakout",
        params={"entry": 72, "exit": 24},
        explanation=(
            "Même idée sur une plage plus longue : moins de signaux, mais plus significatifs."
        ),
        build=lambda closes: DonchianBreakout(closes, entry=72, exit_=24),
        warmup=74,
    ),
    Variant(
        id="breakout_48_24",
        label="Cassure 48/24 h",
        family="breakout",
        params={"entry": 48, "exit": 24},
        explanation=(
            "Plage de deux jours : achat au plus haut sur 48 h, vente sous le plus bas sur 24 h."
        ),
        build=lambda closes: DonchianBreakout(closes, entry=48, exit_=24),
        warmup=50,
    ),
    Variant(
        id="breakout_120_48",
        label="Cassure 120/48 h",
        family="breakout",
        params={"entry": 120, "exit": 48},
        explanation="Plage de cinq jours : moins de signaux, mais des mouvements plus nets.",
        build=lambda closes: DonchianBreakout(closes, entry=120, exit_=48),
        warmup=122,
    ),
    Variant(
        id="breakout_12_6",
        label="Cassure 12/6 h",
        family="breakout",
        params={"entry": 12, "exit": 6},
        explanation=(
            "Cassure très rapide : réagit en quelques heures, avec beaucoup de faux signaux."
        ),
        build=lambda closes: DonchianBreakout(closes, entry=12, exit_=6),
        warmup=14,
    ),
    # Méthodes publiées, figées le 1er décembre 2026 avant toute lecture de leurs résultats.
    Variant(
        id="turtle_20j",
        label="Turtle 20 jours (480/240 h)",
        family="breakout",
        params={"entry": 480, "exit": 240},
        explanation=(
            "Système des Turtle Traders (années 1980) : achat au plus haut de 20 jours, "
            "vente sous le plus bas de 10 jours. Une méthode célèbre de suivi de tendance."
        ),
        build=lambda closes: DonchianBreakout(closes, entry=480, exit_=240),
        warmup=482,
    ),
    Variant(
        id="turtle_55j",
        label="Turtle 55 jours (1320/480 h)",
        family="breakout",
        params={"entry": 1320, "exit": 480},
        explanation=(
            "Deuxième système des Turtle Traders : achat au plus haut de 55 jours, vente sous "
            "le plus bas de 20 jours. Très peu de signaux, mais sur les grandes tendances."
        ),
        build=lambda closes: DonchianBreakout(closes, entry=1320, exit_=480),
        warmup=1322,
    ),
    Variant(
        id="macd_12_26_9",
        label="MACD 12/26/9",
        family="macd",
        params={"fast": 12, "slow": 26, "signal": 9},
        explanation=(
            "Indicateur classique : compare deux moyennes exponentielles, achète quand "
            "l'élan haussier dépasse sa moyenne, vend quand il passe en dessous."
        ),
        build=lambda closes: MacdCrossover(closes, fast=12, slow=26, signal=9),
        warmup=80,
    ),
    Variant(
        id="bollinger_20_2",
        label="Bollinger 20 (2 écarts-types)",
        family="bollinger",
        params={"period": 20, "width": 2},
        explanation=(
            "Retour à la moyenne : achète quand le prix chute sous sa bande basse (excès "
            "de baisse), vend quand il revient à sa moyenne."
        ),
        build=lambda closes: BollingerReversion(closes, period=20, width=2),
        warmup=22,
    ),
    # Gestion du risque appliquée au champion (2 décembre 2026, figées avant lecture des
    # résultats). Mêmes signaux 20/50 ; seuls le filtre, la taille ou le stop changent.
    Variant(
        id="sma_20_50_tendance",
        label="20/50 + filtre de tendance",
        family="sma",
        params={"fast": 20, "slow": 50, "trend": 200},
        explanation=(
            "Le champion, mais il n'achète que si le prix est au-dessus de sa moyenne de "
            "200 heures : il évite d'acheter dans un marché qui baisse."
        ),
        build=lambda closes: TrendFilteredSma(closes, fast=20, slow=50, trend=200),
        warmup=202,
    ),
    Variant(
        id="sma_20_50_taille_vol",
        label="20/50 + taille selon la volatilité",
        family="sma",
        params={"fast": 20, "slow": 50, "max_fraction": "0.20"},
        explanation=(
            "Le champion, mais il engage moins que 20 % du capital quand le marché est agité "
            "(jamais plus) : moins de pertes dans les périodes violentes."
        ),
        build=lambda closes: VolatilitySized(SmaCrossover(closes, fast=20, slow=50), closes),
        warmup=74,
    ),
    Variant(
        id="sma_20_50_stop_vol",
        label="20/50 + stop selon la volatilité",
        family="sma",
        params={"fast": 20, "slow": 50, "stop": "3 x variation moyenne, 2 à 10 %"},
        explanation=(
            "Le champion, mais le stop-loss s'écarte quand le marché est agité et se resserre "
            "quand il est calme, au lieu d'être fixe à 5 %."
        ),
        build=lambda closes: VolatilityStop(SmaCrossover(closes, fast=20, slow=50), closes),
        warmup=52,
    ),
    # Ajoutée le 16 décembre 2026, figée AVANT lecture de ses résultats : motif = les 4 positions
    # réelles ont toutes été ouvertes sur des croisements à écart quasi nul, et les frais d'un
    # aller-retour (~1,4 %) dépassent ce que ces croisements rapportent. Seuil posé a priori.
    Variant(
        id="sma_20_50_confirme",
        label="20/50 + tendance + achat confirmé",
        family="sma",
        params={"fast": 20, "slow": 50, "trend": 200, "min_gap_pct": "0.25", "window": 24},
        explanation=(
            "Le champion, mais l'achat attend une confirmation : dans les 24 h après le "
            "croisement, l'écart entre les moyennes doit atteindre 0,25 %. Écarte les faux "
            "croisements, qui coûtent des frais sans rien rapporter."
        ),
        build=lambda closes: ConfirmedSma(closes, fast=20, slow=50, trend=200),
        warmup=202,
    ),
    # Méthodes issues de la recherche (3 décembre 2026), figées avant lecture des résultats.
    Variant(
        id="ensemble_tendances",
        label="Ensemble de tendances (1 à 14 jours)",
        family="sma",
        params={
            "horizons_h": [24, 48, 96, 168, 336],
            "achat": "3 votes sur 5",
            "vente": "moins de 2",
        },
        explanation=(
            "Cinq horizons (1, 2, 4, 7 et 14 jours) votent : le prix est-il au-dessus de sa "
            "moyenne ? Achat à 3 votes sur 5, vente sous 2 ; la mise suit le nombre de votes."
        ),
        build=lambda closes: TrendEnsemble(closes),
        warmup=338,
    ),
    Variant(
        id="ensemble_chandelier",
        label="Ensemble + stop suiveur (chandelier)",
        family="sma",
        params={"horizons_h": [24, 48, 96, 168, 336], "stop_suiveur": "3 x variation moyenne"},
        explanation=(
            "L'ensemble de tendances, avec un stop qui monte avec le prix : vente si le prix "
            "retombe de 3 fois sa variation horaire moyenne sous son plus haut depuis l'achat."
        ),
        build=lambda closes: ChandelierExit(TrendEnsemble(closes), closes),
        warmup=338,
    ),
    Variant(
        id="sma_20_50_chandelier",
        label="20/50 + stop suiveur (chandelier)",
        family="sma",
        params={"fast": 20, "slow": 50, "stop_suiveur": "3 x variation moyenne"},
        explanation="Le champion, avec un stop qui suit le prix à la hausse.",
        build=lambda closes: ChandelierExit(SmaCrossover(closes, fast=20, slow=50), closes),
        warmup=52,
    ),
    Variant(
        id="rsi_14_30_70",
        label="RSI 14 (30/70)",
        family="rsi",
        params={"period": 14, "low": 30, "high": 70},
        explanation=(
            "Pari inverse : achète après une forte baisse (RSI qui remonte au-dessus de 30), "
            "vend quand le prix a beaucoup monté (RSI au-dessus de 70)."
        ),
        build=lambda closes: RsiReversion(closes, period=14, low=30, high=70),
        warmup=16,
    ),
    Variant(
        id="rsi_7_25_75",
        label="RSI 7 (25/75)",
        family="rsi",
        params={"period": 7, "low": 25, "high": 75},
        explanation="RSI plus rapide : réagit plus vite, avec davantage de faux signaux.",
        build=lambda closes: RsiReversion(closes, period=7, low=25, high=75),
        warmup=9,
    ),
    # Momentum et régime (4 décembre 2026), figées AVANT toute lecture de leurs résultats.
    # Aucun paramètre n'a été ajusté : 30 jours, 90 jours et 60 jours sont des durées rondes.
    Variant(
        id="momentum_30j",
        label="Momentum 30 jours",
        family="momentum",
        params={"lookback_h": 720},
        explanation=(
            "En position tant que le prix est plus haut qu'il y a 30 jours ; hors position "
            "sinon. Ne parie jamais contre la tendance du mois."
        ),
        build=lambda closes: Momentum(closes, lookback=720),
        warmup=722,
    ),
    Variant(
        id="momentum_90j",
        label="Momentum 90 jours",
        family="momentum",
        params={"lookback_h": 2160},
        explanation="Même idée sur 90 jours : peu d'ordres, donc peu de frais.",
        build=lambda closes: Momentum(closes, lookback=2160),
        warmup=2162,
    ),
    Variant(
        id="regime_60j",
        label="Régime : prix au-dessus de sa moyenne de 60 jours",
        family="momentum",
        params={"period_h": 1440},
        explanation=(
            "En position tant que le prix est au-dessus de sa moyenne de 60 jours : reste "
            "hors du marché quand la tendance de fond est baissière."
        ),
        build=lambda closes: PriceAboveSma(closes, period=1440),
        warmup=1442,
    ),
)

BY_ID = {v.id: v for v in VARIANTS}
