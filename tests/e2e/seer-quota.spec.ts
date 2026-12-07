import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { seerLookQuota } from "../../src/lib/game-constants";

type PlayerSession = { name: string; token: string; id: string };
type RoomViewFixture = {
  phase: string;
  me: { id: string; role: string | null; alive: boolean };
  players: Array<{ id: string; role: string | null; alive: boolean }>;
  seerResult?: boolean | null;
  seerLookQuota?: number;
  seerLooksRemaining?: number;
  myActionTarget: string | null;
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

async function createSeerRoom(request: APIRequestContext, playerCount: number) {
  const names = Array.from({ length: playerCount }, (_, index) => `Look${playerCount}P${index + 1}`);
  const avatars = Array.from({ length: playerCount }, (_, index) => `villager-${String(index + 1).padStart(2, "0")}`);
  const createdResponse = await request.post("/api/game", {
    data: {
      action: "create",
      name: names[0],
      villageName: `Gözcü ${playerCount}`,
      vampireCount: 1,
      doctorCount: 1,
      reward: "garlic",
      isPro: true,
      extraRoles: ["SEER"],
      avatar: avatars[0],
    },
  });
  const created = await createdResponse.json() as { token: string; room: { code: string; me: { id: string } } };
  expect(createdResponse.ok()).toBeTruthy();
  const players: PlayerSession[] = [{ name: names[0], token: created.token, id: created.room.me.id }];
  for (const [index, name] of names.slice(1).entries()) {
    const response = await request.post("/api/game", {
      data: { action: "join", code: created.room.code, name, avatar: avatars[index + 1] },
    });
    const joined = await response.json() as { token: string; room: { me: { id: string } } };
    expect(response.ok()).toBeTruthy();
    players.push({ name, token: joined.token, id: joined.room.me.id });
  }
  const code = created.room.code;
  for (const player of players) await post(request, code, player.token, "lock-avatar");
  await post(request, code, players[0].token, "start");
  for (const player of players) await post(request, code, player.token, "role-ready");
  const views = await Promise.all(players.map((player) =>
    post<RoomViewFixture>(request, code, player.token, "read")));
  const seerIndex = views.findIndex((view) => view.me.role === "SEER");
  expect(seerIndex).toBeGreaterThanOrEqual(0);
  return { code, players, views, seerIndex };
}

async function openPlayerPage(browser: Browser, code: string, player: PlayerSession) {
  const context = await browser.newContext({ viewport: { width: 844, height: 390 } });
  await context.addInitScript((session) => {
    localStorage.setItem("vampir-koylu-session", JSON.stringify(session));
  }, { code, token: player.token });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator(".status-value")).toHaveText("Gece nöbeti");
  await expect(page.locator(".seer-rail-status")).toBeVisible();
  return { context, page };
}

async function chooseTarget(page: Page, name: string) {
  const card = page.locator(".players-panel .player-card").filter({ hasText: name });
  await card.click();
  await expect(card).toHaveClass(/selected/);
  await expect(card.locator(".avatar-action-overlay img[src*=\"avatarGozcu\"]")).toBeVisible();
}

test("seer quota follows the total-player formula", () => {
  const expected = new Map([
    [4, 1], [5, 1], [6, 2], [7, 2], [8, 2], [9, 3], [10, 3], [11, 3], [12, 4],
  ]);
  for (const [playerCount, quota] of expected) expect(seerLookQuota(playerCount)).toBe(quota);
});

test("a four-player seer looks once, is locked for the night, and is blocked on the next night", async ({ browser, request }) => {
  const { code, players, views, seerIndex } = await createSeerRoom(request, 4);
  const seer = players[seerIndex];
  const targets = players.filter((player) => player.id !== seer.id);
  const nonSeer = players.find((player) => player.id !== seer.id);
  if (!nonSeer) throw new Error("Missing non-seer player");
  expect(views[seerIndex].seerLookQuota).toBe(1);
  expect(views[seerIndex].seerLooksRemaining).toBe(1);
  for (const view of views.filter((item) => item.me.role !== "SEER")) {
    expect(view).not.toHaveProperty("seerLookQuota");
    expect(view).not.toHaveProperty("seerLooksRemaining");
    expect(view).not.toHaveProperty("seerResult");
  }

  const { context, page } = await openPlayerPage(browser, code, seer);
  try {
    await expect(page.locator(".seer-rail-status")).toContainText("Bakma hakkın: 1/1");
    await chooseTarget(page, targets[0].name);
    await expect(page.locator(".seer-rail-status")).toContainText("Bu gece baktın. Kalan hak: 0/1");
    await expect(page.locator(".players-panel .player-card.selectable")).toHaveCount(0);
    const secondLook = await request.post("/api/game", {
      data: { action: "night-action", code, token: seer.token, value: targets[1].id },
    });
    expect(secondLook.ok()).toBeFalsy();
    expect((await secondLook.json() as { error: string }).error).toContain("Bu gece zaten");
    const skipAfterLook = await request.post("/api/game", { data: { action: "seer-skip", code, token: seer.token } });
    expect(skipAfterLook.ok()).toBeFalsy();
    const lockedView = await post<RoomViewFixture>(request, code, seer.token, "read");
    expect(lockedView.myActionTarget).toBe(targets[0].id);
    expect(lockedView.seerLooksRemaining).toBe(0);

    const duplicateTarget = targets[0];
    const duplicateResponses = await Promise.all([1, 2].map(() => request.post("/api/game", {
      data: { action: "night-action", code, token: seer.token, value: duplicateTarget.id },
    })));
    for (const response of duplicateResponses) expect(response.ok()).toBeTruthy();
    await post(request, code, players[0].token, "end-night");
    const spentView = await post<RoomViewFixture>(request, code, seer.token, "read");
    expect(spentView.seerLooksRemaining).toBe(0);
    expect(spentView).not.toHaveProperty("seerResult");

    await post(request, code, players[0].token, "start-vote");
    await post(request, code, players[0].token, "finish-vote");
    await post(request, code, players[0].token, "next-night");
    await expect(page.locator(".seer-rail-status")).toContainText("Bakma hakkın kalmadı.");
    await expect(page.locator(".players-panel .player-card.selectable")).toHaveCount(0);
    const exhaustedTarget = page.locator(".players-panel .player-card").filter({ hasText: targets[0].name });
    await expect(exhaustedTarget).not.toHaveClass(/selectable/);

    const denied = await request.post("/api/game", {
      data: { action: "night-action", code, token: seer.token, value: targets[0].id },
    });
    expect(denied.ok()).toBeFalsy();
    expect((await denied.json() as { error: string }).error).toContain("Gözcü bakma hakkın kalmadı");
    await page.getByRole("button", { name: "Bu gece bakma" }).click();
  } finally {
    await context.close();
  }
});

