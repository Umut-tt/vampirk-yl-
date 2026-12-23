import { expect, test } from "@playwright/test";

test("field minigame keeps the player rail interactive and fits landscape and portrait viewports", async ({ browser, request }) => {
  test.setTimeout(90_000);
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
      extraRoles: ["SEER"],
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
  const post = async (action: string, token: string, value?: string | number) => {
    const response = await request.post("/api/game", {
      data: { action, code: created.room.code, token, ...(value === undefined ? {} : { value }) },
    });
    expect(response.ok(), `${action} failed: ${await response.text()}`).toBeTruthy();
  };
  for (const player of players) await post("lock-avatar", player.token);
  await post("start", players[0].token);

  const readViews = await Promise.all(players.map(async (player) => {
    const response = await request.post("/api/game", {
      data: { action: "read", code: created.room.code, token: player.token },
    });
    expect(response.ok()).toBeTruthy();
    return await response.json() as { me: { id: string; role: string | null }; seerLookQuota?: number; seerLooksRemaining?: number; seerResult?: boolean | null };
  }));
  const seerIndex = readViews.findIndex((view) => view.me.role === "SEER");
  expect(seerIndex).toBeGreaterThanOrEqual(0);
  for (const view of readViews) {
    if (view.me.role === "SEER") {
      expect(view.seerLookQuota).toBe(1);
      expect(view.seerLooksRemaining).toBe(1);
      expect(view).not.toHaveProperty("seerResult");
    } else {
      expect(view).not.toHaveProperty("seerLookQuota");
      expect(view).not.toHaveProperty("seerLooksRemaining");
      expect(view).not.toHaveProperty("seerResult");
    }
  }

  const seerPlayer = players[seerIndex];
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, permissions: ["clipboard-read", "clipboard-write"] });
  try {
    await context.addInitScript((session) => {
      localStorage.setItem("vampir-koylu-session", JSON.stringify(session));
    }, { code: created.room.code, token: seerPlayer.token });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.locator(".status-value")).toHaveText("Gizli rol kartı");
    for (const player of players) await post("role-ready", player.token);
    await expect(page.locator(".status-value")).toHaveText("Gece nöbeti");
    await expect(page.locator(".room-scene .scene-image-field.scene-active")).toBeVisible({ timeout: 15_000 });
    const overlay = page.locator(".field-game-overlay");
    await expect(overlay).toBeVisible({ timeout: 20_000 });
    const rail = page.locator(".layout-field .players-panel");
    await expect(rail).toBeVisible();
    await expect(rail.locator(".seer-rail-status")).toContainText("Bakma hakkın: 1/1");
    await page.getByRole("button", { name: "Menü" }).click();
    const inviteButton = page.locator(".topbar-invite");
    await expect(inviteButton).toBeVisible();
    await inviteButton.click();
    await expect(inviteButton).toHaveText("Bağlantı kopyalandı");
    await page.getByRole("button", { name: "Kapat", exact: true }).click();
    await expect(inviteButton).toBeHidden();

    const targets = players.filter((player) => player.id !== seerPlayer.id);
    const lookedTarget = targets[0];
    const card = rail.locator(".player-card").filter({ hasText: names[players.indexOf(lookedTarget)] });
    await card.click();
    await expect(card.locator(".avatar-action-overlay img[src*=\"avatarGozcu\"]")).toBeVisible();
    await expect(rail.locator(".seer-rail-status")).toContainText("Bu gece baktın. Kalan hak: 0/1");
    const duplicateTarget = lookedTarget;
    const duplicateResponses = await Promise.all([1, 2].map(() => request.post("/api/game", {
      data: { action: "night-action", code: created.room.code, token: seerPlayer.token, value: duplicateTarget.id },
    })));
    for (const response of duplicateResponses) expect(response.ok()).toBeTruthy();
    const selectedViewResponse = await request.post("/api/game", {
      data: { action: "read", code: created.room.code, token: seerPlayer.token },
    });
    const selectedView = await selectedViewResponse.json() as { seerLookQuota?: number; seerLooksRemaining?: number; myActionTarget: string | null };
    expect(selectedView.seerLookQuota).toBe(1);
    expect(selectedView.seerLooksRemaining).toBe(0);
    expect(selectedView.myActionTarget).toBe(duplicateTarget.id);

    const firstPlot = page.getByRole("button", { name: "Ekin ek 1", exact: true });
    await firstPlot.click({ timeout: 5000 });
    // Tohum atılır, damla çıkınca aynı yatak sulanır.
    await page.getByRole("button", { name: "Yatak 1 sula", exact: true }).click({ timeout: 5000 });
    await expect(page.locator('[data-plot-index="0"]')).toHaveAttribute("aria-pressed", "true");
    await expect(overlay.locator(".score-points")).toHaveText(/^Puan 1\d$/);

    for (const viewport of [
      { width: 844, height: 390 },
      { width: 740, height: 360 },
      { width: 915, height: 412 },
      { width: 1280, height: 800 },
      { width: 1920, height: 1080 },
      { width: 390, height: 844 },
      { width: 390, height: 664 },
      { width: 360, height: 560 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(rail).toBeVisible();
      await expect(page.locator(".menu-toggle")).toBeVisible();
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
      // Yatayda tarla, sağdaki köy sakinleri şeridinin altına girmemeli (şerit genişliği oyuncu sayısına göre değişir).
      if (viewport.width > viewport.height) {
        const railBox = await rail.boundingBox();
        expect(railBox).not.toBeNull();
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(railBox!.x + 2);
      }
      // Tarayıcı çubukları açıkken bile her yatak parmakla vurulabilir büyüklükte kalır.
      const plot = await page.locator(".farm-plot").first().boundingBox();
      expect(plot!.height, `bed height at ${viewport.width}x${viewport.height}`).toBeGreaterThanOrEqual(36);
      expect(plot!.width).toBeGreaterThanOrEqual(44);
      expect(heading!.x + heading!.width).toBeLessThanOrEqual(viewport.width);
      expect(footer!.y + footer!.height).toBeLessThanOrEqual(viewport.height);
      await page.screenshot({ path: `test-results/farm-${viewport.width}x${viewport.height}.png` });
    }

    await post("score", seerPlayer.token, 3);
    await post("end-night", players[0].token);
    await post("start-vote", players[0].token);
    await post("finish-vote", players[0].token);
    await post("next-night", players[0].token);
    const defense = page.locator(".field-game-overlay.mode-defend");
    await expect(defense).toBeVisible({ timeout: 20_000 });
    await expect(defense.locator(".field-game-hud .score-chip")).toHaveCount(3);
    await expect(defense.locator(".field-game-hud .score-chip").first()).toHaveText(/^Kovulan 0\/\d+$/);
    for (const viewport of [
      { width: 844, height: 390 },
      { width: 740, height: 360 },
      { width: 915, height: 412 },
      { width: 1280, height: 800 },
      { width: 1920, height: 1080 },
      { width: 390, height: 844 },
      { width: 390, height: 664 },
      { width: 360, height: 560 },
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
