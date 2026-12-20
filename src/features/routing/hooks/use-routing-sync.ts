import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";

import { fetchRoutingSnapshot } from "@/services/api/routing";
import { useRoutingStore } from "../stores/routing-store";

export function useRoutingSync() {
  const setSnapshot = useRoutingStore((store) => store.setSnapshot);

  const { data, isLoading, error } = useQuery({
    queryKey: ["routing-snapshot"],
    queryFn: fetchRoutingSnapshot,
  });

  useEffect(() => {
    if (data) {
      setSnapshot(data);
    }
  }, [data, setSnapshot]);

  return { isLoading, error };
}
