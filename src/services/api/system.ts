import { invokeTauri } from "./_client";

export async function getLogDir(): Promise<string> {
  return invokeTauri("get_log_dir", null);
}
