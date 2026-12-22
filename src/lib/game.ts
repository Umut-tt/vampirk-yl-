import { randomInt, randomUUID } from "node:crypto";
import { DEFAULT_VILLAGE_NAME, seerLookQuota } from "@/lib/game-constants";
import { defaultAvatarConfig, PLAYER_AVATARS, type AvatarConfig, type PlayerAvatarId } from "@/lib/player-avatars";
import { farmBeaverCount, farmNightSeed, FARM_MAX_CROPS } from "@/lib/farm-config";
import { DEFAULT_HOUSE, parseHouseConfig, type HouseConfig } from "@/lib/house-cosmetics";
import { validatePlayerName } from "@/lib/player-name";

export { PLAYER_AVATARS } from "@/lib/player-avatars";

export type Phase = "LOBBY" | "ROLE_REVEAL" | "NIGHT" | "DAY_RESULT" | "VOTING" | "HUNTER_CHOICE" | "GAME_OVER";
export type Role = "VAMPIRE" | "DOCTOR" | "SEER" | "JESTER" | "HUNTER" | "WITCH" | "MAYOR" | "VILLAGER";
export type ExtraRole = Exclude<Role, "VAMPIRE" | "DOCTOR" | "VILLAGER">;
export type Reward = "garlic" | "vote_weight";
/** Oyundan çıkan oyuncunun rolü masaya açılır mı: yalnızca sürgünde, her ölümde ya da oyun sonuna kadar hiç. */
export type RevealRoles = "exile" | "all" | "none";
/** Oyuncu oyundan nasıl çıktı: gece/avcı eliyle öldü, sürgün edildi ya da masadan ayrıldı. */
export type PlayerExit = "killed" | "exiled" | "left";
export const NIGHT_SECONDS = [30, 45, 60] as const;
export const DISCUSSION_SECONDS = [0, 120, 180, 300] as const;
/** Kurucudan bu kadar süre ses çıkmazsa başka bir oyuncu yönetimi devralabilir. */
const HOST_AWAY_MS = 90_000;
/** Kurucunun son görülmesi odaya en fazla bu aralıkla yazılır. */
const HOST_SEEN_INTERVAL_MS = 20_000;
export type MiniGameMode = "plant" | "defend" | "harvest";
export const MAX_FARM_CROPS = FARM_MAX_CROPS;
interface PlayerFarmState {
  planted: number;
  protected: number;
  harvested: number;
}

interface FarmState {
  cycle: number;
  planted: number;
  protected: number;
  harvested: number;
  seed: number;
}

export interface FarmView extends Omit<FarmState, "cycle"> {
  mode: MiniGameMode;
  beaverCount: number;
  cropCount: number;
}

export interface Cosmetics {
  palette: number;
  avatar: string;
  avatarConfig: AvatarConfig;
  house: HouseConfig;
}

export interface SeerNote {
  night: number;
  targetId: string;
  vampire: boolean;
}

export interface HunterShot {
  hunterId: string;
  targetId: string;
}

/** Bir gece ve ardından gelen günün kaydı. Oyun sonu özetinde açılır; oyun sürerken gizlidir. */
export interface RoundRecord {
  night: number;
  attackTargetId: string | null;
  savedBy: "doctor" | "witch" | "garlic" | null;
  poisonedId: string | null;
  killedIds: string[];
  /** Kim kime oy verdi; çekimserler null. Oylama yapılmadıysa alan null kalır. */
  votes: Record<string, string | null> | null;
  exiledId: string | null;
  hunterShots: HunterShot[];
}

interface VoteResult {
  counts: Record<string, number>;
  eliminatedPlayerId: string | null;
  abstained?: number;
}

interface Player {
  id: string;
  token: string;
  name: string;
  role: Role | null;
  alive: boolean;
  exit: PlayerExit | null;
  /** Masadan kalktı; yeni oyunda listeden silinir. */
  left: boolean;
  avatarLocked: boolean;
  cosmetics: Cosmetics;
  farm: PlayerFarmState;
  score: number | null;
  garlic: number;
  voteBonus: number;
  witchHealUsed: boolean;
  witchPoisonUsed: boolean;
  seerLooksUsed: number;
  seerNotes: SeerNote[];
}

interface NightResult {
  attackAgreed: boolean;
  saved: boolean;
  witchSaved?: boolean;
  garlicSaved: boolean;
  killedPlayerIds: string[];
  awardedPlayerIds: string[];
}

export interface RoomState {
  code: string;
  villageName: string;
  hostId: string;
  hostSeenAt: number;
  /** Her yeni oyunda değişir; ilerleme aynı oyunu iki kez saymasın diye. */
  gameId: string | null;
  phase: Phase;
  hostEntitlement: "basic" | "pro" | "ad";
  settings: {
    vampireCount: number;
    doctorCount: number;
    extraRoles: ExtraRole[];
    nightSeconds: number;
    discussionSeconds: number;
    revealRoles: RevealRoles;
    reward: Reward;
  };
  players: Player[];
  night: number;
  farm: FarmState;
  deadline: number | null;
  /** Doktor başına son gece korunan kişi. */
  lastProtected: Record<string, string>;
  vampireTargets: Record<string, string>;
  doctorTargets: Record<string, string>;
  seerTarget: string | null;
  seerLookQuota: number;
  witchHealTarget: string | null;
  witchPoisonTarget: string | null;
  roleRevealReadyIds: string[];
  pendingHunterIds: string[];
  pendingAfterHunterPhase: "DAY_RESULT" | "VOTING" | null;
  pendingVoteResult: VoteResult | null;
  nightResult: NightResult | null;
  votes: Record<string, string>;
  abstainedIds: string[];
  voteResult: VoteResult | null;
  history: RoundRecord[];
  winner: "VILLAGERS" | "VAMPIRES" | "JESTER" | null;
}

export interface PlayerView {
  id: string;
  name: string;
  role: Role | null;
  alive: boolean;
  exit: PlayerExit | null;
  avatarLocked: boolean;
  cosmetics: Cosmetics;
  score: number | null;
  /** Evin bahçesi: tohum ekilene kadar toprak, ekildikten sonra filiz, korunduktan sonra yeşil. Herkese açık. */
  garden: GardenStage;
  garlic: number;
  voteBonus: number;
  witchHealUsed: boolean;
  witchPoisonUsed: boolean;
}

export type GardenStage = "bare" | "sprout" | "grown";

