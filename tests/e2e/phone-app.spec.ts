import { expect, test } from "@playwright/test";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

test("the game can be installed: manifest, icons, splash screens and offline page are served", async ({ page, request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json() as { display: string; start_url: string; icons: { src: string; sizes: string; purpose?: string }[] };
  expect(manifest).toMatchObject({ display: "standalone", start_url: "/" });
  expect(manifest.icons.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  await page.goto("/");
  const linked = await page.locator('link[rel="apple-touch-icon"], link[rel="apple-touch-startup-image"]').evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
  expect(linked.length).toBeGreaterThan(5);
  for (const path of [...manifest.icons.map((icon) => icon.src), ...linked, "/sw.js", "/offline.html"]) {
    expect((await request.get(path)).status(), path).toBe(200);
  }
});

test("iPhone shows the steps to add the game to the home screen, the installed app does not", async ({ browser }) => {
  const context = await browser.newContext({ userAgent: IPHONE, viewport: { width: 390, height: 664 }, hasTouch: true });
  const page = await context.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "Telefona ekle" }).tap();
  await expect(page.getByRole("dialog", { name: "Telefona ekle" })).toContainText("Ana Ekrana Ekle");
  await page.getByRole("button", { name: "Kapat", exact: true }).tap();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await context.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await page.reload();
  await expect(page.getByRole("button", { name: "Nasıl oynanır?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Telefona ekle" })).toHaveCount(0);
  await context.close();
});

test("a player who opens or loses the game without internet keeps the seat", async ({ page, request }) => {
  const created = await (await request.post("/api/game", {
    data: { action: "create", name: "Bağlantı", vampireCount: 1, doctorCount: 1, reward: "garlic", avatar: "villager-01" },
  })).json() as { token: string; room: { code: string } };
  await page.addInitScript((session) => localStorage.setItem("vampir-koylu-session", JSON.stringify(session)), { code: created.room.code, token: created.token });
  await page.route("**/api/game", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator(".loading")).toContainText("odana döneceksin");
  await page.unroute("**/api/game");
  await expect(page.locator(".status-value")).toHaveText("Köy meydanı");

  await page.route("**/api/game", (route) => route.abort());
  await expect(page.getByText("Yeniden bağlanılıyor")).toBeVisible();
  await page.unroute("**/api/game");
  await expect(page.getByText("Yeniden bağlanılıyor")).toHaveCount(0);
});
