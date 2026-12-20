import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";

import { fetchMuteGroupsSnapshot } from "@/services/api/mute-groups";
import { useMuteGroupsStore } from "../stores/mute-groups-store";

export function useMuteGroupsSync() {
  const setSnapshot = useMuteGroupsStore((store) => store.setSnapshot);

  const { data, isLoading, error } = useQuery({
    queryKey: ["mute-groups-snapshot"],
    queryFn: fetchMuteGroupsSnapshot,
  });

  useEffect(() => {
    if (data) {
      setSnapshot(data);
    }
  }, [data, setSnapshot]);

  return { isLoading, error };
}
