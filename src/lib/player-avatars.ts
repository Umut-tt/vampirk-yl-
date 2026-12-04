export const PLAYER_AVATARS = [
  "villager-01",
  "villager-02",
  "villager-03",
  "villager-04",
  "villager-05",
  "villager-06",
  "villager-07",
  "villager-08",
  "villager-09",
  "villager-10",
  "villager-11",
  "villager-12",
  "villager-13",
  "villager-14",
  "villager-15",
  "villager-16",
] as const;

export type PlayerAvatarId = (typeof PLAYER_AVATARS)[number];

export interface AvatarConfig {
  skin: number;
  hairStyle: number;
  hairColor: number;
  outfitColor: number;
  accessory: number;
}

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  skin: 1,
  hairStyle: 0,
  hairColor: 1,
  outfitColor: 0,
  accessory: 0,
};

const DEFAULT_OUTFIT_COLORS: Record<PlayerAvatarId, number> = {
  "villager-01": 0,
  "villager-02": 4,
  "villager-03": 1,
  "villager-04": 3,
  "villager-05": 5,
  "villager-06": 2,
  "villager-07": 3,
  "villager-08": 1,
  "villager-09": 4,
  "villager-10": 5,
  "villager-11": 0,
  "villager-12": 3,
  "villager-13": 2,
  "villager-14": 1,
  "villager-15": 5,
  "villager-16": 4,
};

export function defaultAvatarConfig(avatar: PlayerAvatarId): AvatarConfig {
  return { ...DEFAULT_AVATAR_CONFIG, outfitColor: DEFAULT_OUTFIT_COLORS[avatar] };
}

export const PLAYER_AVATAR_NAMES: Record<PlayerAvatarId, string> = {
  "villager-01": "Ekinci",
  "villager-02": "Oduncu",
  "villager-03": "Gezgin",
  "villager-04": "Bekçi",
  "villager-05": "Şifacı",
  "villager-06": "Demirci",
  "villager-07": "Çoban",
  "villager-08": "Değirmenci",
  "villager-09": "Madenci",
  "villager-10": "Fırıncı",
  "villager-11": "Avcı",
  "villager-12": "Balıkçı",
  "villager-13": "Otacı",
  "villager-14": "Terzi",
  "villager-15": "Fenerci",
  "villager-16": "Kâtip",
};
