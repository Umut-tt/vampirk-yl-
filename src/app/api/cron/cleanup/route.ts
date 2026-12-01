import { NextResponse } from "next/server";
import { cleanupStaleRooms } from "@/lib/game-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Yetkisiz." }, { status: 401 });
  }
  try {
    const deleted = await cleanupStaleRooms();
    return NextResponse.json({ deleted });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Oda temizliği başarısız." },
      { status: 500 },
    );
  }
}
