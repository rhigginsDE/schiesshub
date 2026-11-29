import { MantineProvider } from "@mantine/core";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { theme } from "../theme";
import { type Aktion, DatenListe, type Spalte } from "./DatenListe";

interface Verein {
  id: string;
  name: string;
  mitglieder: number;
  sperrbar: boolean;
}

const VEREINE: Verein[] = [
  { id: "1", name: "SV Musterstadt", mitglieder: 12, sperrbar: true },
  { id: "2", name: "Schützengilde Ärzen", mitglieder: 3, sperrbar: false },
  { id: "3", name: "SG Großbach", mitglieder: 40, sperrbar: true },
];

const SPALTEN: Spalte<Verein>[] = [
  {
    id: "name",
    titel: "Verein",
    haupt: true,
    sortierWert: (v) => v.name,
    suchText: (v) => v.name,
    inhalt: (v) => v.name,
  },
  {
    id: "mitglieder",
    titel: "Mitglieder",
    zahl: true,
    sortierWert: (v) => v.mitglieder,
    inhalt: (v) => v.mitglieder,
  },
];

const AKTIONEN: Aktion<Verein>[] = [
  {
    id: "sperren",
    titel: "Sperren",
    inhalt: (v) => (v.sperrbar ? <button type="button">Sperren</button> : null),
  },
];

function zeigen(props: Partial<Parameters<typeof DatenListe<Verein>>[0]> = {}) {
  render(
    <MantineProvider theme={theme}>
      <DatenListe
        beschriftung="Vereine"
        zeilen={VEREINE}
        schluessel={(v) => v.id}
        spalten={SPALTEN}
        aktionen={AKTIONEN}
        {...props}
      />
    </MantineProvider>,
  );
}

const namen = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((zeile) => within(zeile).getAllByRole("cell")[0]?.textContent);

describe("DatenListe", () => {
  it("sortiert über den Spaltenkopf und meldet die Richtung mit aria-sort", async () => {
    zeigen();
    const kopf = screen.getByRole("columnheader", { name: /Verein/ });
    expect(kopf).not.toHaveAttribute("aria-sort");
    await userEvent.click(within(kopf).getByRole("button", { name: "Verein" }));
    expect(kopf).toHaveAttribute("aria-sort", "ascending");
    expect(namen()).toEqual(["Schützengilde Ärzen", "SG Großbach", "SV Musterstadt"]);
    await userEvent.click(within(kopf).getByRole("button", { name: "Verein" }));
    expect(kopf).toHaveAttribute("aria-sort", "descending");
    expect(namen()).toEqual(["SV Musterstadt", "SG Großbach", "Schützengilde Ärzen"]);
  });

  it("sortiert Zahlen als Zahlen", async () => {
    zeigen({ sortierung: { spalte: "mitglieder", richtung: "ab" } });
    expect(namen()).toEqual(["SG Großbach", "SV Musterstadt", "Schützengilde Ärzen"]);
  });

  it("hat ohne Sortierbarkeit keine Sortierknöpfe", () => {
    zeigen({ sortierbar: false });
    expect(screen.queryByRole("button", { name: "Verein" })).not.toBeInTheDocument();
  });

  it("lässt fehlende Knöpfe als leeren Platz stehen", () => {
    zeigen();
    for (const zeile of screen.getAllByRole("row").slice(1)) {
      expect(within(zeile).getAllByRole("cell")).toHaveLength(3);
    }
  });

  it("sucht ohne Rücksicht auf Umlaute, zeigt die Anzahl und leert mit Esc", async () => {
    zeigen({ suche: true });
    const feld = screen.getByRole("searchbox", { name: "Vereine durchsuchen" });
    await userEvent.type(feld, "grossbach");
    expect(namen()).toEqual(["SG Großbach"]);
    expect(screen.getByText("1 von 3")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(namen()).toHaveLength(3);
  });

  it("sagt, wenn nichts gefunden wurde, und bietet das Leeren an", async () => {
    zeigen({ suche: true });
    await userEvent.type(screen.getByRole("searchbox"), "xyz");
    expect(screen.getByText("Nichts gefunden für „xyz“.")).toBeInTheDocument();
    await userEvent.click(
      screen.getAllByRole("button", { name: "Suche leeren" }).at(-1) as HTMLElement,
    );
    expect(namen()).toHaveLength(3);
  });

  it("gruppiert mit Überschrift und Anzahl und sortiert innerhalb der Gruppe", async () => {
    zeigen({
      gruppe: (v) =>
        v.mitglieder >= 10 ? { id: "gross", titel: "Groß" } : { id: "klein", titel: "Klein" },
    });
    expect(screen.getByRole("columnheader", { name: /Groß.*2 Einträge/ })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Klein.*1 Eintrag/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Mitglieder" }));
    await userEvent.click(screen.getByRole("button", { name: "Mitglieder" }));
    const reihen = screen.getAllByRole("row").map((zeile) => zeile.textContent);
    expect(reihen.findIndex((r) => r?.startsWith("SG Großbach"))).toBeLessThan(
      reihen.findIndex((r) => r?.startsWith("SV Musterstadt")),
    );
  });

  it("meldet die sichtbare Reihenfolge und lässt sich von außen sortieren", () => {
    let gemeldet: string[] = [];
    zeigen({
      sortierung: { spalte: "mitglieder", richtung: "auf" },
      onSortierung: () => {},
      onSichtbar: (zeilen) => {
        gemeldet = zeilen.map((v) => v.name);
      },
    });
    expect(gemeldet).toEqual(["Schützengilde Ärzen", "SV Musterstadt", "SG Großbach"]);
  });
});
