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
import { createSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase-admin";

const MAX_CAS_ATTEMPTS = 5;
const roomLocks = new Map<string, Promise<void>>();

export class GameConflictError extends Error {
  status = 409;
}

class RoomCodeCollisionError extends Error {}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function waitBeforeCasRetry(attempt: number) {
  return new Promise((resolve) => setTimeout(resolve, 15 * (attempt + 1)));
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
    farm: storedState.farm ?? {
      cycle: Math.ceil(Math.max(1, storedState.night) / 3),
      planted: 0,
      protected: 0,
      harvested: 0,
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

async function touchPlayer(code: string, state: RoomState, token: string) {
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
  vampireCount: number;
  doctorCount: number;
  reward: Reward;
  isPro?: boolean;
  avatar?: string;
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

export async function joinGameRoom(code: string, name: string, avatar?: string) {
  return withRoomLock(code, async () => {
    if (!isPersistentGameEnabled()) return joinMemoryRoom(code, name, avatar);
    for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt += 1) {
      const loaded = await loadRoom(code);
      const result = joinMemoryRoom(code, name, avatar);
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
      await touchPlayer(code, state, token);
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
