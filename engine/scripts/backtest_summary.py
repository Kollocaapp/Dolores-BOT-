"""Transforme un rapport de backtest JSON en résumé Markdown lisible (GitHub Actions)."""

import json
import sys


def fmt(value):
    return "—" if value is None else str(value)


def main(path: str) -> None:
    with open(path, encoding="utf-8") as fh:
        report = json.load(fh)
    result = report["result"]
    strat, bh, rnd = result["strategy"], result["buy_and_hold"], result["random"]

    lines = [
        f"## Backtest {report['pair']} — {report['strategy']}",
        "",
        result["summary_fr"],
        "",
        f"Période : {report['period_start']} → {report['period_end']} "
        f"({report['candle_count']} bougies, source {report['source']})",
        "",
        "| | Stratégie | Buy & hold | Aléatoire (médiane) |",
        "|---|---|---|---|",
        f"| Rendement | {strat['total_return_pct']} % | {bh['total_return_pct']} % "
        f"| {rnd['return_pct_median']} % |",
        f"| Perte maximale | {strat['max_drawdown_pct']} % | {bh['max_drawdown_pct']} % | — |",
        f"| Capital final | {strat['final_equity']} € | {bh['final_equity']} € | — |",
        f"| Opérations | {strat['trades']} | {bh['trades']} | — |",
        f"| Frais payés | {strat['fees_paid']} € | {bh['fees_paid']} € | — |",
        f"| Exposition | {strat['exposure_pct']} % | {bh['exposure_pct']} % | — |",
        f"| Taux de réussite | {fmt(strat['win_rate_pct'])} % | — | — |",
        "",
        f"Aléatoire sur {rnd['seeds']} graines : de {rnd['return_pct_p5']} % (5e centile) "
        f"à {rnd['return_pct_p95']} % (95e centile). "
        f"Stratégie meilleure dans {rnd['strategy_beats_pct']} % des cas.",
        "",
        f"Reproductibilité : `data_hash` `{report['data_hash'][:16]}…`, "
        f"`result_hash` `{report['result_hash'][:16]}…`"
        + (f", enregistré sous l'identifiant {report['id']}." if "id" in report else "."),
    ]
    print("\n".join(lines))


if __name__ == "__main__":
    main(sys.argv[1])
