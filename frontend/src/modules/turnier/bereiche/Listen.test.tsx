import { MantineProvider } from "@mantine/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { erstelleQueryClient } from "../../../app/queryClient";
import { apiAttrappe } from "../../../test/app";
import { theme } from "../../../theme";
import { beispielTurnier, TURNIER_ID } from "../testdaten";
import type { TurnierUebersicht } from "../typen";
import { Klassen } from "./Klassen";
import { Staende } from "./Staende";

function zeige(inhalt: ReactNode) {
  const queryClient = erstelleQueryClient({ wiederholen: false });
  return render(
    <MantineProvider theme={theme}>
      <QueryClientProvider client={queryClient}>{inhalt}</QueryClientProvider>
    </MantineProvider>,
  );
}

function mitZweiStaenden(): TurnierUebersicht {
  const turnier = beispielTurnier();
  return {
    ...turnier,
    ranges: [
      ...turnier.ranges,
      {
        id: "66666666-6666-4666-8666-666666666666",
        tournament_id: TURNIER_ID,
        name: "25-m-Stand",
        lane_count: 5,
        sort: 1,
      },
    ],
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("Listen der Einrichtung (DESIGN.md → Listen, Ausnahme Reihenfolge)", () => {
  it("zeigt Schießstände als Tabelle mit festen Spalten, ohne Sortierknöpfe", () => {
    apiAttrappe({});
    zeige(<Staende turnier={mitZweiStaenden()} gesperrt={false} />);
    const tabelle = screen.getByRole("table", { name: "Schießstände" });
    const koepfe = within(tabelle)
      .getAllByRole("columnheader")
      .map((kopf) => kopf.textContent);
    expect(koepfe.slice(0, 3)).toEqual(["Schießstand", "Schützenstände", "Wettbewerbe"]);
    expect(within(tabelle).queryByRole("button", { name: /Schießstand/ })).toBeNull();
    const zeilen = within(tabelle).getAllByRole("row").slice(1);
    expect(zeilen.map((zeile) => within(zeile).getAllByRole("cell")[0]?.textContent)).toEqual([
      "15-m-Stand",
      "25-m-Stand",
    ]);
    expect(screen.getByRole("button", { name: "„15-m-Stand“ nach oben" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "„15-m-Stand“ nach unten" })).toBeEnabled();
  });

  it("hat bei einem Stand keinen Platz für Reihenfolge-Knöpfe", () => {
    apiAttrappe({});
    zeige(<Staende turnier={beispielTurnier()} gesperrt={false} />);
    expect(screen.queryByRole("button", { name: /nach oben/ })).toBeNull();
    expect(screen.getByRole("button", { name: "„15-m-Stand“ bearbeiten" })).toBeEnabled();
  });

  it("bearbeitet einen Stand in der Unterzeile; Abbrechen bringt den Fokus zurück", async () => {
    apiAttrappe({});
    zeige(<Staende turnier={beispielTurnier()} gesperrt={false} />);
    const knopf = screen.getByRole("button", { name: "„15-m-Stand“ bearbeiten" });
    await userEvent.click(knopf);
    expect(knopf).toHaveAttribute("aria-expanded", "true");
    const formular = screen.getByRole("form", { name: "„15-m-Stand“ bearbeiten" });
    expect(within(formular).getByLabelText("Name")).toHaveFocus();
    expect(within(formular).getByLabelText("Name")).toHaveValue("15-m-Stand");
    await userEvent.click(within(formular).getByRole("button", { name: "Abbrechen" }));
    expect(screen.queryByRole("form")).toBeNull();
    expect(knopf).toHaveFocus();
    expect(knopf).toHaveAttribute("aria-expanded", "false");
  });

  it("sperrt Knöpfe der Klassen, wenn das Turnier gesperrt ist", () => {
    apiAttrappe({});
    zeige(<Klassen turnier={beispielTurnier()} gesperrt />);
    const tabelle = screen.getByRole("table", { name: "Klassen" });
    expect(within(tabelle).getAllByRole("columnheader")[1]).toHaveTextContent("Klasse");
    expect(within(tabelle).getByText("Seniorenklasse")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "„Seniorenklasse“ bearbeiten" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "„Seniorenklasse“ löschen" })).toBeDisabled();
  });

  it("öffnet das Bearbeiten einer Klasse mit Fokus im Namen", async () => {
    apiAttrappe({});
    zeige(<Klassen turnier={beispielTurnier()} gesperrt={false} />);
    await userEvent.click(screen.getByRole("button", { name: "„Seniorenklasse“ bearbeiten" }));
    const formular = screen.getByRole("form", { name: "„Seniorenklasse“ bearbeiten" });
    expect(within(formular).getByLabelText("Name")).toHaveFocus();
  });
});
