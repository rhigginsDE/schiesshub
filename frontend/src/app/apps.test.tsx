import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { apiAttrappe, renderApp } from "../test/app";

const HEALTH = { status: "ok", version: "0.1.0", db: "ok", katalog: null };
const OFFEN = {
  setup_required: false,
  auth_enforced: false,
  device: null,
  user: null,
  role: null,
  permissions: [],
};

function mitRolle(name: string, permissions: string[]) {
  return {
    ...OFFEN,
    auth_enforced: true,
    device: { id: "g1", name: "Tablet", default_role_id: null },
    user: { id: "p1", name: "H. Berger" },
    role: { id: "r1", name },
    permissions,
    pin_min_length: 4,
    max_failed_logins: 5,
    lockout_minutes: 5,
  };
}

const app = (id: string, enabled = true) => ({
  id,
  title: id,
  description: "",
  order: 10,
  enabled,
  modules: [],
});

afterEach(() => localStorage.clear());

/**
 * Öffnet das Kachelmenü. Mantine benennt den Dialog nach seinem Knopf („Modul wechseln, aktiv: …“);
 * `hidden`, weil jsdom keine Maße kennt und Mantine ein scheinbar verdecktes Menü ausblendet.
 */
async function oeffneMenue(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /Modul wechseln/ }));
  return screen.findByRole("dialog", { hidden: true });
}

describe("Modulwechsel in der Kopfzeile", () => {
  it("eine Rolle mit nur einem Modul und ohne System sieht keinen Knopf, die Kopfzeile bleibt wie gehabt", async () => {
    apiAttrappe({
      "/health": HEALTH,
      "/auth/status": mitRolle("Kasse", [
        "entry.read",
        "entry.edit",
        "person.read",
        "tournament.read",
      ]),
      "/tournaments": [],
    });
    renderApp("/");
    const stationen = await screen.findByRole("navigation", { name: "Stationen" });
    expect(within(stationen).getByRole("link", { name: "Anmeldung" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Modul wechseln/ })).not.toBeInTheDocument();
  });

  it("mit mehreren Modulen: Knopf mit aktivem Modul, Kachelmenü mit Modulen und System", async () => {
    apiAttrappe({ "/health": HEALTH, "/auth/status": OFFEN, "/tournaments": [] });
    const user = userEvent.setup();
    renderApp("/anmeldung");
    const knopf = await screen.findByRole("button", { name: "Modul wechseln, aktiv: Turniere" });
    expect(knopf).toHaveAttribute("aria-haspopup", "dialog");
    // Nur die Stationen des aktiven Moduls; System steht nicht mehr in der Leiste.
    const stationen = screen.getByRole("navigation", { name: "Stationen in Turniere" });
    expect(within(stationen).queryByText("System")).not.toBeInTheDocument();
    expect(within(stationen).queryByText("Anzeigen")).not.toBeInTheDocument();

    const menue = await oeffneMenue(user);
    const turniere = await within(menue).findByRole("link", { name: /^Turniere/, hidden: true });
    // Aktiv: "true"; ist die Kachel zugleich die offene Seite, setzt der Router "page".
    expect(turniere).toHaveAttribute("aria-current", "page");
    expect(within(menue).getByRole("link", { name: /^Anzeige/, hidden: true })).not.toHaveAttribute(
      "aria-current",
    );
    expect(turniere).toHaveAttribute("href", "/anmeldung");
    const anzeige = within(menue).getByRole("link", { name: /^Anzeige/, hidden: true });
    expect(anzeige).toHaveAttribute("href", "/anzeige");
    expect(
      within(menue).getByRole("heading", { name: "Für alle Module", hidden: true }),
    ).toBeInTheDocument();
    expect(within(menue).getByRole("link", { name: /^System/, hidden: true })).toHaveAttribute(
      "href",
      "/system",
    );

    // Der Knopf schließt das Menü wieder. Fokus, Pfeiltasten und Escape sind im Browser geprüft
    // (jsdom spielt den Übergang des Popovers nicht ab, die Kacheln sind dort nicht fokussierbar).
    await user.click(knopf);
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { hidden: true })).not.toBeInTheDocument(),
    );
  });

  it("die Kachel führt zur zuletzt benutzten Station des Moduls", async () => {
    localStorage.setItem("schiesshub.modul.letzte", JSON.stringify({ turniere: "erfassung" }));
    apiAttrappe({
      "/health": HEALTH,
      "/auth/status": OFFEN,
      "/tournaments": [],
      "/displays": [],
    });
    const user = userEvent.setup();
    renderApp("/anzeige");
    await screen.findByRole("button", { name: "Modul wechseln, aktiv: Anzeige" });
    expect(screen.getByRole("navigation", { name: "Stationen in Anzeige" })).toBeInTheDocument();
    expect(await screen.findByText("Noch keine Anzeige")).toBeInTheDocument();
    const menue = await oeffneMenue(user);
    expect(
      await within(menue).findByRole("link", { name: /^Turniere/, hidden: true }),
    ).toHaveAttribute("href", "/erfassung");
  });

  it("ein ausgeschaltetes Modul fehlt im Menü; seine Adresse sagt, dass es aus ist", async () => {
    apiAttrappe({
      "/health": HEALTH,
      "/auth/status": OFFEN,
      "/tournaments": [],
      "/apps": [app("turniere"), app("anzeige", false)],
    });
    const user = userEvent.setup();
    renderApp("/anzeige");
    expect(
      await screen.findByRole("heading", { name: "Anzeige ist ausgeschaltet" }),
    ).toBeInTheDocument();
    // Turniere und System bleiben: Der Knopf bleibt, die Anzeige fehlt darin.
    const menue = await oeffneMenue(user);
    expect(
      await within(menue).findByRole("link", { name: /^Turniere/, hidden: true }),
    ).toBeInTheDocument();
    expect(
      within(menue).queryByRole("link", { name: /^Anzeige/, hidden: true }),
    ).not.toBeInTheDocument();
  });
});

describe("Startseite nach Modulen", () => {
  it("Weitere Bereiche stehen in Gruppen je Modul, System unter „Für alle Module“", async () => {
    apiAttrappe({ "/health": HEALTH, "/auth/status": OFFEN, "/tournaments": [] });
    renderApp("/");
    const weitere = (await screen.findByRole("heading", { name: "Weitere Bereiche" }))
      .parentElement as HTMLElement;
    const gruppen = within(weitere).getAllByRole("heading", { level: 3 });
    expect(gruppen.map((kopf) => kopf.textContent)).toEqual(["Turniere", "Für alle Module"]);
    const plattform = within(weitere).getByRole("region", { name: "Für alle Module" });
    expect(within(plattform).getByText("System")).toBeInTheDocument();
  });

  it("ohne Leserecht für Turniere: Stationsauswahl je Modul", async () => {
    apiAttrappe({
      "/health": HEALTH,
      "/auth/status": mitRolle("Hallensprecher", ["display.control", "start.read", "start.call"]),
    });
    renderApp("/");
    expect(await screen.findByRole("heading", { name: "Station wählen" })).toBeInTheDocument();
    const koepfe = screen.getAllByRole("heading", { level: 2 }).map((kopf) => kopf.textContent);
    expect(koepfe).toEqual(expect.arrayContaining(["Turniere", "Anzeige"]));
  });
});
