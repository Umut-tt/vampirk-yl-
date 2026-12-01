import type { Reward, RoomView } from "@/lib/game";

export interface GameService {
  createRoom(input: {
    name: string;
    vampireCount: number;
    doctorCount: number;
    reward: Reward;
    isPro: boolean;
    avatar?: string;
  }): Promise<{ token: string; room: RoomView }>;
  joinRoom(code: string, name: string, avatar?: string): Promise<{ token: string; room: RoomView }>;
  readRoom(code: string, token: string): Promise<RoomView>;
  act(code: string, token: string, action: string, value?: string | number): Promise<RoomView>;
  closeRoom(code: string, token: string): Promise<void>;
}

async function post(body: Record<string, unknown>) {
  const response = await fetch("/api/game", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "İşlem tamamlanamadı.");
  return data;
}

export const httpGameService: GameService = {
  createRoom: (input) => post({ action: "create", ...input }),
  joinRoom: (code, name, avatar) => post({ action: "join", code, name, avatar }),
  readRoom: (code, token) => post({ action: "read", code, token }),
  act: (code, token, action, value) => post({ action, code, token, value }),
  closeRoom: async (code, token) => { await post({ action: "close-room", code, token }); },
};
