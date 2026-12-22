import "server-only";

import { createHash } from "node:crypto";
import {
  closeRoom as closeMemoryRoom,
  createRoom as createMemoryRoom,
  exportRoomState,
  importRoomState,
  joinRoom as joinMemoryRoom,
  mutateRoom as mutateMemoryRoom,
  readRoom as readMemoryRoom,
  removeRoom,
  type Reward,
  type RoomState,
  type RoomView,
} from "@/lib/game";
import { DEFAULT_VILLAGE_NAME } from "@/lib/game-constants";
import { DEFAULT_AVATAR_CONFIG } from "@/lib/player-avatars";
import { farmNightSeed } from "@/lib/farm-config";
import { parseHouseConfig, DEFAULT_HOUSE } from "@/lib/house-cosmetics";
import { createSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase-admin";

const MAX_CAS_ATTEMPTS = 8;
const roomLocks = new Map<string, Promise<void>>();

export class GameConflictError extends Error {
  status = 409;
}

class RoomCodeCollisionError extends Error {}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function waitBeforeCasRetry(attempt: number) {
  const delay = 8 + Math.floor(Math.random() * 18 * (attempt + 1));
  return new Promise((resolve) => setTimeout(resolve, delay));
}

async function withRoomLock<T>(code: string, operation: () => Promise<T>): Promise<T> {
  const key = code.toUpperCase();
  const previous = roomLocks.get(key) ?? Promise.resolve();
  let release = () => {};
  const current = new Promise<void>((resolve) => { release = resolve; });
  roomLocks.set(key, current);
  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (roomLocks.get(key) === current) roomLocks.delete(key);
  }
}

function databaseError(message: string, error?: { message?: string; code?: string } | null) {
  if (error) throw new Error(`${message}: ${error.message ?? "Supabase isteği başarısız."}`);
}

async function loadRoom(code: string) {
  const supabase = createSupabaseAdmin();
  const { data, error } = await supabase
    .from("rooms")
    .select("server_state, version")
    .eq("code", code.toUpperCase())
    .maybeSingle();
  databaseError("Oda yüklenemedi", error);
  if (!data) throw new Error("Oda bulunamadı.");
  const storedState = data.server_state as RoomState;
  const state: RoomState = {
    ...storedState,
    villageName: storedState.villageName ?? DEFAULT_VILLAGE_NAME,
    // Bu alanlar sonradan eklendi; yeni sürüm yayına çıkarken açık olan odalar da sürsün.
    settings: {
      ...storedState.settings,
      discussionSeconds: storedState.settings.discussionSeconds ?? 0,
      revealRoles: storedState.settings.revealRoles ?? "exile",
    },
    hostSeenAt: storedState.hostSeenAt ?? Date.now(),
    gameId: storedState.gameId ?? null,
    lastProtected: storedState.lastProtected ?? {},
    doctorTargets: storedState.doctorTargets ?? {},
    abstainedIds: storedState.abstainedIds ?? [],
    history: storedState.history ?? [],
    players: storedState.players.map((player) => ({
      ...player,
      exit: player.exit ?? (player.alive ? null : "killed"),
      left: player.left ?? false,
      seerNotes: player.seerNotes ?? [],
      avatarLocked: player.avatarLocked ?? (storedState.phase !== "LOBBY"),
      cosmetics: {
        ...player.cosmetics,
        avatarConfig: player.cosmetics.avatarConfig ?? DEFAULT_AVATAR_CONFIG,
        house: parseHouseConfig(player.cosmetics.house) ?? DEFAULT_HOUSE,
      },
      farm: player.farm ?? { planted: 0, protected: 0, harvested: 0 },
    })),
    farm: {
      ...(storedState.farm ?? {
        cycle: Math.ceil(Math.max(1, storedState.night) / 3),
        planted: 0,
        protected: 0,
        harvested: 0,
      }),
      seed: storedState.farm?.seed ?? farmNightSeed(storedState.code, storedState.night || 1),
    },
  };
  importRoomState(state);
  return { state, version: data.version as number };
}

async function persistRoom(state: RoomState, expectedVersion: number) {
  const supabase = createSupabaseAdmin();
  const players = state.players.map((player) => ({
    ...player,
    tokenHash: tokenHash(player.token),
  }));
  const { data, error } = await supabase.rpc("persist_room_state", {
    p_code: state.code,
    p_expected_version: expectedVersion,
    p_room: state,
    p_players: players,
  });
  if (error?.code === "23505") throw new RoomCodeCollisionError();
  databaseError("Oda kaydedilemedi", error);
  if (data !== true) {
    removeRoom(state.code);
    throw new GameConflictError("Oda eşzamanlı olarak güncellendi.");
  }
}

// Son görülme zamanı yalnızca eski oda temizliği için kullanılır (24 saat). Her yoklamada
// veritabanına yazmak her isteğe fazladan bir tur ekliyordu; oyuncu başına dakikada bir yeter.
const TOUCH_INTERVAL_MS = 60_000;
const lastTouchedAt = new Map<string, number>();

async function touchPlayer(code: string, state: RoomState, token: string) {
  const key = `${code.toUpperCase()}:${tokenHash(token)}`;
  const now = Date.now();
  if (now - (lastTouchedAt.get(key) ?? 0) < TOUCH_INTERVAL_MS) return;
  lastTouchedAt.set(key, now);
  if (lastTouchedAt.size > 5000) lastTouchedAt.clear();
  const player = state.players.find((item) => item.token === token);
  if (!player) throw new Error("Oyuncu oturumu bulunamadı. Odaya yeniden katılın.");
  const { error } = await createSupabaseAdmin().rpc("touch_room_player", {
    p_code: code.toUpperCase(),
    p_player_id: player.id,
    p_token_hash: tokenHash(token),
  });
  databaseError("Oyuncu oturumu güncellenemedi", error);
}

