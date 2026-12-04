import { expect, test, type APIRequestContext } from "@playwright/test";

type TestPlayer = { name: string; token: string; id: string; role: string | null };
type RoomViewFixture = {
  phase: string;
  me: { id: string; role: string | null };
  players: Array<{ id: string; alive: boolean; role: string | null }>;
  farm: { cropCount: number };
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
  test.setTimeout(90_000);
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
  expect(nightThree.farm.cropCount).toBe(3);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    await context.addInitScript((session) => {
      localStorage.setItem("vampir-koylu-session", JSON.stringify(session));
    }, { code, token: players[0].token });
    const page = await context.newPage();
    await page.goto("/");

    const game = page.locator(".field-game-overlay.mode-harvest");
    await expect(game).toBeVisible({ timeout: 20_000 });
    await expect(game.locator(".farm-plot")).toHaveCount(3);
    for (let index = 0; index < 3; index += 1) {
      await game.locator(`[data-plot-index="${index}"]`).click();
      await expect(game.locator(".field-game-hud .score-chip").first()).toHaveText(`PUAN ${index + 1}`);
    }

    await expect(game).toBeHidden({ timeout: 20_000 });
    await page.getByRole("button", { name: "GECEYİ BİTİR" }).click();
    await expect(page.getByRole("heading", { name: `${victim.name} gece elendi.` })).toBeVisible();
    await page.getByRole("button", { name: "GÜNDÜZ OYLAMASINA GEÇ" }).click();
    await expect(page.getByRole("heading", { name: "Kimi köyden kovuyorsun?" })).toBeVisible();

    await page.locator(".players-panel .player-card").filter({ hasText: finalVoteTarget.name }).click();
    await expect(page.locator(".vote-progress")).toHaveText("1/3 oy verildi");
    await page.getByRole("button", { name: "OYLAMAYI BİTİR" }).click();
    await expect(page.getByRole("heading", { name: "Vampirler kazandı" })).toBeVisible();
    await expect(page.locator(".room-content > .phase-card").nth(1).getByText(`${players[0].name}: ${players[0].role}`)).toBeVisible();
  } finally {
    await context.close();
  }
});
