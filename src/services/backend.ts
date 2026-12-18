// Bridge to the Rust commands. Outside the desktop app (plain browser, tests) services fall back to sample data.
import { invoke } from "@tauri-apps/api/core";

export const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Error raised by a Rust command: `code` is stable, `message` is for people. */
export class BackendError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "BackendError";
  }
}

export async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && "message" in e) {
      throw new BackendError(String((e as { code: unknown }).code), String((e as { message: unknown }).message));
    }
    throw new BackendError("unknown", String(e));
  }
}
