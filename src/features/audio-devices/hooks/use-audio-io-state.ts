import { useQuery } from "@tanstack/react-query";

import { fetchAudioIoState } from "@/services/api/devices";
import { acceptAudioSnapshot } from "../stores/diagnostics-store";

export function useAudioIoState() {
  return useQuery({
    queryKey: ["audio-io-state"],
    queryFn: async () => acceptAudioSnapshot(await fetchAudioIoState()),
    staleTime: 2_500,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });
}
