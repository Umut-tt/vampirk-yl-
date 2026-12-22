import type { Role, RoomView } from "@/lib/game";
import { DEFAULT_HOUSE, parseHouseConfig, type HouseConfig } from "@/lib/house-cosmetics";

// İlerleme bu cihazda saklanır; hesap sistemi olmadığı için başka telefona taşınmaz.
const PROGRESS_KEY = "vk:progress";
const HOUSE_KEY = "vk:house";
const REMEMBERED_GAMES = 20;

export interface Progress {
  xp: number;
  games: number;
  wins: number;
  roles: Partial<Record<Role, { games: number; wins: number }>>;
  countedGames: string[];
}

export interface GameReward {
  xp: number;
  won: boolean;
  survived: boolean;
  level: number;
  leveledUp: boolean;
}

const EMPTY: Progress = { xp: 0, games: 0, wins: 0, roles: {}, countedGames: [] };

/** Bir seviyeye ulaşmak için gereken toplam puan: 2. seviye 50, 3. seviye 150, 4. seviye 300… */
export function xpForLevel(level: number) {
  return 25 * (level - 1) * level;
}

export function levelFor(xp: number) {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level += 1;
  return level;
}

export function readProgress(): Progress {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(PROGRESS_KEY) ?? "null") as Partial<Progress> | null;
    if (!parsed || !Number.isFinite(parsed.xp)) return EMPTY;
    return { ...EMPTY, ...parsed, countedGames: Array.isArray(parsed.countedGames) ? parsed.countedGames : [] };
  } catch {
    return EMPTY;
  }
}

export function didWin(role: Role | null, winner: RoomView["winner"]) {
  if (winner === "JESTER") return role === "JESTER";
  if (winner === "VAMPIRES") return role === "VAMPIRE";
  return winner === "VILLAGERS" && role !== "VAMPIRE" && role !== "JESTER";
}

/** Biten oyunu bir kez sayar. Sayfa yenilense de aynı oyun yeniden puan vermez; o durumda null döner. */
export function recordGame(room: RoomView): GameReward | null {
  const { gameId, me, winner } = room;
  if (room.phase !== "GAME_OVER" || !gameId || !me.role || !winner || me.exit === "left") return null;
  const before = readProgress();
  if (before.countedGames.includes(gameId)) return null;
  const won = didWin(me.role, winner);
  const xp = 20 + (won ? 30 : 0) + (me.alive ? 10 : 0);
  const role = before.roles[me.role] ?? { games: 0, wins: 0 };
  const after: Progress = {
    xp: before.xp + xp,
    games: before.games + 1,
    wins: before.wins + (won ? 1 : 0),
    roles: { ...before.roles, [me.role]: { games: role.games + 1, wins: role.wins + (won ? 1 : 0) } },
    countedGames: [...before.countedGames, gameId].slice(-REMEMBERED_GAMES),
  };
  try {
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(after));
  } catch {
    return null;
  }
  const level = levelFor(after.xp);
  return { xp, won, survived: me.alive, level, leveledUp: level > levelFor(before.xp) };
}

export function readHousePreference(): HouseConfig {
  try {
    return parseHouseConfig(JSON.parse(window.localStorage.getItem(HOUSE_KEY) ?? "null")) ?? DEFAULT_HOUSE;
  } catch {
    return DEFAULT_HOUSE;
  }
}

export function saveHousePreference(house: HouseConfig) {
  try {
    window.localStorage.setItem(HOUSE_KEY, JSON.stringify(house));
  } catch {
    // Seçim bu oda için sunucuda durur; yalnızca sonraki oyuna taşınmaz.
  }
}
