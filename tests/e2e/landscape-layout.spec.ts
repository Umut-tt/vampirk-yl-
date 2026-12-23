import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

type PlayerSession = { name: string; token: string; id: string };
type RoomViewFixture = { phase: string; me: { id: string; role: string | null; alive: boolean } };

const viewports = [
  { width: 844, height: 390 },
  { width: 740, height: 360 },
  { width: 915, height: 412 },
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
  { width: 390, height: 844 },
];

async function post<T>(
  request: APIRequestContext,
  code: string,
  token: string,
  action: string,
  value?: string,
): Promise<T> {
  const response = await request.post("/api/game", {
    data: { action, code, token, ...(value === undefined ? {} : { value }) },
  });
  const payload = await response.json() as T;
  expect(response.ok(), `${action} failed: ${JSON.stringify(payload)}`).toBeTruthy();
  return payload;
}

async function inspectLayout(page: Page, phase: string) {
  await expect(page.locator(".status-value")).toHaveText(phase);
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(50);
    const dimensions = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      flipCard: (() => {
        const element = document.querySelector(".flip-card");
        if (!element) return null;
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return { width: rect.width, height: rect.height, cssWidth: style.width, cssHeight: style.height };
      })(),
    }));
    expect(dimensions.width, `${phase} horizontal overflow at ${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(viewport.width);
    expect(dimensions.height, `${phase} vertical overflow at ${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(viewport.height);
    if (viewport.height <= 500 && phase === "Köy meydanı") {
      const startButton = page.getByRole("button", { name: /Gizli rolleri dağıt/ });
      const bounds = await startButton.boundingBox();
      expect(bounds, `lobby start button missing at ${viewport.width}x${viewport.height}`).not.toBeNull();
      expect(bounds!.y + bounds!.height, `lobby start button clipped at ${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(viewport.height);
    }
    if (viewport.height <= 500 && phase === "Gizli rol kartı") {
      const actions = await page.locator(".role-ready-actions").boundingBox();
      expect(actions, `role actions missing at ${viewport.width}x${viewport.height}`).not.toBeNull();
      expect(actions!.y + actions!.height, `role actions clipped at ${viewport.width}x${viewport.height}: ${JSON.stringify(dimensions.flipCard)}`).toBeLessThanOrEqual(viewport.height);
    }
    // Rol kartı ve oyun sonu ekranı köyü göstermez; diğer fazlarda köy paneli ekrana tam sığar.
    if (phase !== "Gizli rol kartı" && phase !== "Oyun sona erdi") {
      const rail = await page.locator(".players-panel").boundingBox();
      expect(rail).not.toBeNull();
      expect(rail!.x).toBeGreaterThanOrEqual(0);
      expect(rail!.x + rail!.width).toBeLessThanOrEqual(viewport.width);
      expect(rail!.y + rail!.height).toBeLessThanOrEqual(viewport.height);
    }
    const actions = page.locator(".phase-actions");
    if (await actions.count()) {
      const box = await actions.boundingBox();
      expect(box!.y + box!.height, `${phase} buttons clipped at ${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(viewport.height);
    }
    if (viewport.width === 844 || viewport.width === 1280) {
      await page.screenshot({ path: `test-results/phase-${phase.toLocaleLowerCase("tr").replaceAll(" ", "-")}-${viewport.width}x${viewport.height}.png` });
    }
  }
}

test("all room phases fit landscape viewports and retain the portrait fallback", async ({ browser, request }) => {
  test.setTimeout(120_000);
  const names = ["LayoutHost", "LayoutOne", "LayoutTwo", "LayoutThree", "LayoutFour"];
  const avatars = ["villager-01", "villager-02", "villager-03", "villager-04", "villager-05"];
  const createdResponse = await request.post("/api/game", {
    data: {
      action: "create",
      name: names[0],
      villageName: "Yatay Düzen",
      vampireCount: 1,
      doctorCount: 1,
      reward: "garlic",
      extraRoles: ["HUNTER"],
      avatar: avatars[0],
    },
  });
  const created = await createdResponse.json() as { token: string; room: { code: string; me: { id: string } } };
  expect(createdResponse.ok()).toBeTruthy();
  const code = created.room.code;
  const players: PlayerSession[] = [{ name: names[0], token: created.token, id: created.room.me.id }];
  for (const [index, name] of names.slice(1).entries()) {
    const response = await request.post("/api/game", {
      data: { action: "join", code, name, avatar: avatars[index + 1] },
    });
    const joined = await response.json() as { token: string; room: { me: { id: string } } };
    expect(response.ok()).toBeTruthy();
    players.push({ name, token: joined.token, id: joined.room.me.id });
  }
  for (const player of players) await post(request, code, player.token, "lock-avatar");

  const context = await browser.newContext({ viewport: viewports[0] });
  try {
    await context.addInitScript((session) => {
      localStorage.setItem("vampir-koylu-session", JSON.stringify(session));
    }, { code, token: players[0].token });
    const page = await context.newPage();
    await page.goto("/");
    await inspectLayout(page, "Köy meydanı");
    await page.setViewportSize(viewports[0]);
    await page.screenshot({ path: "test-results/phase-lobby-844x390.png" });

    await post(request, code, players[0].token, "start");
    const revealViews = await Promise.all(players.map((player) =>
      post<RoomViewFixture>(request, code, player.token, "read")));
    const vampire = players[revealViews.findIndex((view) => view.me.role === "VAMPIRE")];
    const doctor = players[revealViews.findIndex((view) => view.me.role === "DOCTOR")];
    const hunter = players[revealViews.findIndex((view) => view.me.role === "HUNTER")];
    if (!vampire || !doctor || !hunter) throw new Error("Could not assign required roles for phase layout test");
    await inspectLayout(page, "Gizli rol kartı");

    await post(request, code, players[0].token, "begin-night");
    await expect(page.locator(".status-value")).toHaveText("Gece nöbeti");
    await page.evaluate(() => {
      const fixedNow = Date.now();
      Date.now = () => fixedNow;
    });
    await inspectLayout(page, "Gece nöbeti");

    await post(request, code, vampire.token, "night-action", hunter.id);
    await post(request, code, doctor.token, "night-action", doctor.id);
    await post(request, code, players[0].token, "end-night");
    await expect(page.locator(".status-value")).toHaveText("Avcının son sözü");
    await inspectLayout(page, "Avcının son sözü");

    const hunterTarget = players.find((player) => player.id !== hunter.id && player.id !== vampire.id);
    if (!hunterTarget) throw new Error("Could not find a hunter target");
    await post(request, code, hunter.token, "hunter-shot", hunterTarget.id);
    await expect(page.locator(".status-value")).toHaveText("Gün doğdu");
    await inspectLayout(page, "Gün doğdu");

    const hunterContext = await browser.newContext({ viewport: viewports[0] });
    try {
      await hunterContext.addInitScript((session) => {
        localStorage.setItem("vampir-koylu-session", JSON.stringify(session));
      }, { code, token: hunter.token });
      const hunterPage = await hunterContext.newPage();
      await hunterPage.goto("/");
      await expect(hunterPage.getByRole("heading", { name: "Öldün. Kurucu oylamayı başlatacak." })).toBeVisible();
      await hunterPage.screenshot({ path: "test-results/phase-dead-spectator-844x390.png" });
    } finally {
      await hunterContext.close();
    }

    await post(request, code, players[0].token, "start-vote");
    await expect(page.locator(".status-value")).toHaveText("Meydan oylaması");
    await inspectLayout(page, "Meydan oylaması");
    for (const player of players.filter((item) => item.id !== vampire.id && item.id !== hunter.id && item.id !== hunterTarget.id)) {
      await post(request, code, player.token, "vote", vampire.id);
    }
    await post(request, code, players[0].token, "finish-vote");
    await expect(page.locator(".status-value")).toHaveText("Oyun sona erdi");
    await inspectLayout(page, "Oyun sona erdi");
  } finally {
    await context.close();
  }
});
