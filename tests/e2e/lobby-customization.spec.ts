import { expect, test } from "@playwright/test";

test("lobby customization is editable until the avatar is locked", async ({ browser, request }) => {
  const createdResponse = await request.post("/api/game", {
    data: {
      action: "create",
      name: "Lobby Test",
      villageName: "Karakter Köyü",
      vampireCount: 1,
      doctorCount: 1,
      reward: "garlic",
      avatar: "villager-01",
    },
  });
  const created = await createdResponse.json() as { token: string; room: { code: string } };
  expect(createdResponse.ok()).toBeTruthy();

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    await context.addInitScript((session) => {
      localStorage.setItem("vampir-koylu-session", JSON.stringify(session));
    }, { code: created.room.code, token: created.token });
    const page = await context.newPage();
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Herkes masada mı?" })).toBeVisible();
    await expect(page.locator(".avatar-config-preview strong")).toHaveText("Lobby Test");
    await expect(page.locator(".avatar-config-preview small")).toHaveText("Ekinci");
    await expect(page.getByRole("button", { name: "Ten sonraki" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Rastgele", exact: true })).toBeVisible();
    await page.screenshot({ path: "test-results/lobby-customization.png" });
    await page.locator(".avatar-config-editor").scrollIntoViewIfNeeded();
    await page.screenshot({ path: "test-results/lobby-editor.png" });

    await page.getByRole("button", { name: "Ten sonraki" }).click();
    await expect(page.locator(".avatar-config-control").filter({ hasText: "Ten" })).toContainText("Esmer");

    await page.getByRole("button", { name: "SEÇİMİMİ KİLİTLE" }).click();
    await expect(page.getByRole("button", { name: "KİLİDİ AÇ · DEĞİŞTİR" })).toBeVisible();
    await expect(page.locator(".avatar-config-editor")).toHaveCount(0);
    await expect(page.locator(".avatar-picker")).toHaveCount(0);

    await page.getByRole("button", { name: "KİLİDİ AÇ · DEĞİŞTİR" }).click();
    await expect(page.getByRole("button", { name: "Ten sonraki" })).toBeVisible();
    await expect(page.locator(".avatar-picker")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("a dead player gets spectator guidance and follows the host into voting", async ({ browser, request }) => {
  const names = ["HostSpec", "SpecOne", "SpecTwo", "SpecThree"];
  const avatars = ["villager-01", "villager-02", "villager-03", "villager-04"];
  const createdResponse = await request.post("/api/game", {
    data: {
      action: "create",
      name: names[0],
      villageName: "İzleyici Köyü",
      vampireCount: 1,
      doctorCount: 1,
      reward: "garlic",
      avatar: avatars[0],
    },
  });
  const created = await createdResponse.json() as { token: string; room: { code: string; me: { id: string } } };
  expect(createdResponse.ok()).toBeTruthy();
  const players = [{ name: names[0], token: created.token, id: created.room.me.id }];
  for (const [index, name] of names.slice(1).entries()) {
    const response = await request.post("/api/game", {
      data: { action: "join", code: created.room.code, name, avatar: avatars[index + 1] },
    });
    const joined = await response.json() as { token: string; room: { me: { id: string } } };
    expect(response.ok()).toBeTruthy();
    players.push({ name, token: joined.token, id: joined.room.me.id });
  }

  const post = async (action: string, token: string, value?: string) => {
    const response = await request.post("/api/game", {
      data: { action, code: created.room.code, token, ...(value === undefined ? {} : { value }) },
    });
    expect(response.ok(), `${action} failed: ${await response.text()}`).toBeTruthy();
    return await response.json() as { me: { role: string | null }; phase: string };
  };
  for (const player of players) await post("lock-avatar", player.token);
  await post("start", players[0].token);
  for (const player of players) await post("role-ready", player.token);
  const roles = await Promise.all(players.map(async (player) => ({
    player,
    role: (await post("read", player.token)).me.role,
  })));
  const vampire = roles.find((entry) => entry.role === "VAMPIRE")?.player;
  const doctor = roles.find((entry) => entry.role === "DOCTOR")?.player;
  const victim = roles.find((entry) => entry.role === "VILLAGER")?.player;
  const other = players.find((player) => player.id !== victim?.id && player.id !== doctor?.id);
  if (!vampire || !doctor || !victim || !other) throw new Error("Could not prepare a victim without doctor protection");
  await post("night-action", vampire.token, victim.id);
  await post("night-action", doctor.token, other.id);
  await post("end-night", players[0].token);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    await context.addInitScript((session) => {
      localStorage.setItem("vampir-koylu-session", JSON.stringify(session));
    }, { code: created.room.code, token: victim.token });
    const page = await context.newPage();
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Öldün. Kurucu oylamayı başlatacak." })).toBeVisible();
    await expect(page.locator(".phase-card .result-box")).toHaveCount(0);
    await expect(page.locator(".players-panel .player-card.dead")).toContainText("ÖLDÜ");
    await expect(page.locator(".players-panel .player-card.selectable")).toHaveCount(0);
    await page.screenshot({ path: "test-results/dead-spectator.png" });

    await post("start-vote", players[0].token);
    await expect(page.getByRole("heading", { name: "Kimi köyden kovuyorsun?" })).toBeVisible();
    await expect(page.locator(".phase-card")).toContainText("Öldün, izleyebilirsin. Oy veremezsin.");
  } finally {
    await context.close();
  }
});
