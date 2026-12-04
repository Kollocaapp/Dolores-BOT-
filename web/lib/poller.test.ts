import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cached, startPolling, type Visibility } from "./poller";

function fakeVisibility(hidden = false) {
  let listener: (() => void) | null = null;
  const v: Visibility & { set(h: boolean): void } = {
    hidden: () => hidden,
    subscribe(onChange) {
      listener = onChange;
      return () => {
        listener = null;
      };
    },
    set(h: boolean) {
      hidden = h;
      listener?.();
    },
  };
  return v;
}

const flush = () => Promise.resolve().then(() => Promise.resolve());

describe("startPolling", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("charge tout de suite, puis à chaque intervalle", async () => {
    const load = vi.fn(() => Promise.resolve());
    const stop = startPolling(load, 1000, fakeVisibility());
    expect(load).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 3; i++) {
      await flush();
      vi.advanceTimersByTime(1000);
    }
    expect(load).toHaveBeenCalledTimes(4);
    stop();
    vi.advanceTimersByTime(5000);
    expect(load).toHaveBeenCalledTimes(4);
  });

  it("se met en pause quand la page est cachée et recharge dès son retour", async () => {
    const load = vi.fn(() => Promise.resolve());
    const visibility = fakeVisibility();
    startPolling(load, 1000, visibility);
    await flush();
    visibility.set(true);
    vi.advanceTimersByTime(10_000);
    expect(load).toHaveBeenCalledTimes(1); // aucune requête pendant que personne ne regarde
    visibility.set(false);
    expect(load).toHaveBeenCalledTimes(2); // rechargement immédiat au retour
    await flush();
    vi.advanceTimersByTime(1000);
    expect(load).toHaveBeenCalledTimes(3); // puis reprise du rythme
  });

  it("ne lance pas de chargement tant que le précédent n'est pas terminé", async () => {
    let finish: () => void = () => {};
    const load = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    startPolling(load, 1000, fakeVisibility());
    vi.advanceTimersByTime(3000); // réponse lente : trois tours sautés
    expect(load).toHaveBeenCalledTimes(1);
    finish();
    await flush();
    vi.advanceTimersByTime(1000);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("une page ouverte en arrière-plan charge une fois, sans rythme", () => {
    const load = vi.fn(() => Promise.resolve());
    startPolling(load, 1000, fakeVisibility(true));
    vi.advanceTimersByTime(10_000);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("cached", () => {
  it("garde le résultat pendant la durée indiquée, puis recharge", async () => {
    let t = 0;
    const load = vi.fn(() => Promise.resolve(t));
    const get = cached(load, 60_000, () => t);
    expect(await get()).toBe(0);
    t = 59_999;
    expect(await get()).toBe(0);
    expect(load).toHaveBeenCalledTimes(1);
    t = 60_000;
    expect(await get()).toBe(60_000);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("ne garde jamais un échec", async () => {
    let fail = true;
    const get = cached(() => (fail ? Promise.reject(new Error("réseau")) : Promise.resolve("ok")), 60_000, () => 0);
    await expect(get()).rejects.toThrow("réseau");
    await flush();
    fail = false;
    expect(await get()).toBe("ok");
  });
});
