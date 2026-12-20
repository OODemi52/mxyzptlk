import { useCallback } from "react";
import { openPath } from "@tauri-apps/plugin-opener";

import { getLogDir } from "@/services/api/system";

export function useOpenLogs() {
  return useCallback(async () => {
    try {
      const logDir = await getLogDir();
      await openPath(logDir);
    } catch (error) {
      console.error(error);
    }
  }, []);
}
