import { expect, test, type APIRequestContext } from "@playwright/test";

type View = { code: string; phase: string; me: { id: string; role: string | null }; players: { id: string; name: string }[] };

async function post<T = View>(request: APIRequestContext, body: Record<string, unknown>): Promise<T> {
  const response = await request.post("/api/game", { data: body });
  const payload = await response.json() as T;
  expect(response.ok(), JSON.stringify(payload)).toBeTruthy();
  return payload;
}

test("house decoration, role reminder, exile scene, summary and level work on one phone", async ({ page, request }) => {
  test.setTimeout(90_000);
  await page.clock.setFixedTime(new Date("2026-12-22T17:00:00Z"));
  const names = ["Umay", "Arda", "Defne", "Kerem", "Selin", "Mert"];
  const house = { roof: 3, wall: 1, garden: 2, lamp: 1, cape: 1 };
  const created = await post<{ token: string; room: View }>(request, { action: "create", name: names[0], vampireCount: 1, doctorCount: 1, reward: "garlic", avatar: "villager-01" });
  const code = created.room.code;
  const players = [{ token: created.token, id: created.room.me.id, role: "" }];
  for (const [index, name] of names.slice(1).entries()) {
    const joined = await post<{ token: string; room: View }>(request, { action: "join", code, name, avatar: `villager-0${index + 2}`, house: index % 2 ? house : { ...house, roof: 1, wall: 2, garden: 1, cape: 3 } });
    players.push({ token: joined.token, id: joined.room.me.id, role: "" });
    await post(request, { action: "lock-avatar", code, token: joined.token });
  }
  await page.addInitScript((session) => {
    if (!localStorage.getItem("vampir-koylu-session")) localStorage.setItem("vampir-koylu-session", JSON.stringify(session));
  }, { code, token: created.token });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await expect(page.locator(".season-label")).toContainText("Kış");
  await page.getByRole("button", { name: "Seçimimi kilitle" }).click();
  await page.getByRole("tab", { name: "Evim" }).click();
  await expect(page.getByRole("radio", { name: /Gece moru/ })).toBeDisabled();
  await page.getByRole("radio", { name: "Kiremit" }).click();
  await expect(page.locator('.village-house-layer[src*="Cati_kiremit"]').first()).toBeAttached();
  await page.screenshot({ path: "test-results/lobi-ev.png", fullPage: true });
  await page.getByRole("tab", { name: "Oda ayarları" }).click();
  await page.getByLabel("Tartışma süresi").selectOption("120");
  await expect(page.locator(".vote-pill").filter({ hasText: "Tartışma 2 dk" })).toBeVisible();
  await page.screenshot({ path: "test-results/lobi-ayar.png", fullPage: true });

  await page.getByRole("button", { name: /Gizli rolleri dağıt/ }).click();
  await page.getByRole("button", { name: "Herkes için geceyi başlat" }).click();
  for (const player of players) player.role = (await post(request, { action: "read", code, token: player.token })).me.role ?? "";
  await page.getByRole("button", { name: "Rolüm" }).click();
  const card = page.locator(".role-peek .flip-card");
  await expect(page.locator(".role-peek .role-brief-name")).toHaveCount(0);
  await card.hover();
  await page.mouse.down();
  await expect(page.locator(".role-peek .role-brief-name")).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: "test-results/rolum.png" });
  await page.mouse.up();
  await expect(page.locator(".role-peek .role-brief-name")).toHaveCount(0);
  await page.getByRole("button", { name: "Kapat", exact: true }).click();

  await post(request, { action: "end-night", code, token: created.token });
  await expect(page.locator(".discussion-timer")).toContainText(/Tartışma süresi/);
  await page.screenshot({ path: "test-results/gun-kis.png", fullPage: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/gun-kis-genis.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Gündüz oylamasına geç" }).click();
  await page.getByRole("button", { name: "Çekimser kal" }).click();
  await expect(page.locator(".vote-progress")).toHaveText("1/6 oy verildi");
  await page.setViewportSize({ width: 844, height: 390 });
  const vampire = players.find((player) => player.role === "VAMPIRE")!;
  for (const player of players.slice(1)) await post(request, { action: "vote", code, token: player.token, value: vampire.id });

  const scene = page.locator(".exile-scene");
  await expect(scene).toBeVisible();
  await page.waitForTimeout(1800);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-results/surgun-dikey.png" });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.screenshot({ path: "test-results/surgun-1.png" });
  await expect(scene).toContainText("Rolü: Vampir", { timeout: 8_000 });
  await page.screenshot({ path: "test-results/surgun-2.png" });
  await expect(scene).toHaveCount(0, { timeout: 8_000 });

  await expect(page.getByRole("heading", { name: "Köylüler kazandı" })).toBeVisible();
  await expect(page.locator(".game-summary")).toContainText("çekimser");
  const won = players[0].role !== "VAMPIRE";
  await expect(page.locator(".reward-line")).toContainText(won ? "+60 puan" : "+20 puan");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-results/oyun-sonu.png", fullPage: true });

  // Yenileyince aynı oyun ikinci kez sayılmaz ve sahne tekrar oynamaz.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Köylüler kazandı" })).toBeVisible();
  await expect(scene).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("vk:progress") ?? "{}").games)).toBe(1);
  await page.getByRole("button", { name: "Odadan ayrıl" }).click();
  await expect(page.locator(".progress-panel")).toContainText("Seviye");
  await page.getByRole("button", { name: "Nasıl oynanır?" }).click();
  await expect(page.getByRole("dialog", { name: "Nasıl oynanır?" })).toBeVisible();
  await page.screenshot({ path: "test-results/nasil.png" });
});