test("a six-player seer gets two total looks and the next game resets the quota", async ({ browser, request }) => {
  const { code, players, views, seerIndex } = await createSeerRoom(request, 6);
  const seer = players[seerIndex];
  const targets = players.filter((player) => player.id !== seer.id);
  expect(views[seerIndex].seerLookQuota).toBe(2);
  expect(views[seerIndex].seerLooksRemaining).toBe(2);
  for (const view of views.filter((item) => item.me.role !== "SEER")) {
    expect(view).not.toHaveProperty("seerLookQuota");
    expect(view).not.toHaveProperty("seerLooksRemaining");
    expect(view).not.toHaveProperty("seerResult");
  }

  const { context, page } = await openPlayerPage(browser, code, seer);
  try {
    await expect(page.locator(".seer-rail-status")).toContainText("Bakma hakkın: 2/2");
    await chooseTarget(page, targets[0].name);
    await expect(page.locator(".seer-rail-status")).toContainText("Bu gece baktın. Kalan hak: 1/2");
    const sameNightSecondLook = await request.post("/api/game", {
      data: { action: "night-action", code, token: seer.token, value: targets[1].id },
    });
    expect(sameNightSecondLook.ok()).toBeFalsy();
    await post(request, code, players[0].token, "end-night");
    const afterFirstNight = await post<RoomViewFixture>(request, code, seer.token, "read");
    expect(afterFirstNight.seerLooksRemaining).toBe(1);
    expect(afterFirstNight).not.toHaveProperty("seerResult");

    await post(request, code, players[0].token, "start-vote");
    await post(request, code, players[0].token, "finish-vote");
    await post(request, code, players[0].token, "next-night");
    await expect(page.locator(".seer-rail-status")).toContainText("Bakma hakkın: 1/2");
    await chooseTarget(page, targets[2].name);
    await post(request, code, players[0].token, "end-night");
    const afterSecondNight = await post<RoomViewFixture>(request, code, seer.token, "read");
    expect(afterSecondNight.seerLooksRemaining).toBe(0);

    await post(request, code, players[0].token, "start-vote");
    const vampire = views.find((view) => view.me.role === "VAMPIRE")?.me;
    if (!vampire) throw new Error("Missing vampire player");
    for (const player of players.filter((item) => item.id !== vampire.id)) {
      await post(request, code, player.token, "vote", vampire.id);
    }
    await post(request, code, players[0].token, "finish-vote");
    const finished = await post<RoomViewFixture>(request, code, players[0].token, "read");
    expect(finished.phase).toBe("GAME_OVER");

    await post(request, code, players[0].token, "play-again");
    const lobbyViews = await Promise.all(players.map((player) =>
      post<RoomViewFixture>(request, code, player.token, "read")));
    for (const view of lobbyViews) {
      expect(view.phase).toBe("LOBBY");
      expect(view.me.role).toBeNull();
      expect(view).not.toHaveProperty("seerLookQuota");
      expect(view).not.toHaveProperty("seerLooksRemaining");
      expect(view).not.toHaveProperty("seerResult");
    }
    await post(request, code, players[0].token, "start");
    const nextViews = await Promise.all(players.map((player) =>
      post<RoomViewFixture>(request, code, player.token, "read")));
    const nextSeer = nextViews.find((view) => view.me.role === "SEER");
    expect(nextSeer?.seerLookQuota).toBe(2);
    expect(nextSeer?.seerLooksRemaining).toBe(2);
  } finally {
    await context.close();
  }
});
