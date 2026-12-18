// Opens links in the user's default browser through the Tauri opener plugin.
import { openUrl } from "@tauri-apps/plugin-opener";

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function openExternal(url: string) {
  if (isTauri()) {
    await openUrl(url);
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}
