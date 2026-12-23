// Ev ve kıyafet süsleri. Yalnızca görünüştür, oyuna avantaj vermez.
// Seviye şartı oyuncunun kendi cihazındaki ilerlemeye bakar (hesap sistemi yok); sunucu yalnızca
// seçeneğin var olduğunu doğrular.

export interface HouseConfig {
  roof: number;
  wall: number;
  garden: number;
  lamp: number;
  cape: number;
}

export type HouseSlot = keyof HouseConfig;

export interface HouseOption {
  name: string;
  level: number;
  /** Boyalarda renk, süslerde public/game altındaki görsel adı. */
  color?: string;
  art?: string;
}

export const HOUSE_SLOTS: { id: HouseSlot; name: string }[] = [
  { id: "roof", name: "Çatı rengi" },
  { id: "wall", name: "Ev boyası" },
  { id: "garden", name: "Bahçe süsü" },
  { id: "lamp", name: "Kapı önü feneri" },
  { id: "cape", name: "Pelerin" },
];

export const HOUSE_OPTIONS: Record<HouseSlot, readonly HouseOption[]> = {
  roof: [
    { name: "Doğal", level: 1 },
    { name: "Kiremit", level: 1, color: "#b1512f" },
    { name: "Yosun", level: 2, color: "#4f8a4b" },
    { name: "Gece moru", level: 4, color: "#7a56b8" },
    { name: "Altın", level: 8, color: "#f2c46d" },
  ],
  wall: [
    { name: "Doğal", level: 1 },
    { name: "Kireç", level: 2, color: "#e9dfc6" },
    { name: "Gök mavisi", level: 3, color: "#6f9cc4" },
    { name: "Gül kurusu", level: 5, color: "#c98294" },
  ],
  garden: [
    { name: "Yok", level: 1 },
    { name: "Çiçekler", level: 2, art: "susCicek" },
    { name: "Korkuluk", level: 3, art: "susKorkuluk" },
    { name: "Balkabakları", level: 6, art: "susBalkabagi" },
  ],
  lamp: [
    { name: "Yok", level: 1 },
    { name: "Köy feneri", level: 3, art: "fener" },
  ],
  cape: [
    { name: "Yok", level: 1 },
    { name: "Bordo", level: 2, color: "#c2304a" },
    { name: "Orman yeşili", level: 4, color: "#4f8a4b" },
    { name: "Mor", level: 7, color: "#8a62cf" },
    { name: "Altın", level: 10, color: "#f2c46d" },
  ],
};

export const DEFAULT_HOUSE: HouseConfig = { roof: 0, wall: 0, garden: 0, lamp: 0, cape: 0 };

/** Geçerli bir ev ayarıysa temiz bir kopyasını, değilse null döndürür. */
export function parseHouseConfig(value: unknown): HouseConfig | null {
  if (!value || typeof value !== "object") return null;
  const source = value as Record<string, unknown>;
  const house = { ...DEFAULT_HOUSE };
  for (const { id } of HOUSE_SLOTS) {
    const choice = source[id];
    if (!Number.isInteger(choice) || (choice as number) < 0 || (choice as number) >= HOUSE_OPTIONS[id].length) return null;
    house[id] = choice as number;
  }
  return house;
}
