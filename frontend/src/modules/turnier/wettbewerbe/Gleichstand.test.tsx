import { MantineProvider } from "@mantine/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { erstelleQueryClient } from "../../../app/queryClient";
import { theme } from "../../../theme";
import { FALLSCHEIBE } from "../../erfassung/testdaten";
import { beispielWettbewerb, TURNIER_ID, WETTBEWERB_ID } from "../testdaten";
import type { Maskenbeschreibung } from "../typen";
import { ausWettbewerb, type WettbewerbFormular } from "../wettbewerbFormular";
import { Gleichstand } from "./Gleichstand";
import { gleichstandNotizen } from "./gleichstandDaten";

const FORM = `/tournaments/${TURNIER_ID}/competitions/${WETTBEWERB_ID}/form`;
const VORSCHAU = `/tournaments/${TURNIER_ID}/competitions/form-preview`;

/** Texte wie vom Server; der Test prüft, dass sie unverändert erscheinen. */
function maske(teil: Partial<Maskenbeschreibung> = {}): Maskenbeschreibung {
  return {
    ...FALLSCHEIBE,
    tie_breakers_items: [
      { id: "k1", text: "Kriterium eins (Server)" },
      { id: "k2", text: "Kriterium zwei (Server)" },
    ],
    tie_breakers_until_place: null,
    tie_breakers_after_items: [],
    note_items: [],
    ...teil,
  };
}

