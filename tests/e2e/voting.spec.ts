import { expect, test, type Browser, type BrowserContext, type Page, type APIRequestContext } from "@playwright/test";

type PlayerSession = {
  name: string;
  token: string;
  code: string;
  id: string;
  role: string | null;
};

type RoomResponse = {
  code: string;
  me: { id: string; role: string | null };
  players: Array<{ alive: boolean }>;
  phase: string;
};

type CreatedRoomResponse = {
  token: string;
  room: RoomResponse;
};

const AVATARS = ["villager-01", "villager-02", "villager-03", "villager-04"];

async function postGame<T>(request: APIRequestContext, body: Record<string, unknown>): Promise<T> {
  const response = await request.post("/api/game", { data: body });
  const payload = await response.json() as T;
  expect(response.ok(), `${String(body.action)} failed: ${JSON.stringify(payload)}`).toBeTruthy();
  return payload;
}

async function createVotingRoom(request: APIRequestContext, names: string[]) {
  const created = await postGame<CreatedRoomResponse>(request, {
    action: "create",
    name: names[0],
    villageName: "UI Oy Testi",
    vampireCount: 1,
    doctorCount: 1,
    reward: "garlic",
    isPro: true,
    extrasUnlockedByAd: false,
    extraRoles: ["WITCH"],
    avatar: AVATARS[0],
  });
  const members: PlayerSession[] = [{
    name: names[0],
    token: created.token,
    code: created.room.code,
    id: created.room.me.id,
    role: null,
  }];

  for (const [index, name] of names.slice(1).entries()) {
    const joined = await postGame<CreatedRoomResponse>(request, {
      action: "join",
      code: created.room.code,
      name,
      avatar: AVATARS[index + 1],
    });
    members.push({
      name,
      token: joined.token,
      code: created.room.code,
      id: joined.room.me.id,
      role: null,
    });
  }

  for (const member of members) {
    await postGame<RoomResponse>(request, { action: "lock-avatar", code: member.code, token: member.token });
  }
  await postGame<RoomResponse>(request, { action: "start", code: created.room.code, token: created.token });
  for (const member of members) {
    await postGame<RoomResponse>(request, { action: "role-ready", code: member.code, token: member.token });
  }

  const views = await Promise.all(members.map((member) =>
    postGame<RoomResponse>(request, { action: "read", code: member.code, token: member.token })));
  for (const [index, view] of views.entries()) members[index].role = view.me.role;

  const witch = members.find((member) => member.role === "WITCH");
  const villager = members.find((member) => member.role === "VILLAGER");
  if (!witch || !villager) throw new Error(`Expected Witch and Villager roles; received ${members.map((p) => p.role).join(", ")}`);

  return { code: created.room.code, host: members[0], members, witch, villager };
}

async function openPlayerPages(
  browser: Browser,
  members: PlayerSession[],
  viewport = { width: 390, height: 844 },
) {
  const contexts: BrowserContext[] = [];
  const pages: Page[] = [];
  for (const member of members) {
    const context = await browser.newContext({ viewport });
    contexts.push(context);
    await context.addInitScript((session) => {
      localStorage.setItem("vampir-koylu-session", JSON.stringify(session));
    }, { code: member.code, token: member.token });
    const page = await context.newPage();
    pages.push(page);
    await page.goto("/");
  }
  return { contexts, pages };
}

async function startVoting(request: APIRequestContext, game: Awaited<ReturnType<typeof createVotingRoom>>) {
  await postGame<RoomResponse>(request, { action: "end-night", code: game.code, token: game.host.token });
  await postGame<RoomResponse>(request, { action: "start-vote", code: game.code, token: game.host.token });
}

async function waitForVoteCards(pages: Page[]) {
  await Promise.all(pages.map((page) =>
    page.locator(".players-panel .player-card.vote-target").first().waitFor({ state: "visible" })));
}

