import { describe, expect, it } from "vitest";
import { canTransition, VM_TRANSITIONS, type VmStatus } from "./compute-provider";

const TERMINAL: VmStatus[] = ["DESTROYED"];

describe("VM lifecycle", () => {
  it("allows the happy path", () => {
    const path: VmStatus[] = [
      "CREATING",
      "CREATED",
      "BOOTING",
      "READY",
      "RUNNING",
      "IDLE",
      "STOPPING",
      "STOPPED",
      "DESTROYING",
      "DESTROYED",
    ];
    for (let i = 0; i < path.length - 1; i++) {
      expect(canTransition(path[i]!, path[i + 1]!)).toBe(true);
    }
  });

  it("forbids skipping destroy", () => {
    expect(canTransition("RUNNING", "DESTROYED")).toBe(false);
  });

  it("has no exits from DESTROYED", () => {
    expect(VM_TRANSITIONS.DESTROYED).toEqual([]);
  });

  it("defines transitions for every status", () => {
    for (const status of Object.keys(VM_TRANSITIONS) as VmStatus[]) {
      if (!TERMINAL.includes(status)) {
        expect(VM_TRANSITIONS[status].length).toBeGreaterThan(0);
      }
    }
  });
});