function antwort(status: number, inhalt: unknown) {
  return new Response(JSON.stringify(inhalt), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type Aufruf = { methode: string; pfad: string; inhalt: unknown };

/** `fetch`-Attrappe: Schlüssel „METHODE /pfad?query“; merkt sich jeden Aufruf. */
function api(antworten: Record<string, (inhalt: unknown) => Response>) {
  const aufrufe: Aufruf[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (eingabe: RequestInfo | URL, init?: RequestInit) => {
      const methode = (init?.method ?? "GET").toUpperCase();
      const pfad = String(eingabe).replace(/^\/api\/v1/, "");
      const inhalt = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      aufrufe.push({ methode, pfad, inhalt });
      const eintrag = antworten[`${methode} ${pfad}`];
      return eintrag ? eintrag(inhalt) : antwort(404, { detail: "Not Found" });
    }),
  );
  return aufrufe;
}

function zeige(werte: WettbewerbFormular) {
  const queryClient = erstelleQueryClient({ wiederholen: false });
  const huelle = (inhalt: ReactNode) => (
    <MantineProvider theme={theme}>
      <QueryClientProvider client={queryClient}>{inhalt}</QueryClientProvider>
    </MantineProvider>
  );
  const wettbewerb = beispielWettbewerb();
  const ergebnis = render(
    huelle(<Gleichstand turnierId={TURNIER_ID} wettbewerb={wettbewerb} werte={werte} />),
  );
  return {
    neu: (naechste: WettbewerbFormular) =>
      ergebnis.rerender(
        huelle(<Gleichstand turnierId={TURNIER_ID} wettbewerb={wettbewerb} werte={naechste} />),
      ),
  };
}

const gespeichert = () => ausWettbewerb(beispielWettbewerb());

afterEach(() => vi.unstubAllGlobals());

describe("Bei Gleichstand (Wettbewerb einrichten)", () => {
  it("zeigt die Kette als nummerierte Liste mit den Texten des Servers und die Hinweise dazu", async () => {
    const aufrufe = api({
      [`GET ${FORM}?capture_mode=series`]: () =>
        antwort(
          200,
          maske({
            note_items: [
              { kind: "tens_optional", text: "Zehner sind freiwillig (Server)." },
              { kind: "max_score", text: "Höchstergebnis: gleicher Platz (Server)." },
              { kind: "tie_break_manual", text: "Ab Kriterium zwei von Hand (Server)." },
            ],
          }),
        ),
    });
    zeige({ ...gespeichert(), capture_mode: "series" });

    const abschnitt = await screen.findByRole("region", { name: "Bei Gleichstand" });
    const kette = await within(abschnitt).findByRole("list", {
      name: "Entscheidet der Reihe nach",
    });
    expect(kette.tagName).toBe("OL");
    expect(
      within(kette)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Kriterium eins (Server)", "Kriterium zwei (Server)"]);
    expect(within(abschnitt).queryByText(/Platz 1 bis/)).toBeNull();

    const hinweise = within(abschnitt).getByRole("list", { name: "Hinweise zum Gleichstand" });
    const eintraege = within(hinweise).getAllByRole("listitem");
    expect(eintraege.map((li) => li.textContent)).toEqual([
      "Höchstergebnis: gleicher Platz (Server).",
      "Ab Kriterium zwei von Hand (Server).",
    ]);
    // Offener Punkt dezent gekennzeichnet, der Rest schlicht
    expect(within(eintraege[1] as HTMLElement).getByRole("img", { name: "Hinweis" })).toBeTruthy();
    expect(within(eintraege[0] as HTMLElement).queryByRole("img")).toBeNull();
    // Zehner gehören zur Erfassung, nicht hierher
    expect(screen.queryByText(/Zehner sind freiwillig/)).toBeNull();
    expect(aufrufe.every((a) => a.methode === "GET")).toBe(true);
  });

  it("teilt die Kette mit `tie_breakers_until_place` in Platz 1 bis N und ab Platz N+1", async () => {
    api({
      [`GET ${FORM}?capture_mode=series`]: () =>
        antwort(
          200,
          maske({
            tie_breakers_until_place: 6,
            tie_breakers_after_items: [{ id: "k1", text: "Kriterium eins (Server)" }],
            shootoff_at_max_score: true,
            note_items: [{ kind: "max_score_shootoff", text: "Höchstergebnis: Stechen (Server)." }],
          }),
        ),
    });
    zeige({ ...gespeichert(), capture_mode: "series" });

    const bis = await screen.findByRole("list", { name: "Platz 1 bis 6" });
    expect(within(bis).getAllByRole("listitem")).toHaveLength(2);
    const ab = screen.getByRole("list", { name: "Ab Platz 7" });
    expect(
      within(ab)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Kriterium eins (Server)"]);
    expect(screen.getByText("Höchstergebnis: Stechen (Server).")).toBeInTheDocument();
  });

  it("ab Platz N+1 ohne Kriterien: klarer Rahmen statt leerer Liste", async () => {
    api({
      [`GET ${FORM}?capture_mode=series`]: () =>
        antwort(200, maske({ tie_breakers_until_place: 3, tie_breakers_after_items: [] })),
    });
    zeige({ ...gespeichert(), capture_mode: "series" });
    expect(await screen.findByText("Ab Platz 4")).toBeInTheDocument();
    expect(
      screen.getByText("Für diese Plätze nennt die Wertung keine Kriterien."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Ab Platz 4" })).toBeNull();
  });

  it("ab Platz N+1 mit Servertext „gleicher Platz“: kein leerer Teil, nur der Text des Servers", async () => {
    const text = "Gleichstand ab Platz 4: gleicher Platz (die Wertung nennt dafür kein Kriterium).";
    api({
      [`GET ${FORM}?capture_mode=series`]: () =>
        antwort(
          200,
          maske({
            tie_breakers_until_place: 3,
            tie_breakers_after_items: [],
            note_items: [{ kind: "tie_shared_place", text }],
          }),
        ),
    });
    zeige({ ...gespeichert(), capture_mode: "series" });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByText("Ab Platz 4")).toBeNull();
    expect(screen.queryByText("Für diese Plätze nennt die Wertung keine Kriterien.")).toBeNull();
  });

  it("409: kurzer Hinweis mit der Erklärung des Servers", async () => {
    api({
      [`GET ${FORM}?capture_mode=series`]: () =>
        antwort(409, { detail: "Ringwerte fehlen im Abschnitt Wertung." }),
    });
    zeige({ ...gespeichert(), capture_mode: "series" });
    expect(
      await screen.findByText("Mit diesen Angaben lässt sich die Wertung nicht berechnen."),
    ).toBeInTheDocument();
    expect(screen.getByText("Ringwerte fehlen im Abschnitt Wertung.")).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("ungespeicherte Änderung am Ablauf: Vorschau des Servers, bei 422 ein kurzer Hinweis", async () => {
    const aufrufe = api({
      [`GET ${FORM}?capture_mode=series`]: () => antwort(200, maske()),
      [`POST ${VORSCHAU}`]: (inhalt) => {
        const serien = (inhalt as { definition: { variant: { abschnitte: { serien: number }[] } } })
          .definition.variant.abschnitte[0]?.serien;
        return serien === 0
          ? antwort(422, {
              detail: "Feld „definition.variant.abschnitte[0].serien“: muss größer als 0 sein.",
            })
          : antwort(
              200,
              maske({ tie_breakers_items: [{ id: "neu", text: "Neues Kriterium (Vorschau)" }] }),
            );
      },
    });
    const basis = { ...gespeichert(), capture_mode: "series" as const };
    const { neu } = zeige(basis);
    expect(await screen.findByText("Kriterium eins (Server)")).toBeInTheDocument();

    const abschnitt = basis.abschnitte[0];
    if (!abschnitt) throw new Error("Testdaten ohne Abschnitt");
    neu({ ...basis, abschnitte: [{ ...abschnitt, serien: abschnitt.serien + 1 }] });
    expect(await screen.findByText("Neues Kriterium (Vorschau)")).toBeInTheDocument();
    const vorschau = aufrufe.find((a) => a.methode === "POST");
    expect(vorschau?.pfad).toBe(VORSCHAU);
    expect(vorschau?.inhalt).toMatchObject({
      capture_mode: "series",
      definition: { variant: { abschnitte: [{ serien: abschnitt.serien + 1 }] } },
    });
    const gesendet = vorschau?.inhalt as { definition: object } | undefined;
    expect(gesendet?.definition).not.toHaveProperty("source");

    neu({ ...basis, abschnitte: [{ ...abschnitt, serien: 0 }] });
    expect(
      await screen.findByText(/lässt sich der Gleichstand noch nicht zeigen/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Neues Kriterium (Vorschau)")).toBeNull();

    // Zurück auf den gespeicherten Stand: wieder die gespeicherte Kette, ohne neue Vorschau
    const vorher = aufrufe.filter((a) => a.methode === "POST").length;
    neu(basis);
    expect(await screen.findByText("Kriterium eins (Server)")).toBeInTheDocument();
    await waitFor(() => expect(aufrufe.filter((a) => a.methode === "POST")).toHaveLength(vorher));
  });

  it("andere Erfassungsart ohne Ablaufänderung: gespeicherte Definition mit `capture_mode`", async () => {
    const aufrufe = api({
      [`GET ${FORM}?capture_mode=shot`]: () =>
        antwort(200, maske({ tie_breakers_items: [{ id: "x", text: "Schussweise (Server)" }] })),
    });
    zeige({ ...gespeichert(), capture_mode: "shot" });
    expect(await screen.findByText("Schussweise (Server)")).toBeInTheDocument();
    expect(aufrufe.some((a) => a.methode === "POST")).toBe(false);
  });

  it("404: kein Abschnitt", async () => {
    const aufrufe = api({});
    const { container } = render(
      <MantineProvider theme={theme}>
        <QueryClientProvider client={erstelleQueryClient({ wiederholen: false })}>
          <Gleichstand
            turnierId={TURNIER_ID}
            wettbewerb={beispielWettbewerb()}
            werte={gespeichert()}
          />
        </QueryClientProvider>
      </MantineProvider>,
    );
    await waitFor(() => expect(aufrufe).toHaveLength(1));
    await waitFor(() => expect(container.querySelector("section")).toBeNull());
  });
});

describe("Hinweise zum Gleichstand nach Art", () => {
  it("unbekannte Arten mit Text bleiben stehen, Hinweise der Erfassung fallen weg", () => {
    const form = maske({
      note_items: [
        { kind: "tenths", text: "Zehntel" },
        { kind: "competition_time_total", text: "Zeit" },
        { kind: "tie_break_series_sum", text: "Seriensumme" },
        { kind: "neu_vom_server" as "max_score", text: "Neue Art" },
        { kind: "shootoff", text: "Stechen bis Platz 3" },
      ],
    });
    expect(gleichstandNotizen(form)).toEqual([
      { kind: "tie_break_series_sum", text: "Seriensumme", offen: true },
      { kind: "neu_vom_server", text: "Neue Art", offen: false },
      { kind: "shootoff", text: "Stechen bis Platz 3", offen: false },
    ]);
  });
});
