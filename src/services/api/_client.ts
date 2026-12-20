import { invoke, isTauri } from "@tauri-apps/api/core";
import type { InvokeArgs } from "@tauri-apps/api/core";

import { CommandArgs, CommandReturn } from "@/types/ipc-commands";

const isTauriAvailable = () => {
  try {
    return isTauri();
  } catch {
    return false;
  }
};

export class TauriUnavailableError extends Error {
  constructor(command: string) {
    super(
      `Tauri IPC is unavailable for "${command}". Run the app with "tauri dev" or a built bundle.`,
    );
    this.name = "TauriUnavailableError";
  }
}

export async function invokeTauri<TCmd extends keyof CommandArgs>(
  ...args: CommandArgs[TCmd] extends undefined
    ? [command: TCmd]
    : [command: TCmd, args: CommandArgs[TCmd]]
): Promise<CommandReturn[TCmd]> {
  const [command, commandArgs] = args;
  const hasArgs = commandArgs !== undefined && commandArgs !== null;

  if (!isTauriAvailable()) {
    throw new TauriUnavailableError(String(command));
  }

  try {
    const invokeArgs = (hasArgs ? commandArgs : undefined) as InvokeArgs | undefined;
    return (await invoke(command, invokeArgs)) as CommandReturn[TCmd];
  } catch (error) {
    // Profile contents, paths, device IDs and patch arrays don't belong in
    // the status bar. Keep the failing operation and the actionable error.
    throw new Error(`[${command}]: ${String(error)}`);
  }
}
