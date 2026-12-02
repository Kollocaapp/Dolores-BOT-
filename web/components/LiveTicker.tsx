"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { Info } from "@/components/Info";
import { TICKER_PRODUCTS, TICKER_URL, changePct, parseTick, reconnectDelayMs, subscribeMessage, type LiveTick } from "@/lib/ticker";
import { formatPrice } from "@/lib/views";
import { signedPct } from "@/lib/lab";

export type Link = "connexion" | "direct" | "coupé";

/** Cours Coinbase en direct, reçus par le navigateur. Affichage seul, indépendant du robot. */
export function useLiveTicker(): { ticks: Record<string, LiveTick>; link: Link } {
  const [ticks, setTicks] = useState<Record<string, LiveTick>>({});
  const [link, setLink] = useState<Link>("connexion");
  const attempt = useRef(0);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;

    const open = () => {
      if (!alive || typeof WebSocket === "undefined") return;
      socket = new WebSocket(TICKER_URL);
      socket.onopen = () => {
        attempt.current = 0;
        setLink("direct");
        socket?.send(subscribeMessage());
      };
      socket.onmessage = (event) => {
        const tick = parseTick(event.data);
        if (tick) setTicks((prev) => ({ ...prev, [tick.product]: tick }));
      };
      socket.onclose = () => {
        if (!alive) return;
        setLink("coupé");
        timer = setTimeout(open, reconnectDelayMs(attempt.current++));
      };
      socket.onerror = () => socket?.close();
    };
    open();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      socket?.close();
    };
  }, []);

  return { ticks, link };
}

/** Cartes de cours (présentation seule) : le flux est ouvert par le parent, une seule fois. */
export function TickerCards({ ticks, link, note = true }: { ticks: Record<string, LiveTick>; link: Link; note?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {TICKER_PRODUCTS.map((product) => {
        const tick = ticks[product];
        const change = tick ? changePct(tick) : null;
        return (
          <div key={product} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <span>{product.replace("-", "/")}</span>
              <span className={`flex items-center gap-1 ${link === "direct" ? "text-emerald-400" : "text-amber-400"}`}>
                <span className={`h-1.5 w-1.5 rounded-full bg-current ${link === "direct" ? "nx-blink" : ""}`} />
                {link === "direct" ? "direct" : link}
              </span>
            </div>
            <p className="mt-1 text-xl font-semibold text-white">
              <AnimatedNumber value={tick?.price ?? null} format={(v) => (v == null ? "—" : `${formatPrice(v)} €`)} />
            </p>
            <p className={`mono text-xs ${change == null ? "text-neutral-500" : change >= 0 ? "text-emerald-400" : "text-red-400"}`}>
              {signedPct(change)} · 24 h
            </p>
          </div>
        );
      })}
      {note ? (
        <p className="col-span-2 text-[0.6875rem] text-neutral-500">
          Cours réels de Coinbase reçus en direct par ton navigateur
          <Info term="live_price" />. Les ordres du robot restent fictifs.
        </p>
      ) : null}
    </div>
  );
}

export function LiveTicker() {
  const { ticks, link } = useLiveTicker();
  return <TickerCards ticks={ticks} link={link} />;
}
