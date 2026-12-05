export const DEFAULT_VILLAGE_NAME = "Kuzgun Köyü";

export function seerLookQuota(playerCount: number) {
  return Math.max(1, Math.floor(playerCount / 3));
}
