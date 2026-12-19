import { describe, expect, it } from "vitest";
import { discordUnlocks } from "./session";

describe("Discord step", () => {
  it("only lets people in after they join", () => {
    expect(discordUnlocks("joined")).toBe(true);
    for (const s of ["pending", "later", "dismissed"] as const) expect(discordUnlocks(s)).toBe(false);
  });
});
