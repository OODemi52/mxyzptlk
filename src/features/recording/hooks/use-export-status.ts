import { useQuery } from "@tanstack/react-query";

import { fetchExportStatus } from "@/services/api/recording";

export const EXPORT_STATUS_KEY = ["recording-export"] as const;

// Read once on mount to recover an export after a WebView reload. Only the
// persistent PlaybackIndicator polls, and only while work is active.
export function useExportStatus({ poll = false }: { poll?: boolean } = {}) {
  return useQuery({
    queryKey: EXPORT_STATUS_KEY,
    queryFn: fetchExportStatus,
    staleTime: 500,
    retry: false,
    refetchInterval: (query) => poll && (query.state.data?.exporting || query.state.data?.cancelling) ? 500 : false,
    refetchIntervalInBackground: false,
  });
}
