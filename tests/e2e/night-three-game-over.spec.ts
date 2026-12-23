import { expect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";

const ROLE_LABELS: Record<string, string> = { VILLAGER: "Köylü", VAMPIRE: "Vampir", DOCTOR: "Doktor", SEER: "Gözcü", JESTER: "Soytarı", HUNTER: "Avcı", WITCH: "Cadı", MAYOR: "Muhtar" };

type TestPlayer = { name: string; token: string; id: string; role: string | null };
type PlayerFixture = {
  id: string;
  name: string;
  role: string | null;
  alive: boolean;
  avatarLocked: boolean;
  cosmetics: { avatar: string; avatarConfig: Record<string, number> };
  score: number | null;
  garlic: number;
  voteBonus: number;
  witchHealUsed: boolean;
  witchPoisonUsed: boolean;
};
type RoomViewFixture = {
  code: string;
  villageName: string;
  phase: string;
  hostId: string;
  settings: { vampireCount: number; doctorCount: number; extraRoles: string[]; nightSeconds: number; reward: string };
  me: PlayerFixture;
  players: PlayerFixture[];
  night: number;
  farm: { mode: string; planted: number; protected: number; harvested: number; seed: number; beaverCount: number; cropCount: number };
  deadline: number | null;
  lastProtectedId: string | null;
  vampireTargetCounts: Record<string, number>;
  myActionTarget: string | null;
  myVoteTarget: string | null;
  voteCount: number;
  roleRevealReadyCount: number;
  meReady: boolean;
  isMyHunterChoice: boolean;
  witchHealTarget: string | null;
  witchPoisonTarget: string | null;
  seerResult?: boolean | null;
  seerLookQuota?: number;
  seerLooksRemaining?: number;
  nightResult: { attackAgreed: boolean; saved: boolean; garlicSaved: boolean; killedPlayerIds: string[]; awardedPlayerIds: string[] } | null;
  voteResult: { counts: Record<string, number>; eliminatedPlayerId: string | null } | null;
  hasVoted: boolean;
  winner: string | null;
};

async function post<T>(
  request: APIRequestContext,
  code: string,
  token: string,
  action: string,
  value?: string | number,
): Promise<T> {
  const response = await request.post("/api/game", {
    data: { action, code, token, ...(value === undefined ? {} : { value }) },
  });
  const payload = await response.json() as T;
  expect(response.ok(), `${action} failed: ${JSON.stringify(payload)}`).toBeTruthy();
  return payload;
}

test("UI completes the third-night harvest and the game-over vote", async ({ browser, request }) => {
  test.setTimeout(120_000);
  const names = ["HarvestHost", "HarvestOne", "HarvestTwo", "HarvestThree"];
  const avatars = ["villager-01", "villager-02", "villager-03", "villager-04"];
  const createdResponse = await request.post("/api/game", {
    data: {
      action: "create",
      name: names[0],
      villageName: "Üçüncü Gece",
      vampireCount: 1,
      doctorCount: 1,
      reward: "garlic",
      avatar: avatars[0],
    },
  });
  const created = await createdResponse.json() as { token: string; room: { code: string; me: { id: string } } };
  expect(createdResponse.ok()).toBeTruthy();
  const code = created.room.code;
  const players: TestPlayer[] = [{ name: names[0], token: created.token, id: created.room.me.id, role: null }];
  for (const [index, name] of names.slice(1).entries()) {
    const response = await request.post("/api/game", {
      data: { action: "join", code, name, avatar: avatars[index + 1] },
    });
    const joined = await response.json() as { token: string; room: { me: { id: string } } };
    expect(response.ok()).toBeTruthy();
    players.push({ name, token: joined.token, id: joined.room.me.id, role: null });
  }
  for (const player of players) await post(request, code, player.token, "lock-avatar");
  await post(request, code, players[0].token, "start");
  for (const player of players) await post(request, code, player.token, "role-ready");
  const roleViews = await Promise.all(players.map((player) =>
    post<RoomViewFixture>(request, code, player.token, "read")));
  for (const [index, view] of roleViews.entries()) players[index].role = view.me.role;
  const vampire = players.find((player) => player.role === "VAMPIRE");
  const doctor = players.find((player) => player.role === "DOCTOR");
  const villagers = players.filter((player) => player.role === "VILLAGER");
  if (!vampire || !doctor || villagers.length !== 2) throw new Error("Could not prepare the four-player role set");

  for (let night = 1; night <= 2; night += 1) {
    await post(request, code, players[0].token, "score", 3);
    await post(request, code, players[0].token, "end-night");
    await post(request, code, players[0].token, "start-vote");
    await post(request, code, players[0].token, "finish-vote");
    await post(request, code, players[0].token, "next-night");
  }

  const victim = villagers.find((player) => player.id !== players[0].id);
  const finalVoteTarget = villagers.find((player) => player.id !== victim?.id);
  if (!victim || !finalVoteTarget) throw new Error("Could not select distinct night and vote victims");
  await post(request, code, vampire.token, "night-action", victim.id);
  await post(request, code, doctor.token, "night-action", players[0].id);
  const nightThree = await post<RoomViewFixture>(request, code, players[0].token, "read");
  // Kunduzları hiç kovmasa da kurucuya biçecek en az iki ekin kalır.
  expect(nightThree.farm.cropCount).toBeGreaterThanOrEqual(2);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const extraContexts: BrowserContext[] = [];
  try {
    await context.addInitScript((session) => {
      localStorage.setItem("vampir-koylu-session", JSON.stringify(session));
    }, { code, token: players[0].token });
    const page = await context.newPage();
    await page.goto("/");

    const game = page.locator(".field-game-overlay.mode-harvest");
    await expect(game).toBeVisible({ timeout: 20_000 });
    await expect(game.locator(".farm-plot")).toHaveCount(12);
    // Olgunlaşan ekinler parmağı tarlada gezdirerek biçilir.
    const goal = nightThree.farm.cropCount;
    await expect(game.locator(".score-chip").first()).toHaveText(`Toplanan 0/${goal}`);
    for (let cut = 1; cut <= goal; cut += 1) {
      const ripe = game.locator('[data-status="ripe"], [data-status="crow"]').first();
      const box = (await ripe.boundingBox({ timeout: 15_000 }))!;
      await page.mouse.move(box.x + 4, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width - 4, box.y + box.height / 2, { steps: 4 });
      await page.mouse.up();
      await expect(game.locator('[data-status="cut"]')).toHaveCount(cut);
    }
    await expect(game.locator(".score-chip").first()).toHaveText(`Toplanan ${goal}/${goal}`);

    await expect(game).toBeHidden({ timeout: 30_000 });
    await page.getByRole("button", { name: "Geceyi bitir" }).click();
    await expect(page.getByRole("heading", { name: `${victim.name} gece elendi.` })).toBeVisible();
    await page.getByRole("button", { name: "Gündüz oylamasına geç" }).click();
    await expect(page.getByRole("heading", { name: "Kimi köyden sürüyorsun?" })).toBeVisible();

    await page.locator(".players-panel .player-card").filter({ hasText: finalVoteTarget.name }).click();
    await expect(page.locator(".vote-progress")).toHaveText("1/3 oy verildi");
    await page.getByRole("button", { name: "Oylamayı bitir" }).click();
    await expect(page.getByRole("heading", { name: "Vampirler kazandı" })).toBeVisible();
    await expect(page.locator(".role-gallery .mini-card").filter({ hasText: players[0].name })).toContainText(ROLE_LABELS[players[0].role ?? ""] ?? "?");
    await page.screenshot({ path: "test-results/play-again-game-over.png" });

    const pages: Page[] = [page];
    for (const player of players.slice(1)) {
      const playerContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
      extraContexts.push(playerContext);
      await playerContext.addInitScript((session) => {
        localStorage.setItem("vampir-koylu-session", JSON.stringify(session));
      }, { code, token: player.token });
      const playerPage = await playerContext.newPage();
      pages.push(playerPage);
      await playerPage.goto("/");
      await expect(playerPage.getByRole("heading", { name: "Vampirler kazandı" })).toBeVisible();
    }

    const finishedViews = await Promise.all(players.map((player) =>
      post<RoomViewFixture>(request, code, player.token, "read")));
    const savedSettings = finishedViews[0].settings;
    const savedRoster = finishedViews[0].players.map((player) => ({
      id: player.id,
      name: player.name,
      avatarLocked: player.avatarLocked,
      cosmetics: player.cosmetics,
    }));
    expect(finishedViews.map((view) => view.phase)).toEqual(["GAME_OVER", "GAME_OVER", "GAME_OVER", "GAME_OVER"]);
    for (const nonHostPage of pages.slice(1)) {
      await expect(nonHostPage.getByRole("button", { name: /Yeni oyun/ })).toHaveCount(0);
      await expect(nonHostPage.getByText("Kurucu yeni oyunu başlatabilir.")).toBeVisible();
    }
    const denied = await request.post("/api/game", {
      data: { action: "play-again", code, token: players[1].token },
    });
    expect(denied.status()).toBe(400);
    expect((await denied.json() as { error: string }).error).toContain("yalnızca oda kurucusu");

    let failFirstPlayAgain = true;
    await page.route("**/api/game", async (route) => {
      const body = route.request().postDataJSON() as { action?: string };
      if (body.action !== "play-again" || !failFirstPlayAgain) {
        await route.continue();
        return;
      }
      failFirstPlayAgain = false;
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "Test sırasında geçici hata." }),
      });
    });
    await page.getByRole("button", { name: /Yeni oyun/ }).click();
    await expect(page.locator(".toast[role='alert']")).toHaveText("Test sırasında geçici hata.");
    await expect(page.getByRole("button", { name: "Tekrar dene" })).toBeVisible();
    await page.unroute("**/api/game");

    const duplicateRequests = [0, 1].map(() => request.post("/api/game", {
      data: { action: "play-again", code, token: players[0].token },
    }));
    const uiPlayAgain = page.getByRole("button", { name: "Tekrar dene" }).click();
    const [, duplicateResponses] = await Promise.all([uiPlayAgain, Promise.all(duplicateRequests)]);
    expect(duplicateResponses.every((response) => response.ok())).toBeTruthy();

    for (const playerPage of pages) {
      await expect(playerPage.getByRole("heading", { name: "Herkes masada mı?" })).toBeVisible({ timeout: 12_000 });
    }
    const lobbyViews = await Promise.all(players.map((player) =>
      post<RoomViewFixture>(request, code, player.token, "read")));
    for (const view of lobbyViews) {
      expect(view.phase).toBe("LOBBY");
      expect(view.code).toBe(code);
      expect(view.villageName).toBe("Üçüncü Gece");
      expect(view.hostId).toBe(players[0].id);
      expect(view.settings).toEqual(savedSettings);
      expect(view.players.map((player) => ({
        id: player.id,
        name: player.name,
        avatarLocked: player.avatarLocked,
        cosmetics: player.cosmetics,
      }))).toEqual(savedRoster);
      expect(view.players.every((player) => player.role === null && player.alive && player.score === null)).toBeTruthy();
      expect(view.players.every((player) =>
        player.garlic === 0 && player.voteBonus === 0 && !player.witchHealUsed && !player.witchPoisonUsed)).toBeTruthy();
      expect(view.farm.planted).toBe(0);
      expect(view.farm.protected).toBe(0);
      expect(view.farm.harvested).toBe(0);
      expect(view.me.role).toBeNull();
      expect(view.night).toBe(0);
      expect(view.farm).toMatchObject({ mode: "plant", planted: 0, protected: 0, harvested: 0, cropCount: 0 });
      expect(view.deadline).toBeNull();
      expect(view.lastProtectedId).toBeNull();
      expect(view.vampireTargetCounts).toEqual({});
      expect(view.myActionTarget).toBeNull();
      expect(view.myVoteTarget).toBeNull();
      expect(view.voteCount).toBe(0);
      expect(view.roleRevealReadyCount).toBe(0);
      expect(view.meReady).toBeFalsy();
      expect(view.isMyHunterChoice).toBeFalsy();
      expect(view.witchHealTarget).toBeNull();
      expect(view.witchPoisonTarget).toBeNull();
      expect(view).not.toHaveProperty("seerResult");
      expect(view).not.toHaveProperty("seerLookQuota");
      expect(view).not.toHaveProperty("seerLooksRemaining");
      expect(view.nightResult).toBeNull();
      expect(view.voteResult).toBeNull();
      expect(view.hasVoted).toBeFalsy();
      expect(view.winner).toBeNull();
    }
    await page.screenshot({ path: "test-results/play-again-lobby.png" });
    await pages[1].reload();
    await expect(pages[1].getByRole("heading", { name: "Herkes masada mı?" })).toBeVisible();

    await page.getByRole("button", { name: /Gizli rolleri dağıt/ }).click();
    for (const playerPage of pages) {
      await expect(playerPage.getByRole("heading", { name: "Rolünü sessizce öğren" })).toBeVisible();
    }
    const secondRoles = await Promise.all(players.map((player) =>
      post<RoomViewFixture>(request, code, player.token, "read")));
    expect(secondRoles.every((view) => view.phase === "ROLE_REVEAL" && view.me.role !== null)).toBeTruthy();
    expect(secondRoles.filter((view) => view.me.role === "VAMPIRE")).toHaveLength(1);
    expect(secondRoles.filter((view) => view.me.role === "DOCTOR")).toHaveLength(1);

    await page.getByRole("button", { name: "Herkes için geceyi başlat" }).click();
    for (const playerPage of pages) {
      await expect(playerPage.getByRole("heading", { name: /Hasat ekimi/ })).toBeVisible();
    }
    const secondNight = await Promise.all(players.map((player) =>
      post<RoomViewFixture>(request, code, player.token, "read")));
    expect(secondNight.every((view) => view.phase === "NIGHT" && view.night === 1 && view.farm.mode === "plant")).toBeTruthy();
    expect(secondNight.every((view) => view.me.score === null && view.me.garlic === 0)).toBeTruthy();
    await pages[1].reload();
    await expect(pages[1].getByRole("heading", { name: /Hasat ekimi/ })).toBeVisible();
    await page.getByRole("button", { name: "Geceyi bitir" }).click();
    const firstNightResult = await post<RoomViewFixture>(request, code, players[0].token, "read");
    expect(firstNightResult.phase).toBe("DAY_RESULT");
    expect(firstNightResult.nightResult?.awardedPlayerIds).toEqual([]);
  } finally {
    await Promise.all([...extraContexts.map((playerContext) => playerContext.close()), context.close()]);
  }
});
