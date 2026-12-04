export const FARM_MAX_CROPS = 12;
export const FARM_PLOT_POINTS = [
  { x: 0.27, y: 0.39 }, { x: 0.38, y: 0.37 }, { x: 0.49, y: 0.35 }, { x: 0.60, y: 0.34 },
  { x: 0.22, y: 0.48 }, { x: 0.33, y: 0.46 }, { x: 0.44, y: 0.44 }, { x: 0.55, y: 0.42 },
  { x: 0.18, y: 0.57 }, { x: 0.29, y: 0.55 }, { x: 0.40, y: 0.53 }, { x: 0.51, y: 0.51 },
] as const;

export function farmBeaverCount(planted: number) {
  return Math.min(FARM_MAX_CROPS, Math.ceil(Math.max(0, planted) * 0.8));
}

export function farmNightSeed(roomCode: string, night: number) {
  let seed = Math.imul(night, 0x45d9f3b);
  for (const character of roomCode) seed = Math.imul(seed ^ character.charCodeAt(0), 0x45d9f3b);
  return (seed ^ (seed >>> 16)) >>> 0;
}
