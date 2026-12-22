import { NextResponse } from "next/server";
import {
  closeGameRoom,
  createGameRoom,
  joinGameRoom,
  mutateGameRoom,
  readGameRoom,
  GameConflictError,
} from "@/lib/game-repository";
import type { ExtraRole, Reward } from "@/lib/game";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (body.action === "create") {
      const result = await createGameRoom({
        name: String(body.name ?? ""),
        villageName: String(body.villageName ?? ""),
        vampireCount: Number(body.vampireCount),
        doctorCount: Number(body.doctorCount),
        reward: body.reward as Reward,
        isPro: Boolean(body.isPro),
        extrasUnlockedByAd: Boolean(body.extrasUnlockedByAd),
        extraRoles: Array.isArray(body.extraRoles) ? body.extraRoles as ExtraRole[] : [],
        avatar: typeof body.avatar === "string" ? body.avatar : undefined,
        avatarConfig: body.avatarConfig,
        house: body.house,
      });
      return NextResponse.json(result);
    }
    if (body.action === "join") {
      return NextResponse.json(await joinGameRoom(
        String(body.code ?? ""),
        String(body.name ?? ""),
        typeof body.avatar === "string" ? body.avatar : undefined,
        body.avatarConfig,
        body.house,
      ));
    }
    if (body.action === "read") {
      return NextResponse.json(await readGameRoom(String(body.code ?? ""), String(body.token ?? "")));
    }
    if (body.action === "close-room") {
      await closeGameRoom(String(body.code ?? ""), String(body.token ?? ""));
      return NextResponse.json({ closed: true });
    }
    return NextResponse.json(
      await mutateGameRoom(String(body.code ?? ""), String(body.token ?? ""), String(body.action ?? ""), body.value),
    );
  } catch (error) {
    const status = error instanceof GameConflictError ? error.status : 400;
    return NextResponse.json({ error: error instanceof Error ? error.message : "İşlem tamamlanamadı." }, { status });
  }
}
