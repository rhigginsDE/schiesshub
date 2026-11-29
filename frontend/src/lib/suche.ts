/**
 * Suchen und Sortieren in Listen, deutsch und fehlertolerant.
 *
 * - Groß/klein, Akzente und Umlaute egal: „müller“, „Mueller“ und „MULLER“ finden „Müller“.
 * - „ß“ gilt als „ss“ (die Normalform NFD zerlegt „ß“ nicht).
 * - Sortieren mit `Intl.Collator("de", { numeric: true })`: „Stand 2“ vor „Stand 10“, „Ä“ wie „A“.
 */

const COLLATOR = new Intl.Collator("de", { numeric: true, sensitivity: "base" });

/** Text für den Vergleich: klein, ohne Akzente, Umlaute und ß ausgeschrieben. */
export function suchForm(text: string): string {
  return text
    .toLocaleLowerCase("de")
    .replaceAll("ß", "ss")
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Passt der Suchtext zum Inhalt? Jedes Wort des Suchtexts muss irgendwo vorkommen
 * („musterstadt 2027“ findet „Test 2027 · SV Musterstadt“). Leerer Suchtext passt immer.
 * Umlaute in beiden Schreibweisen: „Muller“ (ohne e) findet „Müller“ ebenfalls.
 */
export function passtZurSuche(inhalt: string, suchtext: string): boolean {
  const woerter = suchForm(suchtext).split(" ").filter(Boolean);
  if (woerter.length === 0) return true;
  const voll = suchForm(inhalt);
  const kurz = umlautKurz(inhalt);
  return woerter.every((wort) => voll.includes(wort) || kurz.includes(wort));
}

/** „Müller“ → „muller“ (für Suchende, die den Umlaut ohne e tippen). */
function umlautKurz(text: string): string {
  return text
    .toLocaleLowerCase("de")
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export type SortierWert = string | number | Date | boolean | null | undefined;

/** Vergleich für Spaltenwerte; Leeres steht immer am Ende, egal in welcher Richtung. */
export function vergleiche(a: SortierWert, b: SortierWert, richtung: 1 | -1): number {
  const aLeer = a === null || a === undefined || a === "";
  const bLeer = b === null || b === undefined || b === "";
  if (aLeer || bLeer) return aLeer === bLeer ? 0 : aLeer ? 1 : -1;
  let ergebnis: number;
  if (typeof a === "string" && typeof b === "string") ergebnis = COLLATOR.compare(a, b);
  else ergebnis = Number(a) - Number(b);
  return ergebnis * richtung;
}
