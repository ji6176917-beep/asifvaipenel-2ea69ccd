import { describe, expect, it } from "vitest";
import { p2pAutoOn } from "@/lib/p2p-mode";

describe("BDT P2P payment mode", () => {
  it("is manual until the admin turns the automatic gateway on", () => {
    expect(p2pAutoOn(null)).toBe(false);
    expect(p2pAutoOn(undefined)).toBe(false);
    expect(p2pAutoOn({})).toBe(false);
    expect(p2pAutoOn({ p2p_auto: null })).toBe(false);
    expect(p2pAutoOn({ p2p_auto: false })).toBe(false);
  });
  it("uses the automatic gateway only when the admin switch is on", () => {
    expect(p2pAutoOn({ p2p_auto: true })).toBe(true);
  });
});
