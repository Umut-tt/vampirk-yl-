export const FARM_MAX_CROPS = 12;
export const FARM_PLOT_POINTS = [
  { x: 0.31, y: 0.31 }, { x: 0.42, y: 0.34 }, { x: 0.53, y: 0.37 },
  { x: 0.25, y: 0.40 }, { x: 0.36, y: 0.43 }, { x: 0.47, y: 0.46 },
  { x: 0.20, y: 0.49 }, { x: 0.31, y: 0.52 }, { x: 0.42, y: 0.55 },
  { x: 0.28, y: 0.58 }, { x: 0.39, y: 0.61 }, { x: 0.50, y: 0.64 },
] as const;

export function farmBeaverCount(planted: number) {
  return Math.min(FARM_MAX_CROPS, Math.ceil(Math.max(0, planted) * 0.8));
}

export function farmNightSeed(roomCode: string, night: number) {
  let seed = Math.imul(night, 0x45d9f3b);
  for (const character of roomCode) seed = Math.imul(seed ^ character.charCodeAt(0), 0x45d9f3b);
  return (seed ^ (seed >>> 16)) >>> 0;
}