function gardenStage(farm: PlayerFarmState | undefined): GardenStage {
  if (!farm || farm.planted <= 0) return "bare";
  return farm.protected > 0 || farm.harvested > 0 ? "grown" : "sprout";
}

export interface RoomView {
  code: string;
  villageName: string;
  phase: Phase;
  hostId: string;
  settings: RoomState["settings"];
  players: PlayerView[];
  me: PlayerView;
  isHost: boolean;
  /** Kurucu uzun süredir bağlı değil; başka bir oyuncu yönetimi devralabilir. */
  hostAway: boolean;
  gameId: string | null;
  /** Sunucu saati: telefonun saati yanlış olsa da geri sayım doğru kalsın. */
  serverNow: number;
  extraRolesUnlocked: boolean;
  hostIsPro: boolean;
  night: number;
  farm: FarmView;
  deadline: number | null;
  lastProtectedId: string | null;
  vampireTargetCounts: Record<string, number>;
  myActionTarget: string | null;
  myVoteTarget: string | null;
  voteCount: number;
  /** Oylamada her eve kaç oy düştü: kişi başı 1 sayılır (başkanın çift oyu ve bonuslar gizli kalır), kimin verdiği yazmaz. Çatıdaki kargalar için. */
  voteTally: Record<string, number>;
  roleRevealReadyCount: number;
  meReady: boolean;
  isMyHunterChoice: boolean;
  witchHealTarget: string | null;
  witchPoisonTarget: string | null;
  seerResult?: boolean | null;
  seerLookQuota?: number;
  seerLooksRemaining?: number;
  seerLookedTonight?: boolean;
  /** Yalnızca gözcüye: önceki bakışlarının sonuçları. */
  seerNotes?: SeerNote[];
  /** Yalnızca vampire: takım arkadaşlarının kimlikleri. */
  vampireTeamIds?: string[];
  nightResult: NightResult | null;
  voteResult: RoomState["voteResult"];
  hasVoted: boolean;
  hasAbstained: boolean;
  /** Bu gece ya da oylamada avcının yanında götürdükleri. */
  hunterShots: HunterShot[];
  /** Yalnızca oyun bitince dolar. */
  history: RoundRecord[];
  winner: RoomState["winner"];
}

declare global {
  // eslint-disable-next-line no-var
  var vampirKoyluRooms: Map<string, RoomState> | undefined;
}

const rooms = globalThis.vampirKoyluRooms ?? (globalThis.vampirKoyluRooms = new Map());

function fail(message: string): never {
  throw new Error(message);
}

function getRoom(code: string): RoomState {
  const room = rooms.get(code.toUpperCase());
  if (!room) return fail("Oda bulunamadı.");
  return room;
}

function getPlayer(room: RoomState, token: string): Player {
  const player = room.players.find((item) => item.token === token);
  if (!player) return fail("Oyuncu oturumu bulunamadı. Odaya yeniden katılın.");
  return player;
}

function checkTarget(room: RoomState, targetId: string): Player {
  const target = room.players.find((item) => item.id === targetId && item.alive);
  if (!target) return fail("Hedef geçerli değil.");
  return target;
}

function miniGameMode(night: number): MiniGameMode {
  return (["plant", "defend", "harvest"] as const)[(Math.max(1, night) - 1) % 3];
}

function farmView(room: RoomState, player: Player): FarmView {
  return {
    mode: miniGameMode(room.night),
    planted: player.farm.planted,
    protected: player.farm.protected,
    harvested: player.farm.harvested,
    beaverCount: farmBeaverCount(player.farm.planted),
    cropCount: Math.min(MAX_FARM_CROPS, player.farm.protected),
    seed: room.farm.seed,
  };
}

function selectedAvatar(value?: string): PlayerAvatarId {
  return PLAYER_AVATARS.find((avatar) => avatar === value) ?? PLAYER_AVATARS[0];
}

function requireAvatar(value: unknown): PlayerAvatarId {
  const avatar = PLAYER_AVATARS.find((item) => item === value);
  if (!avatar) fail("Karakter seçimi geçersiz.");
  return avatar;
}

function requireAvatarConfig(value: unknown): AvatarConfig {
  if (!value || typeof value !== "object") fail("Karakter görünümü geçersiz.");
  const config = value as Record<keyof AvatarConfig, unknown>;
  const limits: Record<keyof AvatarConfig, number> = {
    skin: 4,
    hairStyle: 4,
    hairColor: 5,
    outfitColor: 6,
    accessory: 5,
  };
  for (const [key, limit] of Object.entries(limits) as [keyof AvatarConfig, number][]) {
    if (!Number.isInteger(config[key]) || (config[key] as number) < 0 || (config[key] as number) >= limit) {
      fail("Karakter görünümünde geçersiz bir parça seçildi.");
    }
  }
  return config as AvatarConfig;
}

function playerName(input: string) {
  const result = validatePlayerName(input);
  if (result.error) fail(result.error);
  return result.value;
}

function assertAvatarAvailable(room: RoomState, playerId: string, avatar: PlayerAvatarId) {
  const owner = room.players.find((item) => item.id !== playerId && item.avatarLocked && item.cosmetics.avatar === avatar);
  if (owner) fail(`${owner.name} bu karakteri kilitledi. Başka bir karakter seç.`);
}

function assignWinner(room: RoomState) {
  const alive = room.players.filter((player) => player.alive);
  const vampires = alive.filter((player) => player.role === "VAMPIRE").length;
  const villagers = alive.length - vampires;
  if (vampires === 0) room.winner = "VILLAGERS";
  else if (vampires >= villagers) room.winner = "VAMPIRES";
  if (room.winner) room.phase = "GAME_OVER";
}

function beginNight(room: RoomState) {
  const cycle = Math.ceil(room.night / 3);
  if (room.farm.cycle !== cycle) {
    room.farm = { cycle, planted: 0, protected: 0, harvested: 0, seed: farmNightSeed(room.code, room.night) };
    room.players.forEach((item) => { item.farm = { planted: 0, protected: 0, harvested: 0 }; });
  } else {
    room.farm.seed = farmNightSeed(room.code, room.night);
  }
  room.phase = "NIGHT";
  room.deadline = Date.now() + room.settings.nightSeconds * 1000;
  room.vampireTargets = {};
  room.doctorTargets = {};
  room.seerTarget = null;
  room.witchHealTarget = null;
  room.witchPoisonTarget = null;
  room.nightResult = null;
  room.votes = {};
  room.abstainedIds = [];
  room.voteResult = null;
  room.players.forEach((item) => { item.score = null; });
}

