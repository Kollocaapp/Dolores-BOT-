"use client";

import { Badge, Card, ErrorNote, LineChart, Loading, PageHeader, SourceNote, Stat } from "@/components/ui";
import { PRICE_SOURCE, fetchCandles } from "@/lib/data";
import { useData } from "@/lib/useData";
import { closeTime, formatAge, formatPct, formatPrice, formatUtc, priceFreshness } from "@/lib/views";

const PAIRS = ["BTC/EUR", "ETH/EUR"];
const HOURS = 72;

async function load() {
  return Promise.all(
    PAIRS.map(async (pair) => ({
      pair,
      hours: await fetchCandles(pair, 3600, HOURS),
      minute: (await fetchCandles(pair, 60, 1))[0] ?? null,
    })),
  );
}

export default function MarketPage() {
  const { data, error, loading } = useData(load);
  const now = new Date();
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return null;

  return (
    <>
      <PageHeader title="Marché" description={`Cours des ${HOURS} dernières heures. Heures en UTC.`} />
      <div className="grid gap-4">
        {data.map(({ pair, hours, minute }) => {
          const closes = hours.map((c) => c.close);
          const first = hours[0];
          const last = hours[hours.length - 1];
          const change = first && last ? ((last.close - first.close) / first.close) * 100 : null;
          const minuteClose = minute ? closeTime(minute.open_time, minute.interval_s) : null;
          const fresh = priceFreshness(minuteClose, now);
          return (
            <Card key={pair} title={pair} aside={<Badge tone={fresh.tone}>Cours {formatAge(fresh.age)}</Badge>}>
              <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Stat label="Dernier cours" value={minute ? `${formatPrice(minute.close)} €` : "—"} />
                <Stat label={`Variation sur ${hours.length} h`} value={formatPct(change)} tone={change == null ? undefined : change >= 0 ? "ok" : "alert"} />
                <Stat label="Période" value={<span className="text-sm">{first ? `depuis ${formatUtc(first.open_time).slice(0, 10)}` : "—"}</span>} />
              </div>
              <LineChart values={closes} label={`Clôtures horaires ${pair}`} />
              <SourceNote source={`${PRICE_SOURCE}, bougies d'une heure`} at={last ? closeTime(last.open_time, last.interval_s) : null} />
            </Card>
          );
        })}
      </div>
    </>
  );
}
