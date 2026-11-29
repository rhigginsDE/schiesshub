import { describe, expect, it } from "vitest";
import { passtZurSuche, vergleiche } from "./suche";

describe("passtZurSuche", () => {
  it("findet Umlaute in jeder Schreibweise und ß als ss", () => {
    expect(passtZurSuche("Jürgen Müller", "mueller")).toBe(true);
    expect(passtZurSuche("Jürgen Müller", "MULLER")).toBe(true);
    expect(passtZurSuche("Jürgen Müller", "müll")).toBe(true);
    expect(passtZurSuche("SV Großbach", "grossbach")).toBe(true);
    expect(passtZurSuche("José", "jose")).toBe(true);
  });

  it("verlangt jedes Wort, egal in welcher Reihenfolge", () => {
    expect(passtZurSuche("Test 2027 · SV Musterstadt", "musterstadt 2027")).toBe(true);
    expect(passtZurSuche("Test 2027 · SV Musterstadt", "musterstadt 2028")).toBe(false);
    expect(passtZurSuche("irgendwas", "   ")).toBe(true);
  });
});

describe("vergleiche", () => {
  it("sortiert deutsch und Zahlen natürlich, Leeres zuletzt", () => {
    const namen = ["Stand 10", "Ärger", "Stand 2", "", "Anton"];
    const auf = [...namen].sort((a, b) => vergleiche(a, b, 1));
    expect(auf).toEqual(["Anton", "Ärger", "Stand 2", "Stand 10", ""]);
    const ab = [...namen].sort((a, b) => vergleiche(a, b, -1));
    expect(ab).toEqual(["Stand 10", "Stand 2", "Ärger", "Anton", ""]);
  });
});
