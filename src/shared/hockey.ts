// Coordinates in the rink's frame. Blue defends the gate end.
export const GOAL_X = 14, POST = 1.85, MATCH_SECONDS = 180;
export interface Hockey {
  rink: number;
  phase: 'queue' | 'faceoff' | 'live' | 'goal' | 'final';
  players: number[]; // ped IDs, alternating blue and red
  score: [number, number];
  seconds: number;
  countdown: number;
  owner: number; // ped ID, zero for loose
  x: number;
  y: number;
}