function finishHunterChoices(room: RoomState) {
  if (room.pendingHunterIds.length) {
    room.phase = "HUNTER_CHOICE";
    return;
  }
  const nextPhase = room.pendingAfterHunterPhase;
  room.pendingAfterHunterPhase = null;
  if (nextPhase === "VOTING") {
    room.voteResult = room.pendingVoteResult ?? null;
    room.pendingVoteResult = null;
    assignWinner(room);
    if (!room.winner) room.phase = "VOTING";
  } else {
    room.phase = "DAY_RESULT";
    room.deadline = room.settings.discussionSeconds > 0 ? Date.now() + room.settings.discussionSeconds * 1000 : null;
    assignWinner(room);
    if (room.winner) room.deadline = null;
  }
}

function currentRound(room: RoomState): RoundRecord | undefined {
  return room.history[room.history.length - 1];
}

function eliminatePlayers(room: RoomState, playerIds: string[], exit: PlayerExit) {
  const newlyDead = playerIds
    .map((id) => room.players.find((player) => player.id === id))
    .filter((player): player is Player => Boolean(player?.alive));
  for (const player of newlyDead) {
    player.alive = false;
    player.exit = exit;
    if (player.role === "HUNTER") room.pendingHunterIds.push(player.id);
  }
  return newlyDead;
}

function resolveNight(room: RoomState) {
  const vampires = room.players.filter((player) => player.alive && player.role === "VAMPIRE");
  // Hedef seçmeyen vampir (ör. telefonu kapanan) saldırıyı durdurmaz; seçim yapanların anlaşması yeter.
  const targets = vampires.map((player) => room.vampireTargets[player.id]).filter(Boolean);
  const agreedTarget =
    targets.length > 0 &&
    targets.every((targetId) => targetId === targets[0]) &&
    room.players.some((player) => player.id === targets[0] && player.alive && player.role !== "VAMPIRE")
      ? targets[0]
      : null;
  const savedByDoctor = Boolean(agreedTarget && Object.values(room.doctorTargets).includes(agreedTarget));
  const target = agreedTarget ? room.players.find((player) => player.id === agreedTarget) : undefined;
  // Cadının iksiri: gece başında seçilen yaşayan oyuncuyu vampir saldırısından korur.
  // Hedef saldırıya uğramasa da hak harcanır; ölmüş oyuncular diriltilemez.
  const healTarget = room.witchHealTarget
    ? room.players.find((player) => player.id === room.witchHealTarget && player.alive)
    : undefined;
  if (healTarget) {
    const witch = room.players.find((player) => player.role === "WITCH");
    if (witch) witch.witchHealUsed = true;
  }
  const savedByWitch = Boolean(agreedTarget && !savedByDoctor && healTarget?.id === agreedTarget);
  const savedByGarlic = Boolean(agreedTarget && !savedByDoctor && !savedByWitch && target && target.garlic > 0);
  if (savedByGarlic && target) target.garlic -= 1;
  const deaths = new Set<string>();
  if (agreedTarget && !savedByDoctor && !savedByWitch && !savedByGarlic) deaths.add(agreedTarget);
  const poisonedPlayerId = room.witchPoisonTarget;
  if (poisonedPlayerId) {
    const poisoned = room.players.find((player) => player.id === poisonedPlayerId);
    if (poisoned?.alive) {
      deaths.add(poisonedPlayerId);
      const witch = room.players.find((player) => player.role === "WITCH");
      if (witch) witch.witchPoisonUsed = true;
    }
  }
  const killedPlayerIds = Array.from(deaths);
  eliminatePlayers(room, killedPlayerIds, "killed");
  room.lastProtected = room.doctorTargets;

  const mode = miniGameMode(room.night);
  for (const item of room.players) {
    const score = item.score ?? 0;
    if (mode === "plant") {
      item.farm.planted = Math.min(MAX_FARM_CROPS, score);
      item.farm.protected = 0;
      item.farm.harvested = 0;
    } else if (mode === "defend") {
      const beavers = farmBeaverCount(item.farm.planted);
      item.farm.protected = Math.max(0, item.farm.planted - (beavers - Math.min(beavers, score)));
      item.farm.harvested = 0;
    } else {
      item.farm.harvested = Math.min(item.farm.protected, score);
    }
  }
  room.farm.planted = room.players.reduce((sum, item) => sum + item.farm.planted, 0);
  room.farm.protected = room.players.reduce((sum, item) => sum + item.farm.protected, 0);
  room.farm.harvested = room.players.reduce((sum, item) => sum + item.farm.harvested, 0);

  const scored = room.players.filter((player) => player.alive && player.score !== null && player.score > 0);
  const bestScore = Math.max(0, ...scored.map((player) => player.score ?? 0));
  const awardedPlayerIds = mode !== "plant" && bestScore > 0
    ? scored.filter((player) => player.score === bestScore).map((player) => player.id)
    : [];
  for (const id of awardedPlayerIds) {
    const player = room.players.find((item) => item.id === id);
    if (!player) continue;
    if (room.settings.reward === "garlic") player.garlic = Math.min(1, player.garlic + 1);
    else player.voteBonus = Math.min(1, player.voteBonus + 1);
  }

  room.nightResult = {
    attackAgreed: Boolean(agreedTarget),
    saved: savedByDoctor,
    witchSaved: savedByWitch,
    garlicSaved: savedByGarlic,
    killedPlayerIds,
    awardedPlayerIds,
  };
  room.history.push({
    night: room.night,
    attackTargetId: agreedTarget,
    savedBy: savedByDoctor ? "doctor" : savedByWitch ? "witch" : savedByGarlic ? "garlic" : null,
    poisonedId: poisonedPlayerId && deaths.has(poisonedPlayerId) ? poisonedPlayerId : null,
    killedIds: killedPlayerIds,
    votes: null,
    exiledId: null,
    hunterShots: [],
  });
  room.deadline = null;
  room.pendingAfterHunterPhase = "DAY_RESULT";
  finishHunterChoices(room);
}

function tick(room: RoomState) {
  if (room.phase === "NIGHT" && room.deadline !== null && Date.now() >= room.deadline) resolveNight(room);
}

