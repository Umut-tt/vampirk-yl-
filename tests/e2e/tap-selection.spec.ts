import { expect, test, type APIRequestContext } from "@playwright/test";

// Telefonda "birkaç kez dokunmak gerekiyor" sorunu: arka plandaki yenileme, dokunuştan önce başlayıp
// sonra dönünce eski durumu yazıyor ve seçimi siliyordu. Burada yenilemeler bilerek geciktirilir;
// tek dokunuşun seçimi kalıcı olarak yapması beklenir.

type View = { phase: string; me: { id: string; role: string | null }; myActionTarget: string | null; myVoteTarget?: string | null };

async function post<T>(request: APIRequestContext, data: Record<string, unknown>): Promise<T> {
  const response = await request.post("/api/game", { data });
  const payload = await response.json() as T;
  expect(response.ok(), `${String(data.action)} failed: ${JSON.stringify(payload)}`).toBeTruthy();
  return payload;
}

test("a single tap selects a night target and a vote even while slow refreshes are in flight", async ({ browser, request }) => {
  test.setTimeout(90_000);
  const names = ["TapHost", "TapOne", "TapTwo", "TapThree"];
  const created = await post<{ token: string; room: View & { code: string } }>(request, {
    action: "create", name: names[0], vampireCount: 1, doctorCount: 1, reward: "garlic", avatar: "villager-01",
  });
  const code = created.room.code;
  const players = [{ name: names[0], token: created.token, id: created.room.me.id }];
  for (const [index, name] of names.slice(1).entries()) {
    const joined = await post<{ token: string; room: View }>(request, { action: "join", code, name, avatar: `villager-0${index + 2}` });
    players.push({ name, token: joined.token, id: joined.room.me.id });
  }
  for (const player of players) await post(request, { action: "lock-avatar", code, token: player.token });
  await post(request, { action: "start", code, token: players[0].token });
  const views = await Promise.all(players.map((player) => post<View>(request, { action: "read", code, token: player.token })));
  const vampire = players[views.findIndex((view) => view.me.role === "VAMPIRE")];
  const target = players.find((player) => player.id !== vampire.id)!;

  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true });
  try {
    await context.addInitScript((session) => {
      localStorage.setItem("vampir-koylu-session", JSON.stringify(session));
    }, { code, token: vampire.token });
    const page = await context.newPage();
    // Okuma (yenileme) isteklerini geciktir: dokunuştan önce başlayan bir yenileme, işlem cevabından sonra döner.
    await page.route("**/api/game", async (route) => {
      const body = route.request().postDataJSON() as { action?: string } | null;
      if (body?.action !== "read") return route.continue();
      // Sunucu durumu hemen okunur ama cevap geç teslim edilir: tam olarak "eski" bir yenileme.
      const response = await route.fetch();
      const payload = await response.body();
      await new Promise((resolve) => setTimeout(resolve, 900));
      await route.fulfill({ status: response.status(), headers: response.headers(), body: payload }).catch(() => undefined);
    });
    await page.goto("/");
    await post(request, { action: "begin-night", code, token: players[0].token });
    await expect(page.locator(".status-value")).toHaveText("Gece nöbeti", { timeout: 15_000 });

    const card = page.locator(".players-panel .player-card").filter({ hasText: target.name });
    await card.tap();
    await expect(card).toHaveClass(/selected/);
    // Birkaç yenileme döngüsü boyunca seçim bir an bile kaybolmamalı (eski yenileme cevabı onu silmemeli).
    const lostAt = await page.evaluate(async (name) => {
      const lost: number[] = [];
      for (let i = 0; i < 40; i += 1) {
        const cardEl = [...document.querySelectorAll(".players-panel .player-card")].find((el) => el.textContent?.includes(name));
        if (!cardEl?.classList.contains("selected")) lost.push(i);
        await new Promise((resolve) => setTimeout(resolve, 75));
      }
      return lost;
    }, target.name);
    expect(lostAt, "seçim yenileme sırasında kayboldu").toEqual([]);
    const nightView = await post<View>(request, { action: "read", code, token: vampire.token });
    expect(nightView.myActionTarget).toBe(target.id);

    // Gece sona ermeden hedef değiştirilebilir; son seçim geçerli olur.
    const second = players.find((player) => player.id !== vampire.id && player.id !== target.id)!;
    const secondCard = page.locator(".players-panel .player-card").filter({ hasText: second.name });
    await secondCard.tap();
    await expect(secondCard).toHaveClass(/selected/);
    await page.waitForTimeout(2_000);
    expect((await post<View>(request, { action: "read", code, token: vampire.token })).myActionTarget).toBe(second.id);

    await post(request, { action: "end-night", code, token: players[0].token });
    await post(request, { action: "start-vote", code, token: players[0].token });
    await expect(page.getByRole("heading", { name: "Kimi köyden kovuyorsun?" })).toBeVisible({ timeout: 15_000 });
    const voteCard = page.locator(".players-panel .player-card.vote-target").first();
    await voteCard.tap();
    await expect(voteCard).toHaveClass(/vote-selected/);
    await page.waitForTimeout(2_500);
    await expect(voteCard).toHaveClass(/vote-selected/);
  } finally {
    await context.close();
  }
});
