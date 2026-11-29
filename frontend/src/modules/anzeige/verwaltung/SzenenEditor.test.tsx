import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { appsSchluessel, type ServerSzenenArt } from "../../../api/apps";
import { AppProvider } from "../../../app/apps";
import { theme } from "../../../theme";
import { apps } from "../../apps";
import type { Szene } from "../typen";
import { SzenenEditor, szenenUnvollstaendig } from "./SzenenEditor";

// Das automatisch wachsende Textfeld des Hinweises hört auf `document.fonts`; jsdom kennt es nicht.
if (!("fonts" in document)) {
  Object.defineProperty(document, "fonts", {
    value: { addEventListener: () => {}, removeEventListener: () => {} },
  });
}

const art = (kind: string, app: string, available = true): ServerSzenenArt =>
  ({ kind, app, app_title: app, available, title_default: null }) as ServerSzenenArt;

function zeige(szenen: Szene[], server?: ServerSzenenArt[]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(appsSchluessel.apps, []);
  if (server) queryClient.setQueryData(appsSchluessel.szenenArten, server);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 404 })),
  );
  const onAendern = vi.fn();
  render(
    <MantineProvider theme={theme} env="test">
      <QueryClientProvider client={queryClient}>
        <AppProvider value={apps}>
          <SzenenEditor szenen={szenen} uebersicht={undefined} felder={[]} onAendern={onAendern} />
        </AppProvider>
      </QueryClientProvider>
    </MantineProvider>,
  );
  return onAendern;
}

const LIVE: Szene = {
  id: "live",
  kind: "live_ranking",
  seconds: 20,
  title: null,
  competition_ids: [],
  class_ids: [],
  rows: 10,
  show_running: true,
  show_aborted: false,
};

describe("Szenen-Editor nach Herkunft", () => {
  it("„Ansicht hinzufügen“ gruppiert nach Modul, die eigenen Ansichten der Anzeige zuletzt", async () => {
    const onAendern = zeige([]);
    await userEvent.click(screen.getByRole("button", { name: "Ansicht hinzufügen" }));
    const menue = await screen.findByRole("menu");
    const text = menue.textContent ?? "";
    expect(text.indexOf("Turniere")).toBeLessThan(text.indexOf("Live-Wertung"));
    expect(text.indexOf("Standanzeige")).toBeLessThan(text.indexOf("Anzeige"));
    expect(text.lastIndexOf("Anzeige")).toBeLessThan(text.indexOf("Hinweis"));
    expect(within(menue).getByText("Rangliste, während geschossen wird")).toBeInTheDocument();
    await userEvent.click(within(menue).getByRole("menuitem", { name: /^Hinweis/ }));
    expect(onAendern).toHaveBeenCalledWith([
      expect.objectContaining({ kind: "notice", id: "hinweis" }),
    ]);
  });

  it("die Karte nennt die Herkunft, nur bei fremden Ansichten", () => {
    zeige([
      LIVE,
      { id: "hinweis", kind: "notice", seconds: 20, title: null, heading: "Pause", text: "" },
    ]);
    expect(screen.getAllByText("aus Turniere")).toHaveLength(1);
    expect(screen.queryByText("aus Anzeige")).not.toBeInTheDocument();
  });

  it("ist Turniere ausgeschaltet: Gruppe gesperrt, Karte gekennzeichnet, Felder ausgeblendet", async () => {
    const server = [
      art("live_ranking", "turniere", false),
      art("startlist", "turniere", false),
      art("winners", "turniere", false),
      art("range", "turniere", false),
      art("notice", "anzeige"),
    ];
    zeige([LIVE], server);
    expect(screen.getByText("Nicht verfügbar")).toBeInTheDocument();
    expect(screen.getByText(/Das Modul ist ausgeschaltet/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Zeilen je Klasse")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Überschrift")).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Ansicht hinzufügen" }));
    const menue = await screen.findByRole("menu");
    expect(
      within(menue).getByText("Ausgeschaltet – keine Ansichten verfügbar"),
    ).toBeInTheDocument();
    expect(within(menue).queryByText("Live-Wertung")).not.toBeInTheDocument();
    expect(within(menue).getByRole("menuitem", { name: /^Hinweis/ })).toBeEnabled();
  });

  it("nicht verfügbare Ansichten blockieren das Speichern nicht", () => {
    const stand: Szene = {
      id: "stand",
      kind: "range",
      seconds: 20,
      title: null,
      range_id: "",
      next_count: 4,
      show_procedure: true,
    };
    expect(szenenUnvollstaendig([stand])).toBe(true);
    expect(szenenUnvollstaendig([stand], (kind) => kind !== "range")).toBe(false);
  });
});
