import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";

import { fetchLinkingSnapshot } from "@/services/api/linking";
import { useLinkingStore } from "../stores/linking-store";

export function useLinkingSync() {
  const setSnapshot = useLinkingStore((store) => store.setSnapshot);

  const { data, isLoading, error } = useQuery({
    queryKey: ["linking-snapshot"],
    queryFn: fetchLinkingSnapshot,
  });

  useEffect(() => {
    if (data) {
      setSnapshot(data);
    }
  }, [data, setSnapshot]);

  return { isLoading, error };
}
