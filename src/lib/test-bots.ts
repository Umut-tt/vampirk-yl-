"use client";

import type { PlayerView, RoomView } from "@/lib/game";
import { httpGameService } from "@/lib/game-service";
import { PLAYER_AVATARS } from "@/lib/player-avatars";

/**
 * Test botları: tek cihazla oyunu baştan sona denemek için. Botlar normal oyuncu gibi odaya
 * katılır; jetonları yalnızca kurucunun tarayıcısında tutulur ve kurucunun sayfası açıkken
 * onları oynatır. Oyun kuralları sunucuda aynen uygulanır, botlara özel bir kısayol yoktur.
 *
 * Yalnızca geliştirme ortamında, Vercel önizlemelerinde veya NEXT_PUBLIC_ENABLE_TEST_BOTS=1 ile görünür.
 */
export const TEST_BOTS_ENABLED =
  process.env.NODE_ENV === "development" ||
  process.env.NEXT_PUBLIC_VERCEL_ENV === "preview" ||
  process.env.NEXT_PUBLIC_ENABLE_TEST_BOTS === "1";

export type TestBot = { name: string; token: string };

const BOT_NAMES = ["Bot Ayşe", "Bot Mert", "Bot Deniz", "Bot Ece", "Bot Can", "Bot Selin", "Bot Kaan", "Bot Nil", "Bot Efe", "Bot Su", "Bot Ali"];
const storageKey = (code: string) => `vk:test-bots:${code}`;

export function loadBots(code: string): TestBot[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(storageKey(code)) ?? "[]") as TestBot[];
    return Array.isArray(parsed) ? parsed.filter((bot) => typeof bot?.token === "string") : [];
  } catch {
    return [];
  }
}

function saveBots(code: string, bots: TestBot[]) {
  try {
    window.localStorage.setItem(storageKey(code), JSON.stringify(bots));
  } catch {
    // Kayıt yapılamazsa botlar yalnızca bu sayfa açıkken çalışır.
  }
}

export function forgetBots(code: string) {
  try {
    window.localStorage.removeItem(storageKey(code));
  } catch {
    // yok say
  }
}

/** Odaya `count` bot ekler; her biri boşta bir karakter seçip kilitler. */
export async function addBots(room: RoomView, count: number): Promise<TestBot[]> {
  const existing = loadBots(room.code);
  const usedNames = new Set(room.players.map((player) => player.name));
  const takenAvatars = new Set(room.players.filter((player) => player.avatarLocked).map((player) => player.cosmetics.avatar));
  const added: TestBot[] = [];
  for (const name of BOT_NAMES) {
    if (added.length >= count) break;
    if (usedNames.has(name)) continue;
    const avatar = PLAYER_AVATARS.find((item) => !takenAvatars.has(item));
    if (!avatar) break;
    const joined = await httpGameService.joinRoom(room.code, name, avatar);
    takenAvatars.add(avatar);
    await httpGameService.act(room.code, joined.token, "lock-avatar");
    added.push({ name, token: joined.token });
  }
  const all = [...existing, ...added];
  saveBots(room.code, all);
  return all;
}

const pick = <T,>(items: T[]): T | undefined => items[Math.floor(Math.random() * items.length)];

/** Bir botun bu andaki görünümüne bakıp gerekiyorsa tek bir hamle yapar. */
async function stepBot(code: string, bot: TestBot) {
  const view = await httpGameService.readRoom(code, bot.token);
  const me = view.me;
  const others = (filter: (player: PlayerView) => boolean) => view.players.filter((player) => player.id !== me.id && player.alive && filter(player));
  const act = (action: string, value?: string | number) => httpGameService.act(code, bot.token, action, value);

  if (view.phase === "LOBBY") {
    if (!me.avatarLocked) await act("lock-avatar");
    return;
  }
  if (view.phase === "ROLE_REVEAL") {
    if (!view.meReady) await act("role-ready");
    return;
  }
  if (!me.alive) return;
  if (view.phase === "NIGHT") {
    if (me.role === "VAMPIRE") {
      // Diğer vampirlerin (gerçek oyuncu dahil) en çok seçtiği hedefe katılır; böylece hedefte anlaşılır.
      const counts = Object.entries(view.vampireTargetCounts ?? {}).sort((a, b) => b[1] - a[1]);
      const leader = counts[0]?.[0];
      const target = leader ?? view.myActionTarget ?? pick(others((player) => player.role !== "VAMPIRE"))?.id;
      if (target && target !== view.myActionTarget) await act("night-action", target);
    } else if (me.role === "DOCTOR" && !view.myActionTarget) {
      const target = pick(view.players.filter((player) => player.alive && player.id !== view.lastProtectedId));
      if (target) await act("night-action", target.id);
    } else if (me.role === "SEER" && !view.seerLookedTonight && (view.seerLooksRemaining ?? 0) > 0) {
      const target = pick(others(() => true));
      if (target) await act("night-action", target.id);
    }
    return;
  }
  if (view.phase === "VOTING") {
    if (!view.hasVoted && !view.voteResult) {
      const target = pick(others(() => true));
      if (target) await act("vote", target.id);
    }
    return;
  }
  if (view.phase === "HUNTER_CHOICE" && view.isMyHunterChoice) {
    const target = pick(others(() => true));
    if (target) await act("hunter-shot", target.id);
  }
}

/** Botları sırayla oynatır; tek bir botun hatası diğerlerini durdurmaz. */
export async function stepBots(code: string, bots: TestBot[]) {
  for (const bot of bots) {
    try {
      await stepBot(code, bot);
    } catch {
      // Ör. faz o sırada değişti veya bot odadan düştü; bir sonraki turda yeniden denenir.
    }
  }
}