function view(room: RoomState, player: Player): RoomView {
  tick(room);
  const isVampire = player.role === "VAMPIRE";
  const vampireTargetCounts: Record<string, number> = {};
  if (isVampire && room.phase === "NIGHT") {
    for (const targetId of Object.values(room.vampireTargets)) {
      vampireTargetCounts[targetId] = (vampireTargetCounts[targetId] ?? 0) + 1;
    }
  }
  const reveal = room.settings.revealRoles;
  const roleVisible = (item: Player) =>
    room.phase === "GAME_OVER" ||
    item.id === player.id ||
    (room.phase === "NIGHT" && isVampire && item.role === "VAMPIRE") ||
    (item.exit === "exiled" && reveal !== "none") ||
    (item.exit === "killed" && reveal === "all");
  const safePlayer = (item: Player): PlayerView => ({
    id: item.id,
    name: item.name,
    role: roleVisible(item) ? item.role : null,
    alive: item.alive,
    exit: item.exit,
    avatarLocked: item.avatarLocked,
    cosmetics: item.cosmetics,
    score: room.phase === "LOBBY" ? null : item.score,
    garden: room.phase === "LOBBY" ? "bare" : gardenStage(item.farm),
    garlic: item.id === player.id ? item.garlic : 0,
    voteBonus: item.id === player.id ? item.voteBonus : 0,
    witchHealUsed: item.id === player.id && item.role === "WITCH" ? item.witchHealUsed : false,
    witchPoisonUsed: item.id === player.id && item.role === "WITCH" ? item.witchPoisonUsed : false,
  });
  let myActionTarget: string | null = null;
  if (room.phase === "NIGHT") {
    if (player.role === "VAMPIRE") myActionTarget = room.vampireTargets[player.id] ?? null;
    if (player.role === "DOCTOR") myActionTarget = room.doctorTargets[player.id] ?? null;
    if (player.role === "SEER") myActionTarget = room.seerTarget;
    if (player.role === "WITCH") myActionTarget = room.witchHealTarget ?? room.witchPoisonTarget;
  }
  return {
    code: room.code,
    villageName: room.villageName,
    phase: room.phase,
    hostId: room.hostId,
    settings: room.settings,
    players: room.players.map(safePlayer),
    me: safePlayer(player),
    isHost: player.id === room.hostId,
    hostAway: Date.now() - room.hostSeenAt > HOST_AWAY_MS,
    gameId: room.gameId,
    serverNow: Date.now(),
    extraRolesUnlocked: room.hostEntitlement !== "basic",
    hostIsPro: player.id === room.hostId && room.hostEntitlement === "pro",
    night: room.night,
    farm: farmView(room, player),
    deadline: room.deadline,
    lastProtectedId: player.role === "DOCTOR" ? room.lastProtected[player.id] ?? null : null,
    vampireTargetCounts,
    myActionTarget,
    myVoteTarget: room.votes[player.id] ?? null,
    voteCount: room.players.filter((item) => item.alive && hasBallot(room, item.id)).length,
    voteTally: room.phase === "VOTING" ? publicVoteTally(room) : {},
    roleRevealReadyCount: room.roleRevealReadyIds.length,
    meReady: room.roleRevealReadyIds.includes(player.id),
    isMyHunterChoice: room.phase === "HUNTER_CHOICE" && room.pendingHunterIds[0] === player.id,
    witchHealTarget: room.phase === "NIGHT" && player.role === "WITCH" ? room.witchHealTarget : null,
    witchPoisonTarget: room.phase === "NIGHT" && player.role === "WITCH" ? room.witchPoisonTarget : null,
    ...(player.role === "SEER" && room.phase !== "LOBBY" ? (() => {
      const quota = room.seerLookQuota ?? seerLookQuota(room.players.length);
      return {
        seerLookQuota: quota,
        seerLooksRemaining: Math.max(0, quota - (player.seerLooksUsed ?? 0)),
        seerNotes: player.seerNotes,
        seerLookedTonight: room.phase === "NIGHT" && Boolean(room.seerTarget),
        ...(room.phase === "NIGHT" ? {
          seerResult: room.seerTarget
            ? room.players.find((item) => item.id === room.seerTarget)?.role === "VAMPIRE"
            : null,
        } : {}),
      };
    })() : {}),
    ...(isVampire && room.phase !== "LOBBY"
      ? { vampireTeamIds: room.players.filter((item) => item.role === "VAMPIRE" && item.id !== player.id).map((item) => item.id) }
      : {}),
    nightResult: room.phase === "DAY_RESULT" || room.phase === "VOTING" || room.phase === "GAME_OVER"
      ? room.nightResult
      : null,
    voteResult: room.phase === "VOTING" || room.phase === "GAME_OVER" ? room.voteResult : null,
    hasVoted: hasBallot(room, player.id),
    hasAbstained: room.abstainedIds.includes(player.id),
    hunterShots: room.phase === "DAY_RESULT" || room.phase === "VOTING" || room.phase === "GAME_OVER"
      ? currentRound(room)?.hunterShots ?? []
      : [],
    history: room.phase === "GAME_OVER" ? room.history : [],
    winner: room.winner,
  };
}

function hasBallot(room: RoomState, playerId: string) {
  return Boolean(room.votes[playerId]) || room.abstainedIds.includes(playerId);
}

/** Yaşayan herkes oy verdiyse ya da çekimser kaldıysa oylama kendiliğinden biter. */
function resolveVoteIfComplete(room: RoomState) {
  if (room.players.filter((item) => item.alive).every((item) => hasBallot(room, item.id))) resolveVote(room);
}

function beginNightIfReady(room: RoomState) {
  if (room.players.filter((item) => item.alive).every((item) => room.roleRevealReadyIds.includes(item.id))) beginNight(room);
}

/**
 * Oyuncu masadan ayrılır. Lobide odadan silinir; oyun sürerken elenmiş sayılır (rolü oyun sonuna kadar
 * açılmaz, avcıysa ateş edemez) ve yeni oyunda masaya alınmaz.
 */
