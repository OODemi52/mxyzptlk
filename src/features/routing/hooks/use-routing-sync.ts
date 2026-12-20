import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";

import { fetchRoutingSnapshot } from "@/services/api/routing";
import { useRoutingStore } from "../stores/routing-store";

export function useRoutingSync() {
  const setSnapshot = useRoutingStore((store) => store.setSnapshot);

  const { data, isLoading, error } = useQuery({
    queryKey: ["routing-snapshot"],
    queryFn: fetchRoutingSnapshot,
    staleTime: Infinity,
  });

  useEffect(() => {
    // Bootstrap only. A delayed query effect must never replay a cached
    // snapshot over a newer control edit or a transaction's fresh read.
    if (data && !useRoutingStore.getState().snapshot) {
      setSnapshot(data);
    }
  }, [data, setSnapshot]);

  return { isLoading, error };
}
