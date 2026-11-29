import { localStorageColorSchemeManager, MantineProvider } from "@mantine/core";
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { type AppManifest, AppProvider } from "./app/apps";
import { type ModulManifest, ModulProvider } from "./app/modul";
import type { AppRouter } from "./app/router";
import { apps as alleApps } from "./modules/apps";
import { cssVariablesResolver, FARBSCHEMA_SCHLUESSEL, theme } from "./theme";

const farbschemaSpeicher = localStorageColorSchemeManager({ key: FARBSCHEMA_SCHLUESSEL });

interface AppProps {
  router: AppRouter;
  queryClient: QueryClient;
  module: ModulManifest[];
  /** Apps (Module) über den Stationen; Standard: `src/modules/apps.ts` */
  apps?: AppManifest[];
}

/** Stellt Theme, Daten-Cache, App- und Modul-Liste und Router bereit. */
export function App({ router, queryClient, module, apps = alleApps }: AppProps) {
  return (
    <MantineProvider
      theme={theme}
      cssVariablesResolver={cssVariablesResolver}
      colorSchemeManager={farbschemaSpeicher}
      defaultColorScheme="dark"
    >
      <QueryClientProvider client={queryClient}>
        <AppProvider value={apps}>
          <ModulProvider value={module}>
            <RouterProvider router={router} />
          </ModulProvider>
        </AppProvider>
      </QueryClientProvider>
    </MantineProvider>
  );
}
