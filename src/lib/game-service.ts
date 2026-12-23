import type { ExtraRole, Reward, RoomView } from "@/lib/game";
import type { HouseConfig } from "@/lib/house-cosmetics";
import type { AvatarConfig } from "@/lib/player-avatars";

export class GameServiceError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "GameServiceError";
  }
}

export interface GameService {
  createRoom(input: {
    name: string;
    villageName: string;
    vampireCount: number;
    doctorCount: number;
    reward: Reward;
    extraRoles: ExtraRole[];
    avatar?: string;
    avatarConfig?: AvatarConfig;
    house?: HouseConfig;
  }): Promise<{ token: string; room: RoomView }>;
  joinRoom(code: string, name: string, avatar?: string, avatarConfig?: AvatarConfig, house?: HouseConfig): Promise<{ token: string; room: RoomView }>;
  readRoom(code: string, token: string): Promise<RoomView>;
  act(code: string, token: string, action: string, value?: string | number): Promise<RoomView>;
  closeRoom(code: string, token: string): Promise<void>;
}

/** Telefon arka plandan dönünce yarım kalan istek sonsuza kadar askıda kalmasın. */
const REQUEST_TIMEOUT_MS = 12_000;

/** İstek sunucuya hiç ulaşmadıysa (internet yok, zaman aşımı) true. */
export function isConnectionError(cause: unknown) {
  return cause instanceof GameServiceError && cause.status === 0;
}

async function post(body: Record<string, unknown>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  let data;
  try {
    response = await fetch("/api/game", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: controller.signal,
    });
    data = await response.json().catch((cause) => {
      if (controller.signal.aborted) throw cause;
      return {};
    });
  } catch {
    throw new GameServiceError("İnternet bağlantısı yok. Bağlantını kontrol edip yeniden dene.", 0);
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) throw new GameServiceError(data.error ?? "İşlem tamamlanamadı.", response.status);
  return data;
}

const RETRYABLE_ACTIONS = new Set(["vote", "score", "night-action", "witch-heal", "witch-poison", "witch-cancel", "abstain", "leave", "play-again"]);

export const httpGameService: GameService = {
  createRoom: (input) => post({ action: "create", ...input }),
  joinRoom: (code, name, avatar, avatarConfig, house) => post({ action: "join", code, name, avatar, avatarConfig, house }),
  readRoom: (code, token) => post({ action: "read", code, token }),
  act: async (code, token, action, value) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await post({ action, code, token, value });
      } catch (error) {
        if (!(error instanceof GameServiceError) || error.status !== 409 || !RETRYABLE_ACTIONS.has(action) || attempt === 2) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, 40 + Math.floor(Math.random() * 100)));
      }
    }
    throw new Error("İşlem tamamlanamadı.");
  },
  closeRoom: async (code, token) => { await post({ action: "close-room", code, token }); },
};
