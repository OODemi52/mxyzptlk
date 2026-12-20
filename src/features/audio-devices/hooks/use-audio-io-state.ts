import { useQuery } from "@tanstack/react-query";

import { fetchAudioIoState } from "@/services/api/devices";

export function useAudioIoState() {
  return useQuery({
    queryKey: ["audio-io-state"],
    queryFn: fetchAudioIoState,
    staleTime: 2_500,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });
}
