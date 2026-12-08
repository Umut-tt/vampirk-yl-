import { expect, test, type APIRequestContext } from "@playwright/test";

type PlayerSession = { name: string; token: string; id: string };
type RoomViewFixture = { phase: string; me: { id: string; role: string | null }; myActionTarget: string | null };

async function post<T>(request: APIRequestContext, code: string, token: string, action: string, value?: string): Promise<T> {
  const response = await request.post("/api/game", { data: { action, code, token, ...(value === undefined ? {} : { value }) } });
  const payload = await response.json() as T;
  expect(response.ok(), `${action} failed: ${JSON.stringify(payload)}`).toBeTruthy();
  return payload;
}

// Yavaş ağda (Vercel + Supabase gecikmesi) eski bir yoklama yanıtı, tıklamadan sonra gelip
// seçimi geri almamalı; seçim tıklar tıklamaz görünmeli ve kurucu düğmesi çift gönderilmemeli.
test("slow network: a tap shows at once and is not undone by an older poll", async ({ browser, request }) => {
  const names = ["SlowHost", "SlowOne", "SlowTwo", "SlowThree"];
  const created = await (await request.post("/api/game", {
    data: { action: "create", name: names[0], villageName: "Yavaş Ağ", vampireCount: 1, doctorCount: 1, reward: "garlic", avatar: "villager-01" },
  })).json() as { token: string; room: { code: string; me: { id: string } } };
  const code = created.room.code;
  const players: PlayerSession[] = [{ name: names[0], token: created.token, id: created.room.me.id }];
  for (const [index, name] of names.slice(1).entries()) {
    const joined = await (await request.post("/api/game", {
      data: { action: "join", code, name, avatar: `villager-0${index + 2}` },
    })).json() as { token: string; room: { me: { id: string } } };
    players.push({ name, token: joined.token, id: joined.room.me.id });
  }
  for (const player of players) await post(request, code, player.token, "lock-avatar");
  await post(request, code, players[0].token, "start");
  await post(request, code, players[0].token, "begin-night");
  const views = await Promise.all(players.map((player) => post<RoomViewFixture>(request, code, player.token, "read")));
  const vampireIndex = views.findIndex((view) => view.me.role === "VAMPIRE");
  const target = players.find((player, index) => index !== vampireIndex)!;

  const context = await browser.newContext({ viewport: { width: 844, height: 390 } });
  await context.addInitScript((session) => localStorage.setItem("vampir-koylu-session", JSON.stringify(session)),
    { code, token: players[vampireIndex].token });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator(".status-value")).toHaveText("Gece nöbeti");

  // Okumalar 1.5 sn, işlemler 0.6 sn gecikmeli: tıklamadan önce başlayan bir okuma, işlemden sonra döner.
  await page.route("**/api/game", async (route) => {
    const body = route.request().postDataJSON() as { action?: string } | null;
    const delay = body?.action === "read" ? 1500 : body?.action === "night-action" ? 600 : 0;
    const response = await route.fetch().catch(() => null);
    if (!response) return;
    const payload = await response.body();
    await new Promise((resolve) => setTimeout(resolve, delay));
    await route.fulfill({ status: response.status(), headers: response.headers(), body: payload }).catch(() => undefined);
  });
  await page.waitForTimeout(400);

  const card = page.locator(".players-panel .player-card").filter({ hasText: target.name });
  await card.click();
  await expect(card).toHaveClass(/selected/, { timeout: 300 });
  for (let check = 0; check < 12; check += 1) {
    await expect(card).toHaveClass(/selected/, { timeout: 50 });
    await page.waitForTimeout(250);
  }
  const vampireView = await post<RoomViewFixture>(request, code, players[vampireIndex].token, "read");
  expect(vampireView.myActionTarget).toBe(target.id);
  await context.close();
});