function removePlayer(room: RoomState, target: Player) {
  if (room.phase === "LOBBY") {
    room.players = room.players.filter((item) => item.id !== target.id);
  } else {
    const wasAlive = target.alive;
    if (room.phase !== "GAME_OVER") target.alive = false;
    if (wasAlive && room.phase !== "GAME_OVER") target.exit = "left";
    target.left = true;
    if (wasAlive) {
      delete room.votes[target.id];
      for (const [voterId, targetId] of Object.entries(room.votes)) if (targetId === target.id) delete room.votes[voterId];
      delete room.vampireTargets[target.id];
      delete room.doctorTargets[target.id];
    }
  }
  if (room.hostId === target.id) {
    const next = room.players.find((item) => item.id !== target.id && !item.left);
    if (next) {
      room.hostId = next.id;
      room.hostSeenAt = Date.now();
    }
  }
  if (room.phase === "HUNTER_CHOICE" && room.pendingHunterIds.includes(target.id)) {
    room.pendingHunterIds = room.pendingHunterIds.filter((id) => id !== target.id);
    finishHunterChoices(room);
    return;
  }
  if (room.phase === "ROLE_REVEAL" || room.phase === "NIGHT" || room.phase === "DAY_RESULT" || room.phase === "VOTING") {
    assignWinner(room);
    if (room.winner) room.deadline = null;
    else if (room.phase === "ROLE_REVEAL") beginNightIfReady(room);
    else if (room.phase === "VOTING" && !room.voteResult) resolveVoteIfComplete(room);
  }
}

function markHostSeen(room: RoomState, player: Player) {
  if (player.id === room.hostId && Date.now() - room.hostSeenAt > HOST_SEEN_INTERVAL_MS) room.hostSeenAt = Date.now();
}

function publicVoteTally(room: RoomState) {
  const tally: Record<string, number> = {};
  for (const [voterId, targetId] of Object.entries(room.votes)) {
    if (room.players.some((item) => item.id === voterId && item.alive)) tally[targetId] = (tally[targetId] ?? 0) + 1;
  }
  return tally;
}

function assertHost(room: RoomState, player: Player) {
  if (room.hostId !== player.id) fail("Bu işlemi yalnızca oda kurucusu yapabilir.");
}

function newPlayer(name: string, avatar: PlayerAvatarId, avatarConfig: AvatarConfig, house: unknown): Player {
  return {
    id: randomUUID(),
    token: randomUUID(),
    name,
    role: null,
    alive: true,
    exit: null,
    left: false,
    avatarLocked: false,
    cosmetics: { palette: PLAYER_AVATARS.indexOf(avatar), avatar, avatarConfig, house: parseHouseConfig(house) ?? DEFAULT_HOUSE },
    farm: { planted: 0, protected: 0, harvested: 0 },
    score: null,
    garlic: 0,
    voteBonus: 0,
    witchHealUsed: false,
    witchPoisonUsed: false,
    seerLooksUsed: 0,
    seerNotes: [],
  };
}

const EXTRA_ROLES: ExtraRole[] = ["SEER", "JESTER", "HUNTER", "WITCH", "MAYOR"];

function requireRoleCounts(vampireCount: unknown, doctorCount: unknown) {
  if (!Number.isInteger(vampireCount) || (vampireCount as number) < 1 || (vampireCount as number) > 4) fail("Vampir sayısı 1-4 arasında olmalı.");
  if (!Number.isInteger(doctorCount) || (doctorCount as number) < 0 || (doctorCount as number) > 2) fail("Doktor sayısı 0-2 arasında olmalı.");
}

/** Kurucunun lobideki oda ayarları. Gönderilmeyen alanlar olduğu gibi kalır. */
function configureRoom(room: RoomState, value: unknown) {
  let input: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = JSON.parse(String(value));
    if (parsed && typeof parsed === "object") input = parsed as Record<string, unknown>;
  } catch {
    // aşağıda reddedilir
  }
  if (!input) fail("Oda ayarı geçersiz.");
  const next = { ...room.settings };
  if ("vampireCount" in input) next.vampireCount = input.vampireCount as number;
  if ("doctorCount" in input) next.doctorCount = input.doctorCount as number;
  requireRoleCounts(next.vampireCount, next.doctorCount);
  if ("nightSeconds" in input) {
    if (!NIGHT_SECONDS.some((item) => item === input.nightSeconds)) fail("Gece süresi geçersiz.");
    next.nightSeconds = input.nightSeconds as number;
  }
  if ("discussionSeconds" in input) {
    if (!DISCUSSION_SECONDS.some((item) => item === input.discussionSeconds)) fail("Tartışma süresi geçersiz.");
    next.discussionSeconds = input.discussionSeconds as number;
  }
  if ("revealRoles" in input) {
    if (input.revealRoles !== "exile" && input.revealRoles !== "all" && input.revealRoles !== "none") fail("Rol açıklama ayarı geçersiz.");
    next.revealRoles = input.revealRoles;
  }
  if ("reward" in input) {
    if (input.reward !== "garlic" && input.reward !== "vote_weight") fail("Ödül seçimi geçersiz.");
    next.reward = input.reward;
  }
  room.settings = next;
}

export function createRoom(input: {
  name: string;
  villageName?: string;
  vampireCount: number;
  doctorCount: number;
  reward: Reward;
  isPro?: boolean;
  extrasUnlockedByAd?: boolean;
  extraRoles?: ExtraRole[];
  avatar?: string;
  avatarConfig?: unknown;
  house?: unknown;
}) {
  const name = playerName(input.name);
  const villageName = input.villageName?.trim().slice(0, 32) || DEFAULT_VILLAGE_NAME;
  if (!name) fail("Oyuncu adı gerekli.");
  requireRoleCounts(input.vampireCount, input.doctorCount);
  if (input.reward !== "garlic" && input.reward !== "vote_weight") fail("Ödül seçimi geçersiz.");
  const extraRoles = input.extraRoles ?? [];
  if (extraRoles.some((role) => !EXTRA_ROLES.includes(role))) fail("Ekstra rol seçimi geçersiz.");
  if (new Set(extraRoles).size !== extraRoles.length) fail("Aynı ekstra rol birden fazla seçilemez.");
  if (extraRoles.length && !input.isPro && !input.extrasUnlockedByAd) {
    fail("Ekstra rolleri açmak için Pro veya ödüllü reklam gerekir.");
  }
  let code = "";
  do {
    code = String(randomInt(1000, 10_000));
  } while (rooms.has(code));
  const avatar = selectedAvatar(input.avatar);
  const avatarConfig = input.avatarConfig === undefined ? defaultAvatarConfig(avatar) : requireAvatarConfig(input.avatarConfig);
  const player = newPlayer(name, avatar, avatarConfig, input.house);
  const room: RoomState = {
    code,
    villageName,
    hostId: player.id,
    hostSeenAt: Date.now(),
    gameId: null,
    phase: "LOBBY",
    hostEntitlement: input.isPro ? "pro" : input.extrasUnlockedByAd ? "ad" : "basic",
    settings: {
      vampireCount: input.vampireCount,
      doctorCount: input.doctorCount,
      extraRoles,
      nightSeconds: 30,
      discussionSeconds: 180,
      revealRoles: "exile",
      reward: input.reward,
    },
    players: [player],
    night: 0,
    farm: { cycle: 1, planted: 0, protected: 0, harvested: 0, seed: farmNightSeed(code, 1) },
    deadline: null,
    lastProtected: {},
    vampireTargets: {},
    doctorTargets: {},
    seerTarget: null,
    seerLookQuota: 0,
    witchHealTarget: null,
    witchPoisonTarget: null,
    roleRevealReadyIds: [],
    pendingHunterIds: [],
    pendingAfterHunterPhase: null,
    pendingVoteResult: null,
    nightResult: null,
    votes: {},
    abstainedIds: [],
    voteResult: null,
    history: [],
    winner: null,
  };
  rooms.set(code, room);
  return { token: player.token, room: view(room, player) };
}