test("witch votes through cards, changes her vote, and concurrent ballots eliminate the leader", async ({ browser, request }) => {
  const game = await createVotingRoom(request, ["Umut UI", "Arda UI", "Ayse UI", "Fatma UI"]);
  const { contexts, pages } = await openPlayerPages(browser, game.members);
  const witchPage = pages[game.members.indexOf(game.witch)];
  try {
    await expect(witchPage.getByRole("heading", { name: /Hasat ek|Kunduzları kov|Hasadı biç/ })).toBeVisible();
    await witchPage.route("**/api/game", async (route) => {
      const requestBody = route.request().postDataJSON() as { action?: string } | null;
      if (requestBody?.action === "witch-heal") {
        await route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({ error: "Gece aksiyonu şu anda kullanılamıyor." }),
        });
        return;
      }
      await route.continue();
    });

    await witchPage.locator(".players-panel .player-card").filter({ hasText: game.villager.name }).click();
    await expect(witchPage.locator(".toast[role=alert]")).toHaveText("Gece aksiyonu şu anda kullanılamıyor.");

    await startVoting(request, game);
    await expect(witchPage.getByRole("heading", { name: "Kimi köyden sürüyorsun?" })).toBeVisible();
    await expect(witchPage.locator(".toast")).toHaveCount(0);
    await waitForVoteCards(pages);

    const secondTarget = game.members.find((member) => member.id !== game.villager.id && member.id !== game.witch.id);
    if (!secondTarget) throw new Error("Could not find a second living vote target");
    const firstCard = witchPage.locator(".players-panel .player-card").filter({ hasText: game.villager.name });
    const secondCard = witchPage.locator(".players-panel .player-card").filter({ hasText: secondTarget.name });

    await firstCard.click();
    await expect(witchPage.locator(".vote-progress")).toHaveText("1/4 oy verildi");
    await expect(firstCard).toHaveClass(/vote-selected/);
    await expect(witchPage.getByText(`Oyunu verdin: ${game.villager.name}. Başka eve dokunarak değiştirebilirsin.`)).toBeVisible();
    await secondCard.click();
    await expect(witchPage.locator(".vote-progress")).toHaveText("1/4 oy verildi");
    await expect(secondCard).toHaveClass(/vote-selected/);
    await witchPage.screenshot({ path: "test-results/voting-selected-card.png" });

    const otherPages = pages.filter((page) => page !== witchPage);
    await Promise.all(otherPages.map((page) =>
      page.locator(".players-panel .player-card").filter({ hasText: game.villager.name }).click()));

    for (const page of pages) {
      await expect(page.getByRole("heading", { name: `${game.villager.name} köyden sürgün edildi.` })).toBeVisible();
      await expect(page.locator(".toast")).toHaveCount(0);
      await expect(page.locator(".vote-list .vote-pill").filter({ hasText: `${game.villager.name}: 3` })).toBeVisible();
      await expect(page.locator(".vote-list .vote-pill").filter({ hasText: `${secondTarget.name}: 1` })).toBeVisible();
    }
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("four separate players can vote concurrently, including a self-vote, and a tie eliminates nobody", async ({ browser, request }) => {
  const game = await createVotingRoom(request, ["Umut Tie", "Arda Tie", "Ayse Tie", "Fatma Tie"]);
  await startVoting(request, game);
  const { contexts, pages } = await openPlayerPages(browser, game.members);
  const targetA = game.members[0];
  const targetB = game.members[1];
  try {
    await waitForVoteCards(pages);
    const ballots = pages.map((page, index) => {
      const target = index < 2 ? targetA : targetB;
      return page.locator(".players-panel .player-card").filter({ hasText: target.name }).click();
    });
    await Promise.all(ballots);

    for (const page of pages) {
      await expect(page.getByRole("heading", { name: "En yüksek oy eşit; kimse elenmedi." })).toBeVisible();
      await expect(page.locator(".vote-list .vote-pill").filter({ hasText: `${targetA.name}: 2` })).toBeVisible();
      await expect(page.locator(".vote-list .vote-pill").filter({ hasText: `${targetB.name}: 2` })).toBeVisible();
      await expect(page.locator(".toast")).toHaveCount(0);
    }
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
