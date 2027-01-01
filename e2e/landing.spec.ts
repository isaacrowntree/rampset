/** The page a stranger lands on, and that lifters never have to see again. */
import { test, expect } from "./fixtures";
import { createAccount } from "./steps";

const HEADLINE = "StrongLifts, Madcow, or make your own.";

test("a visitor tries the bar, picks a program and joins", async ({ phone }) => {
  const { page } = await phone();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);

  // Finish the session: the bar goes up. Miss a rep: it stays.
  const pending = page.getByRole("button", { name: /^Set pending/ });
  await pending.first().click();
  await pending.first().click();
  await page.getByRole("button", { name: "Load 100 kg" }).click();
  await expect(page.getByRole("img", { name: /loaded to 100 kg: 25, 15 / })).toBeVisible();
  for (let i = 0; i < 5; i++) await pending.first().click();
  await page.getByRole("button", { name: /^5 of 5 reps/ }).first().click();
  await expect(page.getByRole("button", { name: "Load 100 kg" })).toBeVisible();

  // The program picked is the one chosen in the form, and Back comes back.
  await page.getByRole("button", { name: "Madcow 5×5 Add weight every week" }).click();
  await expect(page.getByRole("button", { name: /^Madcow 5×5/ })).toHaveAttribute("aria-pressed", "true");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);
});

test("a lifter's phone opens on their workout, without a glimpse of the landing page", async ({ phone }) => {
  const { page } = await phone();
  await createAccount(page, "Isaac");
  await expect(page).toHaveURL(/\/$/);
  await page.addInitScript(() => {
    const seen = () => {
      const h1 = [...document.querySelectorAll("h1")].find((h) => h.textContent?.startsWith("StrongLifts, Madcow"));
      if (h1?.checkVisibility()) (window as unknown as { glimpsed: boolean }).glimpsed = true;
      requestAnimationFrame(seen);
    };
    seen();
  });
  await page.reload();
  await expect(page.getByRole("link", { name: "Start Workout A" })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { glimpsed?: boolean }).glimpsed)).toBeUndefined();
});

test("the page is there without JavaScript, for search engines and link previews", async ({ request }) => {
  const res = await request.get("/");
  expect(res.headers()["link"]).toContain('rel="canonical"');
  expect(res.headers()["x-robots-tag"]).toBeUndefined();
  expect((await request.get("/history")).headers()["x-robots-tag"]).toBe("noindex");
  expect(await (await request.get("/robots.txt")).text()).toContain("/sitemap.xml");
  expect((await request.get("/sitemap.xml")).headers()["content-type"]).toContain("application/xml");
  expect(await (await request.get("/llms.txt")).text()).toContain("# Rampset");
  const html = await res.text();
  expect(html).toContain("application/ld+json");
  expect(html).toContain(HEADLINE);
  expect(html).toContain('property="og:image"');
});