export function isPersistentGameEnabled() {
  return isSupabaseConfigured();
}

export async function createGameRoom(input: {
  name: string;
  villageName?: string;
  vampireCount: number;
  doctorCount: number;
  reward: Reward;
  isPro?: boolean;
  extrasUnlockedByAd?: boolean;
  extraRoles?: RoomState["settings"]["extraRoles"];
  avatar?: string;
  avatarConfig?: unknown;
  house?: unknown;
}) {
  if (!isPersistentGameEnabled()) return createMemoryRoom(input);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = createMemoryRoom(input);
    const state = exportRoomState(result.room.code);
    try {
      await persistRoom(state, 0);
      await touchPlayer(state.code, state, result.token);
      return result;
    } catch (error) {
      removeRoom(state.code);
      if (!(error instanceof RoomCodeCollisionError) || attempt === 4) throw error;
    }
  }
  throw new Error("Benzersiz oda kodu üretilemedi.");
}

export async function joinGameRoom(code: string, name: string, avatar?: string, avatarConfig?: unknown, house?: unknown) {
  return withRoomLock(code, async () => {
    if (!isPersistentGameEnabled()) return joinMemoryRoom(code, name, avatar, avatarConfig, house);
    for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt += 1) {
      const loaded = await loadRoom(code);
      const result = joinMemoryRoom(code, name, avatar, avatarConfig, house);
      const state = exportRoomState(code);
      try {
        await persistRoom(state, loaded.version);
      } catch (error) {
        if (!(error instanceof GameConflictError) || attempt === MAX_CAS_ATTEMPTS - 1) throw error;
        await waitBeforeCasRetry(attempt);
        continue;
      }
      await touchPlayer(code, state, result.token);
      return result;
    }
    throw new GameConflictError("Oda eşzamanlı olarak güncelleniyor. Birkaç saniye sonra yeniden deneyin.");
  });
}

export async function readGameRoom(code: string, token: string): Promise<RoomView> {
  return withRoomLock(code, async () => {
    if (!isPersistentGameEnabled()) return readMemoryRoom(code, token);
    for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt += 1) {
      const loaded = await loadRoom(code);
      const before = JSON.stringify(loaded.state);
      const room = readMemoryRoom(code, token);
      const state = exportRoomState(code);
      try {
        if (JSON.stringify(state) !== before) await persistRoom(state, loaded.version);
      } catch (error) {
        if (!(error instanceof GameConflictError) || attempt === MAX_CAS_ATTEMPTS - 1) throw error;
        await waitBeforeCasRetry(attempt);
        continue;
      }
      await touchPlayer(code, state, token);
      return room;
    }
    throw new GameConflictError("Oda eşzamanlı olarak güncelleniyor. Birkaç saniye sonra yeniden deneyin.");
  });
}

export async function mutateGameRoom(code: string, token: string, action: string, value?: string | number) {
  return withRoomLock(code, async () => {
    if (!isPersistentGameEnabled()) return mutateMemoryRoom(code, token, action, value);
    for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt += 1) {
      const loaded = await loadRoom(code);
      let room: RoomView;
      try {
        room = mutateMemoryRoom(code, token, action, value);
      } catch (error) {
        const changedState = exportRoomState(code);
        if (JSON.stringify(changedState) !== JSON.stringify(loaded.state)) {
          try {
            await persistRoom(changedState, loaded.version);
          } catch (persistError) {
            if (!(persistError instanceof GameConflictError) || attempt === MAX_CAS_ATTEMPTS - 1) throw persistError;
            await waitBeforeCasRetry(attempt);
            continue;
          }
        }
        throw error;
      }
      const state = exportRoomState(code);
      try {
        await persistRoom(state, loaded.version);
      } catch (error) {
        if (!(error instanceof GameConflictError) || attempt === MAX_CAS_ATTEMPTS - 1) throw error;
        await waitBeforeCasRetry(attempt);
        continue;
      }
      // Lobiden ayrılan oyuncunun kaydı artık yok; son görülmesi yazılmaz.
      if (state.players.some((player) => player.token === token)) await touchPlayer(code, state, token);
      return room;
    }
    throw new GameConflictError("Oda eşzamanlı olarak güncelleniyor. Birkaç saniye sonra yeniden deneyin.");
  });
}

export async function closeGameRoom(code: string, token: string) {
  return withRoomLock(code, async () => {
    if (!isPersistentGameEnabled()) {
      closeMemoryRoom(code, token);
      return;
    }
    const { error, data } = await createSupabaseAdmin().rpc("delete_room_for_host", {
      p_code: code.toUpperCase(),
      p_token_hash: tokenHash(token),
    });
    databaseError("Oda kapatılamadı", error);
    if (data !== true) throw new Error("Odayı yalnızca kurucu kapatabilir.");
    removeRoom(code);
  });
}

export async function cleanupStaleRooms() {
  if (!isPersistentGameEnabled()) return 0;
  const { data, error } = await createSupabaseAdmin().rpc("cleanup_stale_rooms", {
    p_inactive_after: "24 hours",
    p_finished_after: "1 hour",
  });
  databaseError("Eski odalar temizlenemedi", error);
  return Number(data ?? 0);
}
