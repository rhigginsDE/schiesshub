import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it } from "vitest";
import type { ImportBericht } from "./api";
import { ImportSeite } from "./ImportSeite";
import { renderAnsicht, serverAttrappe, VEREIN_HUBERTUS, VEREIN_TELL } from "./testhilfe";
import { VereineSeite } from "./VereineSeite";

beforeAll(() => {
  Element.prototype.scrollIntoView ??= () => {};
});

describe("Vereine", () => {
  it("führt zwei Vereine nach klarer Bestätigung zusammen", async () => {
    const doppelt = {
      ...VEREIN_TELL,
      id: "33333333-3333-4333-8333-333333333333",
      name: "Schützenverein Tell",
      short: null,
      person_count: 3,
    };
    const aufrufe = serverAttrappe({
      "GET /clubs": { inhalt: [VEREIN_TELL, doppelt, VEREIN_HUBERTUS] },
      [`POST /clubs/${doppelt.id}/merge`]: { inhalt: { ...VEREIN_TELL, person_count: 5 } },
    });
    renderAnsicht(() => <VereineSeite />);

    expect(await screen.findByText("3 Vereine")).toBeInTheDocument();
    const zeile = screen.getByText("Schützenverein Tell").closest("tr") as HTMLElement;
    expect(within(zeile).getByText("3")).toBeInTheDocument();
    await userEvent.click(within(zeile).getByRole("button", { name: /Zusammenführen/ }));

    const dialog = await screen.findByRole("dialog");
    const ziel = within(dialog).getByPlaceholderText("Zielverein wählen");
    await userEvent.click(ziel);
    await userEvent.keyboard("Muster{ArrowDown}{Enter}");
    expect(
      await within(dialog).findByText(
        "Alle 3 Personen aus „Schützenverein Tell“ gehören danach zu „SV Tell Musterstadt“. „Schützenverein Tell“ wird gelöscht. Das lässt sich nicht rückgängig machen.",
      ),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", {
        name: "„Schützenverein Tell“ in „SV Tell Musterstadt“ zusammenführen",
      }),
    );
    expect(
      await screen.findByText("„Schützenverein Tell“ ist jetzt Teil von „SV Tell Musterstadt“."),
    ).toBeInTheDocument();
    expect(aufrufe.find((a) => a.methode === "POST")?.inhalt).toEqual({ into_id: VEREIN_TELL.id });
  });

  it("bietet bei einem Verein mit Personen statt Löschen das Zusammenführen an", async () => {
    serverAttrappe({ "GET /clubs": { inhalt: [VEREIN_TELL, VEREIN_HUBERTUS] } });
    renderAnsicht(() => <VereineSeite />);
    const zeile = (await screen.findByText("SSV Hubertus Altdorf")).closest("tr") as HTMLElement;
    await userEvent.click(within(zeile).getByRole("button", { name: /Löschen/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/hat noch eine Person/)).toBeInTheDocument();
    expect(within(dialog).getByText("Verein hat noch Personen")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Zusammenführen …" })).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: "Verein löschen" }),
    ).not.toBeInTheDocument();
  });

  it("sortiert nach Name und auf Klick nach Personen", async () => {
    serverAttrappe({ "GET /clubs": { inhalt: [VEREIN_TELL, VEREIN_HUBERTUS] } });
    renderAnsicht(() => <VereineSeite />);
    await screen.findByText("SSV Hubertus Altdorf");
    const namen = () =>
      screen
        .getAllByRole("row")
        .slice(1)
        .map((zeile) => within(zeile).getAllByRole("cell")[0]?.textContent);
    expect(namen()).toEqual(["SSV Hubertus Altdorf", "SV Tell Musterstadt"]);
    await userEvent.click(screen.getByRole("button", { name: "Personen" }));
    await userEvent.click(screen.getByRole("button", { name: "Personen" }));
    expect(namen()).toEqual(["SV Tell Musterstadt", "SSV Hubertus Altdorf"]);
  });

  it("benennt um und meldet einen vergebenen Namen", async () => {
    serverAttrappe({
      "GET /clubs": { inhalt: [VEREIN_TELL, VEREIN_HUBERTUS] },
      [`PATCH /clubs/${VEREIN_HUBERTUS.id}`]: {
        status: 409,
        inhalt: { detail: "Einen Verein mit dem Namen „SV Tell Musterstadt“ gibt es schon." },
      },
    });
    renderAnsicht(() => <VereineSeite />);
    const zeile = (await screen.findByText("SSV Hubertus Altdorf")).closest("tr") as HTMLElement;
    await userEvent.click(within(zeile).getByRole("button", { name: /Bearbeiten/ }));
    const feld = screen.getByDisplayValue("SSV Hubertus Altdorf");
    await userEvent.clear(feld);
    await userEvent.type(feld, "SV Tell Musterstadt{Enter}");
    expect(await screen.findByText(/gibt es schon/)).toBeInTheDocument();
  });
});

