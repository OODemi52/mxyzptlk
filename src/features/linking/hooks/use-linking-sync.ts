import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";

import { fetchLinkingSnapshot } from "@/services/api/linking";
import { useLinkingStore } from "../stores/linking-store";

export function useLinkingSync() {
  const setSnapshot = useLinkingStore((store) => store.setSnapshot);

  const { data, isLoading, error } = useQuery({
    queryKey: ["linking-snapshot"],
    queryFn: fetchLinkingSnapshot,
    staleTime: Infinity,
  });

  useEffect(() => {
    // Bootstrap only. A delayed query effect must never replay a cached
    // snapshot over a newer control edit or a transaction's fresh read.
    if (data && !useLinkingStore.getState().snapshot) {
      setSnapshot(data);
    }
  }, [data, setSnapshot]);

  return { isLoading, error };
}
