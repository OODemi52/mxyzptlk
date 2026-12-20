import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { queryDefaults } from "./services/query-defaults";

export const appQueryClient = new QueryClient({ defaultOptions: queryDefaults });

export function Provider({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={appQueryClient}>{children}</QueryClientProvider>
  );
}
