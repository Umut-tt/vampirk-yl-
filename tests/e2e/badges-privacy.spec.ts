import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";

type PlayerSession = { name: string; token: string; id: string; role: string | null };
type RoomViewFixture = {
  phase: string;
  me: { id: string; role: string | null; garlic: number };
  players: Array<{ id: string; role: string | null; alive: boolean; garlic: number }>;
  vampireTargetCounts: Record<string, number>;
  myActionTarget: string | null;
  myVoteTarget: string | null;
  witchHealTarget: string | null;
  witchPoisonTarget: string | null;
  seerResult?: boolean | null;
  seerLookQuota?: number;
  seerLooksRemaining?: number;
  lastProtectedId: string | null;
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

async function playerPages(browser: Browser, players: PlayerSession[], code: string) {
  const contexts: BrowserContext[] = [];
  const pages: Page[] = [];
  for (const player of players) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    contexts.push(context);
    await context.addInitScript((session) => {
      localStorage.setItem("vampir-koylu-session", JSON.stringify(session));
      const fixedNow = Date.now();
      Date.now = () => fixedNow;
    }, { code, token: player.token });
    pages.push(await context.newPage());
  }
  await Promise.all(pages.map((page) => page.goto("/")));
  return { contexts, pages };
}

test("private role badges stay owner-only; payload hides actions and garlic", async ({ browser, request }) => {
  test.setTimeout(90_000);
  const names = ["BadgeHost", "BadgeOne", "BadgeTwo", "BadgeThree", "BadgeFour", "BadgeFive"];
  const avatars = ["villager-01", "villager-02", "villager-03", "villager-04", "villager-05", "villager-06"];
  const createdResponse = await request.post("/api/game", {
    data: {
      action: "create",
      name: names[0],
      villageName: "Rozet Gizlilik Testi",
      vampireCount: 1,
      doctorCount: 1,
      reward: "garlic",
      isPro: true,
      extraRoles: ["SEER", "WITCH", "MAYOR"],
      avatar: avatars[0],
    },
  });
  const created = await createdResponse.json() as { token: string; room: { code: string; me: { id: string } } };
  expect(createdResponse.ok()).toBeTruthy();
  const code = created.room.code;
  const players: PlayerSession[] = [{ name: names[0], token: created.token, id: created.room.me.id, role: null }];
  for (const [index, name] of names.slice(1).entries()) {
    const response = await request.post("/api/game", {
      data: { action: "join", code, name, avatar: avatars[index + 1] },
    });
    const joined = await response.json() as { token: string; room: { me: { id: string } } };
    expect(response.ok()).toBeTruthy();
    players.push({ name, token: joined.token, id: joined.room.me.id, role: null });
  }
  for (const player of players) await post(request, code, player.token, "lock-avatar");

  const { contexts, pages } = await playerPages(browser, players, code);
  try {
    await post(request, code, players[0].token, "start");
    for (const player of players) await post(request, code, player.token, "role-ready");
    const roleViews = await Promise.all(players.map((player) =>
      post<RoomViewFixture>(request, code, player.token, "read")));
    for (const [index, view] of roleViews.entries()) players[index].role = view.me.role;
    const byRole = (role: string) => players.find((player) => player.role === role);
    const vampire = byRole("VAMPIRE");
    const doctor = byRole("DOCTOR");
    const seer = byRole("SEER");
    const witch = byRole("WITCH");
    const mayor = byRole("MAYOR");
    const villager = byRole("VILLAGER");
    if (!vampire || !doctor || !seer || !witch || !mayor || !villager) {
      throw new Error(`Unexpected roles: ${players.map((player) => player.role).join(", ")}`);
    }

    await Promise.all(pages.map((page) =>
      expect(page.getByRole("heading", { name: /Hasat ek/ })).toBeVisible()));
    const targetCard = (page: Page) =>
      page.locator(".players-panel .player-card").filter({ hasText: villager.name });
    const actions = [
      { player: vampire, art: "avatarOldur" },
      { player: doctor, art: "avatarKoru" },
      { player: seer, art: "avatarGozcu" },
      { player: witch, art: "avatarCadi" },
    ];
    for (const action of actions) {
      const page = pages[players.indexOf(action.player)];
      const card = targetCard(page);
      await card.click();
      await expect(card.locator(`.avatar-action-overlay img[src*="${action.art}"]`)).toBeVisible();
      await Promise.all(pages.filter((otherPage) => otherPage !== page).map((otherPage) =>
        expect(otherPage.locator(`.players-panel .avatar-action-overlay img[src*="${action.art}"]`)).toHaveCount(0)));
    }

    const actionViews = await Promise.all(players.map((player) =>
      post<RoomViewFixture>(request, code, player.token, "read")));
    for (const view of actionViews) {
      const expectedTarget = ["VAMPIRE", "DOCTOR", "SEER", "WITCH"].includes(view.me.role ?? "") ? villager.id : null;
      expect(view.me.role).toBe(players.find((player) => player.id === view.me.id)?.role);
      expect(view.myActionTarget).toBe(expectedTarget);
      expect(view.witchHealTarget).toBe(view.me.role === "WITCH" ? villager.id : null);
      expect(view.witchPoisonTarget).toBeNull();
      expect(view.lastProtectedId).toBeNull();
      if (view.me.role === "SEER") {
        expect(view.seerResult).toBe(false);
        expect(view.seerLookQuota).toBe(2);
        expect(view.seerLooksRemaining).toBe(1);
      } else {
        expect(view).not.toHaveProperty("seerResult");
        expect(view).not.toHaveProperty("seerLookQuota");
        expect(view).not.toHaveProperty("seerLooksRemaining");
      }
      expect(view.vampireTargetCounts).toEqual(view.me.role === "VAMPIRE" ? { [villager.id]: 1 } : {});
      for (const player of view.players) {
        if (player.id !== view.me.id) expect(player.role).toBeNull();
        expect(player.garlic).toBe(0);
      }
    }

    const hostPage = pages[0];
    await post(request, code, players[0].token, "score", 3);
    await post(request, code, players[0].token, "end-night");
    await post(request, code, players[0].token, "start-vote");
    await Promise.all(pages.map((page) =>
      expect(page.getByRole("heading", { name: "Kimi köyden kovuyorsun?" })).toBeVisible()));
    const mayorTarget = players.find((player) =>
      player.id !== players[0].id && player.id !== mayor.id && player.id !== vampire.id);
    if (!mayorTarget) throw new Error("Could not find a safe Muhtar vote target");
    const mayorPage = pages[players.indexOf(mayor)];
    const mayorTargetCard = mayorPage.locator(".players-panel .player-card").filter({ hasText: mayorTarget.name });
    await mayorTargetCard.click();
    await expect(mayorTargetCard.locator(".avatar-mayor-overlay img[src*=\"avatarVali\"]")).toBeVisible();
    await Promise.all(pages.filter((page) => page !== mayorPage).map(async (page) => {
      const card = page.locator(".players-panel .player-card").filter({ hasText: mayorTarget.name });
      await expect(card.locator(".avatar-mayor-overlay")).toHaveCount(0);
    }));

    await post(request, code, players[0].token, "finish-vote");
    await post(request, code, players[0].token, "next-night");
    await post(request, code, players[0].token, "score", 3);
    await post(request, code, players[0].token, "end-night");
    const garlicViews = await Promise.all(players.map((player) =>
      post<RoomViewFixture>(request, code, player.token, "read")));
    for (const view of garlicViews) {
      if (view.me.id === players[0].id) expect(view.me.garlic).toBe(1);
      else {
        expect(view.me.garlic).toBe(0);
        expect(view.players.find((player) => player.id === players[0].id)?.garlic).toBe(0);
      }
    }
    await Promise.all(pages.map((page) => expect(page.locator(".status-value")).toHaveText("GÜN DOĞDU")));
    const ownerCard = hostPage.locator(".players-panel .player-card").filter({ hasText: players[0].name });
    await expect(ownerCard.locator(".avatar-garlic-overlay img[src*=\"avatarSarimsakKorumasi\"]")).toBeVisible();
    for (const page of pages.slice(1)) {
      const card = page.locator(".players-panel .player-card").filter({ hasText: players[0].name });
      await expect(card.locator(".avatar-garlic-overlay")).toHaveCount(0);
    }
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
