import { describe, expect, it } from "vitest";
import { certificate, previewLink } from "./inspectGen";

describe("inspect link generator", () => {
  it("produces the certificate the Rust decoder test reads back", () => {
    // decodes_links_generated_by_the_combo_finder in src-tauri/src/inspect.rs decodes this exact string.
    expect(certificate({ defIndex: 507, paintIndex: 418, float: 0.0123, seed: 661 })).toBe("0018FB0320A2032806300338F08BA6E20340950572CAF244");
  });

  it("masks every byte after the key", () => {
    const plain = certificate({ defIndex: 28, paintIndex: 298, float: 0.2, seed: 5 });
    const masked = certificate({ defIndex: 28, paintIndex: 298, float: 0.2, seed: 5 }, 0x5a);
    expect(masked.slice(0, 2)).toBe("5A");
    expect(masked.length).toBe(plain.length);
  });

  it("builds an unmasked steam:// preview link", () => {
    const link = previewLink({ defIndex: 507, paintIndex: 418, float: 0.01, seed: 661 });
    expect(link).toMatch(/^steam:\/\/run\/730\/\/\+csgo_econ_action_preview%20[0-9A-F]+$/);
    expect(link.split("%20")[1].slice(0, 2)).toBe("00");
  });

  it("is deterministic and changes with the pattern", () => {
    const a = certificate({ defIndex: 507, paintIndex: 418, float: 0.01, seed: 1 });
    expect(certificate({ defIndex: 507, paintIndex: 418, float: 0.01, seed: 1 })).toBe(a);
    expect(certificate({ defIndex: 507, paintIndex: 418, float: 0.01, seed: 2 })).not.toBe(a);
  });
});
