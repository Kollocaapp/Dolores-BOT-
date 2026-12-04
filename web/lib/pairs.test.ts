import { describe, expect, it } from "vitest";
import { parsePairs, productOf } from "./pairs";

describe("parsePairs", () => {
  it("garde les valeurs par défaut sans réglage", () => {
    expect(parsePairs(undefined)).toEqual(["BTC/EUR", "ETH/EUR"]);
    expect(parsePairs("")).toEqual(["BTC/EUR", "ETH/EUR"]);
  });
  it("accepte une 3e paire, ignore l'inconnu et les doublons, plafonne à 6", () => {
    expect(parsePairs("btc/eur, eth/eur, sol/eur")).toEqual(["BTC/EUR", "ETH/EUR", "SOL/EUR"]);
    expect(parsePairs("BTC/EUR,DOGE/EUR,BTC/EUR")).toEqual(["BTC/EUR"]);
    expect(parsePairs("BTC/EUR,ETH/EUR,SOL/EUR,XRP/EUR,ADA/EUR,LINK/EUR")).toHaveLength(6);
  });
  it("convertit en produit Coinbase", () => expect(productOf("SOL/EUR")).toBe("SOL-EUR"));
});
