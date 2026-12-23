import { BED_COUNT, MAX_POINTS_PER_CROP } from "./night-games";

export const FARM_MAX_CROPS = BED_COUNT;
/** İlk gece az eken oyuncu da sonraki gecelerde oynayabilsin: komşular en az bu kadar fide bırakır. */
export const FARM_MIN_PLANTED = 4;
/** Kunduzlar her şeyi yese de hasat gecesine en az bu kadar ekin kalır. */
export const FARM_MIN_PROTECTED = 2;

export function farmBeaverCount(planted: number) {
  return Math.min(FARM_MAX_CROPS, Math.ceil(Math.max(0, planted) * 0.8));
}

/** Oyuncunun gönderdiği puan, topladığı ekin sayısıyla uyumlu olmalı. */
export function maxFarmPoints(count: number) {
  return count * MAX_POINTS_PER_CROP;
}

export function farmNightSeed(roomCode: string, night: number) {
  let seed = Math.imul(night, 0x45d9f3b);
  for (const character of roomCode) seed = Math.imul(seed ^ character.charCodeAt(0), 0x45d9f3b);
  return (seed ^ (seed >>> 16)) >>> 0;
}
