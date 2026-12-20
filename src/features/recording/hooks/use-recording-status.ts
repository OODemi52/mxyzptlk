import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { fetchRecordingStatus } from "@/services/api/recording";

export const RECORDING_STATUS_KEY = ["recording-status"] as const;
export const RECORDING_SESSIONS_KEY = ["recording-sessions"] as const;

// Mount one polling observer in the persistent console indicator. Pages read
// the same query without creating more timer loops; hidden windows stop polling.
export function useRecordingStatus({ poll = false }: { poll?: boolean } = {}) {
  const client = useQueryClient();
  const wasActive = useRef(false);
  const query = useQuery({
    queryKey: RECORDING_STATUS_KEY,
    queryFn: fetchRecordingStatus,
    staleTime: 500,
    retry: false,
    refetchInterval: poll ? 500 : false,
    refetchIntervalInBackground: false,
  });
  const active = !!(query.data?.recording || query.data?.finishing);

  useEffect(() => {
    if (!poll) return;
    if (wasActive.current && !active) {
      void client.invalidateQueries({ queryKey: RECORDING_SESSIONS_KEY });
    }
    wasActive.current = active;
  }, [active, client, poll]);

  return query;
}
