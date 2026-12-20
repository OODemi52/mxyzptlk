import { useQuery } from "@tanstack/react-query";

import { fetchPlaybackStatus } from "@/services/api/recording";

export const PLAYBACK_STATUS_KEY = ["playback-status"] as const;

// PlaybackIndicator is the sole polling observer. Controls share its cache.
export function usePlaybackStatus({ poll = false }: { poll?: boolean } = {}) {
  return useQuery({
    queryKey: PLAYBACK_STATUS_KEY,
    queryFn: fetchPlaybackStatus,
    staleTime: 500,
    retry: false,
    refetchInterval: poll ? 500 : false,
    refetchIntervalInBackground: false,
  });
}
