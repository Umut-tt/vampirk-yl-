// Gece tarla oyunlarının kuralları ve zamanlaması. Ekran (NightField) yalnızca bunları çizer;
// aynı tohumla herkes aynı akışı oynar, böylece hasat birinciliği adil olur.

export const BED_COUNT = 12;
/** Bir ekin için alınabilecek en yüksek puan ve oyun sonu bonusunun üst sınırı (sunucu da bunu denetler). */
export const MAX_POINTS_PER_CROP = 25;

/** Tarla oyunu gecenin ortasında oynanır; sonunda seçim yapmak için birkaç saniye kalır. */
export function fieldGameMs(nightSeconds: number) {
  return nightSeconds >= 60 ? 32_000 : nightSeconds >= 45 ? 22_000 : 15_000;
}

function rng(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function shuffledBeds(seed: number, count: number) {
  const random = rng(seed);
  const beds = Array.from({ length: BED_COUNT }, (_, index) => index);
  for (let i = beds.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [beds[i], beds[j]] = [beds[j], beds[i]];
  }
  return beds.slice(0, Math.max(0, Math.min(BED_COUNT, count)));
}

/** Art arda isabetlerde puan artar: 10, 12, 14 … en çok 20. Hızlı davranana 5 puana kadar ek. */
export function hitPoints(combo: number, quickness: number) {
  return 10 + Math.min(5, Math.max(0, combo - 1)) * 2 + Math.round(Math.max(0, Math.min(1, quickness)) * 5);
}

// ── 1. gece: ekim ────────────────────────────────────────────────────────────
// Tohum at → fide susar → damla çıkınca sula. Zamanında sulanmayan tohum kurur, yeniden ekilir.
export const THIRST_WINDOW_MS = 3200;

export function thirstDelay(seed: number, bed: number, attempt: number) {
  return 900 + rng(seed ^ Math.imul(bed + 1, 7919) ^ Math.imul(attempt + 1, 104729))() * 1300;
}

export type SeedBed = { sownAt: number; thirstAt: number; attempt: number } | null;
export type SeedBedStage = "empty" | "sown" | "thirsty" | "dry";

export function seedBedStage(bed: SeedBed, now: number): SeedBedStage {
  if (!bed) return "empty";
  if (now < bed.thirstAt) return "sown";
  return now < bed.thirstAt + THIRST_WINDOW_MS ? "thirsty" : "dry";
}

// ── 2. gece: koruma ──────────────────────────────────────────────────────────
// Kunduzlar kenardan gelir, ekine ulaşır, kemirir. Yolda ya da kemirirken dokunulursa kaçar.
export interface BeaverRun {
  id: number;
  bed: number;
  fromLeft: boolean;
  spawnAt: number;
  arriveAt: number;
  eatAt: number;
}

export function beaverRuns(seed: number, planted: number, count: number, durationMs: number): BeaverRun[] {
  const beds = shuffledBeds(seed, planted);
  const random = rng(seed ^ 0x5bd1e995);
  const n = Math.min(count, beds.length);
  const lastSpawn = durationMs - 3600;
  const gap = n > 1 ? Math.min(1700, (lastSpawn - 500) / (n - 1)) : 0;
  return Array.from({ length: n }, (_, id) => {
    const pace = 1 - 0.3 * (id / Math.max(1, n - 1)); // sona doğru hızlanır
    const spawnAt = 500 + gap * id;
    const arriveAt = spawnAt + 1700 * pace;
    return { id, bed: beds[id], fromLeft: random() < 0.5, spawnAt, arriveAt, eatAt: arriveAt + 1500 * pace };
  });
}

// ── 3. gece: hasat ───────────────────────────────────────────────────────────
// Ekinler küme küme olgunlaşır. Altın rengindeyken biçilir; beklerse karga konar ve yer.
export interface RipeCrop {
  bed: number;
  ripeAt: number;
  crowAt: number;
  eatenAt: number;
}
export type CropStage = "green" | "ripe" | "crow" | "eaten";

export function ripeCrops(seed: number, count: number, durationMs: number): RipeCrop[] {
  const beds = shuffledBeds(seed, count);
  const groups = Math.max(1, Math.ceil(beds.length / 3));
  const lastRipe = durationMs - 5200;
  const random = rng(seed ^ 0x27d4eb2f);
  return beds.map((bed, index) => {
    const group = Math.floor(index / 3);
    const ripeAt = 700 + (groups > 1 ? group * Math.min(4200, (lastRipe - 700) / (groups - 1)) : 0) + random() * 500;
    return { bed, ripeAt, crowAt: ripeAt + 2600, eatenAt: ripeAt + 4600 };
  });
}

export function cropStage(crop: RipeCrop, now: number): CropStage {
  return now < crop.ripeAt ? "green" : now < crop.crowAt ? "ripe" : now < crop.eatenAt ? "crow" : "eaten";
}
