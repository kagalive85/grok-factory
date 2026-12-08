import { createState } from "./sim.ts";
import type { Camera, Dir, State, ToolId } from "./types.ts";
import { CENTER, TILE } from "./types.ts";

export type Cell = { x: number; y: number };

export type Session = {
  sim: State;
  camera: Camera;
  tool: ToolId;
  dir: Dir;
  selected: Cell | null;
  paused: boolean;
  mute: boolean;
  coach: number;
  dismissedCoach: boolean;
  pendingTunnel: Cell | null;
  hover: Cell | null;
  victoryOpen: boolean;
  panMode: boolean;
  fitted: boolean;
};

export function freshSession(seed: number): Session {
  return {
    sim: createState(seed),
    camera: { x: (CENTER + 0.5) * TILE, y: (CENTER + 0.5) * TILE, zoom: 1 },
    tool: "miner",
    dir: 1,
    selected: null,
    paused: false,
    mute: false,
    coach: 0,
    dismissedCoach: false,
    pendingTunnel: null,
    hover: null,
    victoryOpen: false,
    panMode: false,
    fitted: false,
  };
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 0x100000000);
}