describe("Import", () => {
  const vorschau: ImportBericht = {
    dry_run: true,
    new: 2,
    duplicate: 1,
    error: 1,
    new_clubs: ["SGi Neustadt 1862"],
    rows: [
      { line: 2, status: "new", message: null, person_id: null },
      {
        line: 3,
        status: "duplicate",
        message: null,
        person_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      },
      { line: 4, status: "error", message: "Der Name fehlt.", person_id: null },
      { line: 5, status: "new", message: null, person_id: null },
    ],
  };
  const csv =
    "Name;Verein\nPetra Lang;SGi Neustadt 1862\nMarkus Brandt;SV Tell Musterstadt\n;SV Tell Musterstadt\nAndreas Wolf;SV Tell Musterstadt\n";

  it("prüft zuerst (dry_run) und importiert erst nach Bestätigung", async () => {
    const aufrufe = serverAttrappe({
      "POST /persons/import?dry_run=true": { inhalt: vorschau },
      "POST /persons/import?dry_run=false": { inhalt: { ...vorschau, dry_run: false } },
    });
    renderAnsicht(() => <ImportSeite />);

    const datei = new File([csv], "personen.csv", { type: "text/csv" });
    await screen.findByRole("region", { name: "Datei wählen" });
    const eingabe = document.querySelector("input[type=file]") as HTMLInputElement;
    await userEvent.upload(eingabe, datei);

    expect(await screen.findByText("Petra Lang")).toBeInTheDocument();
    expect(aufrufe.map((a) => `${a.methode} ${a.pfad}`)).toEqual([
      "POST /persons/import?dry_run=true",
    ]);
    expect(screen.getByText("2 neu")).toBeInTheDocument();
    expect(screen.getByText("1 Dublette")).toBeInTheDocument();
    expect(screen.getByText("Neuer Verein: SGi Neustadt 1862")).toBeInTheDocument();
    expect(screen.getByText("Der Name fehlt.")).toBeInTheDocument();
    expect(screen.getByText("Gibt es schon im selben Verein.")).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("checkbox", { name: "Nur Dubletten und Fehler zeigen" }),
    );
    expect(screen.queryByText("Petra Lang")).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("checkbox", { name: "Nur Dubletten und Fehler zeigen" }),
    );
    // Standard: Reihenfolge der Datei; nach Ergebnis sortiert stehen Fehler vor Dubletten.
    const zeilenNr = () =>
      screen
        .getAllByRole("row")
        .slice(1)
        .map((zeile) => within(zeile).getAllByRole("cell")[0]?.textContent?.replace(/\D/g, ""));
    expect(zeilenNr()).toEqual(["2", "3", "4", "5"]);
    await userEvent.click(screen.getByRole("button", { name: "Ergebnis" }));
    expect(zeilenNr()).toEqual(["4", "3", "2", "5"]);

    await userEvent.click(screen.getByRole("button", { name: "2 Personen importieren" }));
    expect(await screen.findByText("2 Personen importiert.")).toBeInTheDocument();
    expect(aufrufe.at(-1)?.pfad).toBe("/persons/import?dry_run=false");
  });

  it("erklärt eine abgelehnte Datei in Klartext mit Abhilfe, ohne technische Angabe", async () => {
    serverAttrappe({
      "POST /persons/import?dry_run=true": {
        status: 400,
        inhalt: {
          detail: "Die Datei ist nicht in UTF-8 kodiert. Bitte als „CSV UTF-8“ speichern.",
        },
      },
    });
    renderAnsicht(() => <ImportSeite />);
    const ablage = await screen.findByRole("region", { name: "Datei wählen" });
    fireEvent.drop(ablage, {
      dataTransfer: {
        files: [new File(["Name;Verein\nA;B\n"], "liste.csv", { type: "text/csv" })],
      },
    });
    expect(await screen.findByText("Die Datei lässt sich nicht importieren")).toBeInTheDocument();
    expect(screen.getByText(/Excel unter Windows/)).toBeInTheDocument();
    expect(screen.getByText(/CSV UTF-8 \(durch Trennzeichen getrennt\)/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Andere Datei wählen" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Erneut versuchen" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Technische Angabe/)).not.toBeInTheDocument();
  });

  it("rät bei getrennten Spalten Vorname/Nachname, sie zu „Name“ zusammenzufassen", async () => {
    serverAttrappe({
      "POST /persons/import?dry_run=true": {
        status: 400,
        inhalt: { detail: "Die Spalte „Vorname“ ist unbekannt. Erlaubt sind: name/Name." },
      },
    });
    renderAnsicht(() => <ImportSeite />);
    const ablage = await screen.findByRole("region", { name: "Datei wählen" });
    fireEvent.drop(ablage, {
      dataTransfer: {
        files: [new File(["Vorname;Nachname\nA;B\n"], "liste.csv", { type: "text/csv" })],
      },
    });
    expect(
      await screen.findByText("Die Spalte „Vorname“ kennt Schiesshub nicht."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText(/zusammen in einer Spalte „Name“/)).toBeInTheDocument(),
    );
  });

  it("lehnt Dateien ohne CSV-Endung ab, ohne den Server zu fragen", async () => {
    const aufrufe = serverAttrappe({});
    renderAnsicht(() => <ImportSeite />);
    await screen.findByRole("region", { name: "Datei wählen" });
    const eingabe = document.querySelector("input[type=file]") as HTMLInputElement;
    await userEvent.upload(eingabe, new File(["x"], "bild.png", { type: "image/png" }), {
      applyAccept: false,
    });
    expect(
      await screen.findByText("Bitte eine CSV-Datei wählen (Endung .csv)."),
    ).toBeInTheDocument();
    expect(aufrufe).toHaveLength(0);
  });
});