export function joinRoom(codeInput: string, nameInput: string, avatarInput?: string, avatarConfigInput?: unknown, houseInput?: unknown) {
  const room = getRoom(codeInput);
  const name = playerName(nameInput);
  if (room.phase !== "LOBBY") fail("Oyun başladı; yeni oyuncu katılamaz.");
  if (room.players.length >= 16) fail("Oda en fazla 16 oyuncu alabilir.");
  if (room.players.some((player) => player.name.toLocaleLowerCase("tr") === name.toLocaleLowerCase("tr"))) fail("Bu isim odada kullanılıyor.");
  const avatar = selectedAvatar(avatarInput);
  const avatarConfig = avatarConfigInput === undefined ? defaultAvatarConfig(avatar) : requireAvatarConfig(avatarConfigInput);
  const player = newPlayer(name, avatar, avatarConfig, houseInput);
  room.players.push(player);
  return { token: player.token, room: view(room, player) };
}

export function readRoom(code: string, token: string) {
  const room = getRoom(code);
  const player = getPlayer(room, token);
  markHostSeen(room, player);
  return view(room, player);
}

export function exportRoomState(code: string): RoomState {
  return structuredClone(getRoom(code));
}

export function importRoomState(room: RoomState) {
  rooms.set(room.code.toUpperCase(), structuredClone(room));
}

export function removeRoom(code: string) {
  rooms.delete(code.toUpperCase());
}

export function closeRoom(code: string, token: string) {
  const room = getRoom(code);
  assertHost(room, getPlayer(room, token));
  rooms.delete(room.code);
}

