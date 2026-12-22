import { expect, test } from "@playwright/test";

// Tek cihazla test: kurucu odayı botlarla doldurur, botlar hazır olur ve oy verir.
test("host can fill the room with test bots and play a round on one device", async ({ page, request }) => {
  test.setTimeout(90_000);
  const createdResponse = await request.post("/api/game", {
    data: { action: "create", name: "BotHost", vampireCount: 1, doctorCount: 1, reward: "garlic", avatar: "villager-01" },
  });
  const created = await createdResponse.json() as { token: string; room: { code: string } };
  expect(createdResponse.ok()).toBeTruthy();
  await page.addInitScript((session) => {
    localStorage.setItem("vampir-koylu-session", JSON.stringify(session));
  }, { code: created.room.code, token: created.token });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/");

  await page.getByRole("button", { name: "Seçimimi kilitle" }).click();
  await page.getByRole("button", { name: /Botlarla 4 kişiye tamamla/ }).click();
  await expect(page.locator(".players-panel-title")).toContainText("4/4");
  await expect(page.locator(".test-bots-panel")).toContainText("3 bot masada");

  await page.getByRole("button", { name: /Gizli rolleri dağıt/ }).click();
  await expect(page.locator(".status-value")).toHaveText("Gizli rol kartı");
  // Botlar kendiliğinden hazır olur; kurucu kartını görmeden de geceyi başlatabilir.
  await expect(page.locator(".phase-card")).toContainText("3/4 hazır", { timeout: 10_000 });
  await page.getByRole("button", { name: "Herkes için geceyi başlat" }).click();
  await expect(page.locator(".status-value")).toHaveText("Gece nöbeti");
  await page.waitForTimeout(3_000);
  await page.getByRole("button", { name: "Geceyi bitir" }).click({ force: true });
  await expect(page.locator(".status-value")).not.toHaveText("Gece nöbeti", { timeout: 10_000 });

  const status = await page.locator(".status-value").textContent();
  if (status === "Gün doğdu") {
    await page.getByRole("button", { name: "Gündüz oylamasına geç" }).click();
    await expect(page.locator(".status-value")).toHaveText("Meydan oylaması");
    // Botlar oylarını verir; kurucu da oy verince oylama kendiliğinden sonuçlanır.
    await expect(page.locator(".vote-progress")).toContainText(/\d\/\d oy verildi/);
    // Kurucu gece öldüyse oy veremez; yaşıyorsa bir karta dokunur. Oylamayı en sonda kurucu bitirir.
    const targets = page.locator(".players-panel .player-card.vote-target");
    if (await targets.count() > 0) await targets.first().click();
    await page.waitForTimeout(3_000);
    const finish = page.getByRole("button", { name: "Oylamayı bitir" });
    if (await finish.isVisible()) await finish.click();
    await expect(page.getByRole("heading", { name: /köyden sürgün edildi|kimse elenmedi|kazandı/ })).toBeVisible({ timeout: 15_000 });
  }
});
