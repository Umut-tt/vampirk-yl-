import { expect, test } from "@playwright/test";

test("field minigame fits the scene and keeps the invite action reachable at supported viewports", async ({ browser, request }) => {
  const names = ["FarmHost", "FarmOne", "FarmTwo", "FarmThree"];
  const avatars = ["villager-01", "villager-02", "villager-03", "villager-04"];
  const createdResponse = await request.post("/api/game", {
    data: {
      action: "create",
      name: names[0],
      villageName: "Tarla Testi",
      vampireCount: 1,
      doctorCount: 1,
      reward: "garlic",
      avatar: avatars[0],
    },
  });
  const created = await createdResponse.json() as { token: string; room: { code: string; me: { id: string } } };
  expect(createdResponse.ok()).toBeTruthy();
  const players = [{ token: created.token, id: created.room.me.id }];
  for (const [index, name] of names.slice(1).entries()) {
    const response = await request.post("/api/game", {
      data: { action: "join", code: created.room.code, name, avatar: avatars[index + 1] },
    });
    const joined = await response.json() as { token: string; room: { me: { id: string } } };
    expect(response.ok()).toBeTruthy();
    players.push({ token: joined.token, id: joined.room.me.id });
  }
  const post = async (action: string, token: string, value?: number) => {
    const response = await request.post("/api/game", {
      data: { action, code: created.room.code, token, ...(value === undefined ? {} : { value }) },
    });
    expect(response.ok(), `${action} failed: ${await response.text()}`).toBeTruthy();
  };
  for (const player of players) await post("lock-avatar", player.token);
  await post("start", players[0].token);
  for (const player of players) await post("role-ready", player.token);

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  try {
    await context.addInitScript((session) => {
      localStorage.setItem("vampir-koylu-session", JSON.stringify(session));
    }, { code: created.room.code, token: players[0].token });
    const page = await context.newPage();
    await page.goto("/");
    const overlay = page.locator(".field-game-overlay");
    await expect(overlay).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".night-minigame-active .players-panel")).toBeHidden();
    const inviteButton = page.locator(".mini-game-invite");
    await expect(inviteButton).toBeVisible();
    await inviteButton.click();
    await expect(inviteButton).toHaveText("BAĞLANTI KOPYALANDI");

    for (const viewport of [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(viewport);
      const bounds = await overlay.boundingBox();
      const heading = await page.locator(".field-game-heading").boundingBox();
      const footer = await page.locator(".field-game-footer").boundingBox();
      expect(bounds).not.toBeNull();
      expect(heading).not.toBeNull();
      expect(footer).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.y).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height);
      expect(heading!.x + heading!.width).toBeLessThanOrEqual(viewport.width);
      expect(footer!.y + footer!.height).toBeLessThanOrEqual(viewport.height);
      await page.screenshot({ path: `test-results/farm-${viewport.width}x${viewport.height}.png` });
    }

    await post("score", players[0].token, 3);
    await post("end-night", players[0].token);
    await post("start-vote", players[0].token);
    await post("finish-vote", players[0].token);
    await post("next-night", players[0].token);
    const defense = page.locator(".field-game-overlay.mode-defend");
    await expect(defense).toBeVisible({ timeout: 20_000 });
    await expect(defense.locator(".field-game-hud .score-chip")).toHaveCount(2);
    await expect(defense.locator(".field-game-hud .score-chip").nth(1)).toHaveText("VURULAN 0/3");
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(viewport);
      const hud = await defense.locator(".field-game-hud").boundingBox();
      expect(hud).not.toBeNull();
      expect(hud!.x).toBeGreaterThanOrEqual(0);
      expect(hud!.x + hud!.width).toBeLessThanOrEqual(viewport.width);
      expect(hud!.y).toBeGreaterThanOrEqual(0);
      expect(hud!.y + hud!.height).toBeLessThanOrEqual(viewport.height);
      await page.screenshot({ path: `test-results/defend-${viewport.width}x${viewport.height}.png` });
    }
  } finally {
    await context.close();
  }
});