export function mutateRoom(code: string, token: string, action: string, value?: string | number) {
  const room = getRoom(code);
  const player = getPlayer(room, token);
  markHostSeen(room, player);
  tick(room);

  if (action === "choose-avatar") {
    if (room.phase !== "LOBBY") fail("Karakter seçimi yalnızca lobide yapılabilir.");
    if (player.avatarLocked) fail("Kilitlediğin karakteri değiştirmek için önce kilidi aç.");
    const avatar = requireAvatar(value);
    assertAvatarAvailable(room, player.id, avatar);
    player.cosmetics.avatar = avatar;
    player.cosmetics.palette = PLAYER_AVATARS.indexOf(avatar);
  } else if (action === "set-avatar-config") {
    if (room.phase !== "LOBBY") fail("Karakter görünümü yalnızca lobide değiştirilebilir.");
    if (player.avatarLocked) fail("Görünümünü değiştirmek için karakter kilidini aç.");
    if (typeof value !== "string") fail("Karakter görünümü geçersiz.");
    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch {
      fail("Karakter görünümü geçersiz.");
    }
    player.cosmetics.avatarConfig = requireAvatarConfig(parsed);
  } else if (action === "set-house") {
    if (room.phase !== "LOBBY") fail("Ev yalnızca lobide süslenebilir.");
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(String(value));
    } catch {
      // aşağıda reddedilir
    }
    const house = parseHouseConfig(parsed);
    if (!house) fail("Ev süsü seçimi geçersiz.");
    player.cosmetics.house = house;
  } else if (action === "configure-room") {
    assertHost(room, player);
    if (room.phase !== "LOBBY") fail("Oda ayarları yalnızca lobide değiştirilebilir.");
    configureRoom(room, value);
  } else if (action === "leave") {
    removePlayer(room, player);
  } else if (action === "kick") {
    assertHost(room, player);
    const target = room.players.find((item) => item.id === String(value) && !item.left);
    if (!target || target.id === player.id) fail("Çıkarılacak oyuncu bulunamadı.");
    removePlayer(room, target);
  } else if (action === "transfer-host") {
    assertHost(room, player);
    const target = room.players.find((item) => item.id === String(value) && !item.left);
    if (!target) fail("Yönetimi devredeceğin oyuncu bulunamadı.");
    room.hostId = target.id;
    room.hostSeenAt = Date.now();
  } else if (action === "claim-host") {
    if (player.left) fail("Masadan ayrıldın.");
    if (Date.now() - room.hostSeenAt <= HOST_AWAY_MS) fail("Kurucu hâlâ bağlı.");
    room.hostId = player.id;
    room.hostSeenAt = Date.now();
  } else if (action === "lock-avatar") {
    if (room.phase !== "LOBBY") fail("Karakter yalnızca lobide kilitlenebilir.");
    const avatar = requireAvatar(player.cosmetics.avatar);
    assertAvatarAvailable(room, player.id, avatar);
    player.avatarLocked = true;
  } else if (action === "unlock-avatar") {
    if (room.phase !== "LOBBY") fail("Karakter kilidi yalnızca lobide açılabilir.");
    player.avatarLocked = false;
  } else if (action === "start") {
    assertHost(room, player);
    if (room.phase !== "LOBBY") fail("Oyun zaten başladı.");
    const required = room.settings.vampireCount + room.settings.doctorCount + room.settings.extraRoles.length;
    if (room.players.length < Math.max(4, required + 1)) fail("Başlamak için en az dört oyuncu ve seçilen roller için yeterli kişi gerekli.");
    if (room.settings.vampireCount * 2 >= room.players.length) fail("Vampirler masanın yarısından az olmalı. Vampir sayısını azalt ya da oyuncu ekle.");
    const unlockedPlayers = room.players.filter((item) => !item.avatarLocked);
    if (unlockedPlayers.length) fail(`Oyun başlamadan önce herkes karakterini kilitlemeli: ${unlockedPlayers.map((item) => item.name).join(", ")}.`);
    const selectedAvatars = room.players.map((item) => item.cosmetics.avatar);
    if (new Set(selectedAvatars).size !== selectedAvatars.length) fail("Her oyuncunun farklı bir karakteri kilitlemesi gerekiyor.");
    if (room.settings.extraRoles.length && room.hostEntitlement === "basic") fail("Ekstra roller için kurucu Pro olmalı veya ödüllü reklamı tamamlamalı.");
    const roles: Role[] = [
      ...Array<Role>(room.settings.vampireCount).fill("VAMPIRE"),
      ...Array<Role>(room.settings.doctorCount).fill("DOCTOR"),
      ...room.settings.extraRoles,
    ];
    while (roles.length < room.players.length) roles.push("VILLAGER");
    for (let index = roles.length - 1; index > 0; index--) {
      const swap = randomInt(index + 1);
      [roles[index], roles[swap]] = [roles[swap], roles[index]];
    }
    room.players.forEach((item, index) => {
      item.role = roles[index];
      item.avatarLocked = true;
      item.score = null;
      item.seerLooksUsed = 0;
      item.seerNotes = [];
      item.exit = null;
    });
    room.gameId = randomUUID();
    room.history = [];
    room.seerLookQuota = seerLookQuota(room.players.length);
    room.phase = "ROLE_REVEAL";
    room.night = 1;
    room.deadline = null;
    room.roleRevealReadyIds = [];
  } else if (action === "play-again") {
    assertHost(room, player);
    if (room.phase === "LOBBY") return view(room, player);
    if (room.phase !== "GAME_OVER") fail("Yeni oyun yalnızca oyun bittikten sonra başlatılabilir.");
    room.phase = "LOBBY";
    room.gameId = null;
    room.history = [];
    room.players = room.players.filter((item) => !item.left);
    room.night = 0;
    room.deadline = null;
    room.farm = {
      cycle: 1,
      planted: 0,
      protected: 0,
      harvested: 0,
      seed: farmNightSeed(room.code, 1),
    };
    room.players.forEach((item) => {
      item.role = null;
      item.alive = true;
      item.exit = null;
      item.seerNotes = [];
      item.farm = { planted: 0, protected: 0, harvested: 0 };
      item.score = null;
      item.garlic = 0;
      item.voteBonus = 0;
      item.witchHealUsed = false;
      item.witchPoisonUsed = false;
      item.seerLooksUsed = 0;
    });
    room.lastProtected = {};
    room.vampireTargets = {};
    room.doctorTargets = {};
    room.seerTarget = null;
    room.seerLookQuota = 0;
    room.witchHealTarget = null;
    room.witchPoisonTarget = null;
    room.roleRevealReadyIds = [];
    room.pendingHunterIds = [];
    room.pendingAfterHunterPhase = null;
    room.pendingVoteResult = null;
    room.nightResult = null;
    room.votes = {};
    room.abstainedIds = [];
    room.voteResult = null;
    room.winner = null;
  } else if (action === "role-ready") {
    if (room.phase !== "ROLE_REVEAL") fail("Rol kartı açılışı aktif değil.");
    if (!room.roleRevealReadyIds.includes(player.id)) room.roleRevealReadyIds.push(player.id);
    beginNightIfReady(room);
  } else if (action === "begin-night") {
    assertHost(room, player);
    if (room.phase !== "ROLE_REVEAL") fail("Rol kartı açılışı aktif değil.");
    beginNight(room);
  } else if (action === "set-pro") {
    assertHost(room, player);
    if (room.phase !== "LOBBY") fail("Pro ayarı yalnızca lobide değiştirilebilir.");
    if (value === "true" || value === 1) room.hostEntitlement = "pro";
    else if (room.hostEntitlement === "pro") {
      room.hostEntitlement = "basic";
      room.settings.extraRoles = [];
    }
  } else if (action === "unlock-extras") {
    assertHost(room, player);
    if (room.phase !== "LOBBY") fail("Ekstra roller yalnızca lobide açılabilir.");
    if (room.hostEntitlement === "basic") room.hostEntitlement = "ad";
  } else if (action === "configure-extras") {
    assertHost(room, player);
    if (room.phase !== "LOBBY") fail("Rol seçimi yalnızca lobide değiştirilebilir.");
    if (room.hostEntitlement === "basic") fail("Ekstra rolleri açmak için Pro veya ödüllü reklam gerekir.");
    const selected = typeof value === "string" ? value.split(",").filter(Boolean) : [];
    if (selected.some((role) => !EXTRA_ROLES.includes(role as ExtraRole))) fail("Ekstra rol seçimi geçersiz.");
    if (new Set(selected).size !== selected.length) fail("Aynı ekstra rol birden fazla seçilemez.");
    room.settings.extraRoles = selected as ExtraRole[];
  } else if (action === "night-action") {
    if (room.phase !== "NIGHT" || !player.alive) fail("Gece aksiyonu şu anda kullanılamıyor.");
    if (player.role === "VAMPIRE") {
      const target = checkTarget(room, String(value));
      if (target.role === "VAMPIRE") fail("Vampirler birbirini hedefleyemez.");
      room.vampireTargets[player.id] = target.id;
    } else if (player.role === "DOCTOR") {
      const target = checkTarget(room, String(value));
      if (target.id === room.lastProtected[player.id]) fail("Doktor aynı kişiyi art arda iki gece koruyamaz.");
      room.doctorTargets[player.id] = target.id;
    } else if (player.role === "SEER") {
      // Gecede en fazla bir bakış: ilk seçim kilitlenir ve hak hemen düşer.
      if (room.seerTarget === String(value)) return view(room, player);
      if (room.seerTarget) fail("Bu gece zaten bir oyuncuya baktın. Bir sonraki gece yeniden bakabilirsin.");
      const quota = room.seerLookQuota ?? seerLookQuota(room.players.length);
      if ((player.seerLooksUsed ?? 0) >= quota) fail("Gözcü bakma hakkın kalmadı.");
      const target = checkTarget(room, String(value));
      if (target.id === player.id) fail("Gözcü kendine bakamaz.");
      room.seerTarget = target.id;
      player.seerLooksUsed = (player.seerLooksUsed ?? 0) + 1;
      player.seerNotes.push({ night: room.night, targetId: target.id, vampire: target.role === "VAMPIRE" });
    } else {
      fail("Bu rolün gece aksiyonu yok.");
    }
  } else if (action === "seer-skip") {
    if (room.phase !== "NIGHT" || !player.alive || player.role !== "SEER") fail("Gözcü seçimi şu anda kullanılamıyor.");
    if (room.seerTarget) fail("Bu gece zaten bir oyuncuya baktın.");
  } else if (action === "witch-heal") {
    if (room.phase !== "NIGHT" || !player.alive || player.role !== "WITCH") fail("Cadı iyileştirmesi şu anda kullanılamıyor.");
    if (player.witchHealUsed) fail("İyileştirme hakkını kullandın.");
    const target = checkTarget(room, String(value));
    room.witchHealTarget = target.id;
  } else if (action === "witch-poison") {
    if (room.phase !== "NIGHT" || !player.alive || player.role !== "WITCH") fail("Cadı zehri şu anda kullanılamıyor.");
    if (player.witchPoisonUsed) fail("Zehir hakkını kullandın.");
    const target = checkTarget(room, String(value));
    if (target.id === player.id) fail("Cadı kendini zehirleyemez.");
    room.witchPoisonTarget = target.id;
  } else if (action === "witch-cancel") {
    if (room.phase !== "NIGHT" || !player.alive || player.role !== "WITCH") fail("Cadı seçimi şu anda kullanılamıyor.");
    if (value === "poison") room.witchPoisonTarget = null;
    else room.witchHealTarget = null;
  } else if (action === "score") {
    if (room.phase !== "NIGHT" || !player.alive) fail("Gece oyunu şu anda aktif değil.");
    const mode = miniGameMode(room.night);
    const scoreLimit = mode === "plant" ? MAX_FARM_CROPS
      : mode === "defend" ? farmBeaverCount(player.farm.planted)
        : player.farm.protected;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > scoreLimit) {
      fail(`Skor geçersiz. Bu mini oyunda en fazla ${scoreLimit} puan kazanabilirsin.`);
    }
    player.score = Math.max(player.score ?? 0, value);
  } else if (action === "end-night") {
    assertHost(room, player);
    if (room.phase !== "NIGHT") fail("Gece fazı aktif değil.");
    resolveNight(room);
  } else if (action === "start-vote") {
    assertHost(room, player);
    if (room.phase !== "DAY_RESULT") fail("Oylama şu anda başlatılamaz.");
    room.phase = "VOTING";
    room.deadline = null;
  } else if (action === "vote") {
    const targetId = String(value);
    if (room.voteResult && room.votes[player.id] === targetId) return view(room, player);
    if (room.phase !== "VOTING" || room.voteResult || !player.alive) fail("Şu anda oy kullanılamıyor.");
    checkTarget(room, targetId);
    room.votes[player.id] = targetId;
    room.abstainedIds = room.abstainedIds.filter((id) => id !== player.id);
    resolveVoteIfComplete(room);
  } else if (action === "abstain") {
    if (room.phase !== "VOTING" || room.voteResult || !player.alive) fail("Şu anda oy kullanılamıyor.");
    delete room.votes[player.id];
    if (!room.abstainedIds.includes(player.id)) room.abstainedIds.push(player.id);
    resolveVoteIfComplete(room);
  } else if (action === "finish-vote") {
    assertHost(room, player);
    if (room.phase !== "VOTING") fail("Oylama fazı aktif değil.");
    resolveVote(room);
  } else if (action === "hunter-shot") {
    if (room.phase !== "HUNTER_CHOICE" || room.pendingHunterIds[0] !== player.id || player.role !== "HUNTER") {
      fail("Avcı seçimi şu anda sana ait değil.");
    }
    const target = checkTarget(room, String(value));
    room.pendingHunterIds.shift();
    eliminatePlayers(room, [target.id], "killed");
    currentRound(room)?.hunterShots.push({ hunterId: player.id, targetId: target.id });
    finishHunterChoices(room);
  } else if (action === "hunter-pass") {
    // Avcı kimseyi seçmeyebilir; avcının telefonu kapandıysa kurucu oyunu ilerletebilir.
    if (room.phase !== "HUNTER_CHOICE") fail("Avcı seçimi şu anda aktif değil.");
    if (room.pendingHunterIds[0] !== player.id) assertHost(room, player);
    room.pendingHunterIds.shift();
    finishHunterChoices(room);
  } else if (action === "next-night") {
    assertHost(room, player);
    if (room.phase !== "VOTING" || !room.voteResult) fail("Oylama sonucu hazır değil.");
    room.night += 1;
    beginNight(room);
  } else {
    fail("Bilinmeyen işlem.");
  }
  return view(room, player);
}

function resolveVote(room: RoomState) {
  if (room.voteResult) return;
  const counts: Record<string, number> = {};
  for (const [voterId, targetId] of Object.entries(room.votes)) {
    const voter = room.players.find((player) => player.id === voterId);
    if (voter?.alive) counts[targetId] = (counts[targetId] ?? 0) + (voter.role === "MAYOR" ? 2 : 1) + voter.voteBonus;
    if (voter) voter.voteBonus = 0;
  }
  const maxVotes = Math.max(0, ...Object.values(counts));
  const leaders = maxVotes > 0 ? Object.keys(counts).filter((id) => counts[id] === maxVotes) : [];
  const eliminatedPlayerId = leaders.length === 1 ? leaders[0] : null;
  const abstained = room.abstainedIds.filter((id) => room.players.some((player) => player.id === id && player.alive));
  const result: VoteResult = { counts, eliminatedPlayerId, abstained: abstained.length };
  const round = currentRound(room);
  if (round) {
    round.votes = { ...room.votes, ...Object.fromEntries(abstained.map((id) => [id, null])) };
    round.exiledId = eliminatedPlayerId;
  }
  if (eliminatedPlayerId && room.players.find((player) => player.id === eliminatedPlayerId)?.role === "JESTER") {
    const eliminated = room.players.find((player) => player.id === eliminatedPlayerId);
    if (eliminated) {
      eliminated.alive = false;
      eliminated.exit = "exiled";
    }
    room.voteResult = result;
    room.winner = "JESTER";
    room.phase = "GAME_OVER";
    return;
  }
  const killed = eliminatedPlayerId ? eliminatePlayers(room, [eliminatedPlayerId], "exiled") : [];
  if (killed.some((item) => item.role === "HUNTER")) {
    room.pendingAfterHunterPhase = "VOTING";
    room.pendingVoteResult = result;
    room.phase = "HUNTER_CHOICE";
  } else {
    room.voteResult = result;
    assignWinner(room);
    if (!room.winner) room.phase = "VOTING";
  }
}
