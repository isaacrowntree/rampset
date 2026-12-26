/** The page a stranger lands on, and that lifters never have to see again. */
import { test, expect } from "./fixtures";
import { createAccount } from "./steps";

test("a visitor tries the bar, picks a program and joins", async ({ phone }) => {
  const { page } = await phone();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Five sets, then a little heavier.");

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
  await page.getByRole("button", { name: "Start with Madcow 5×5" }).click();
  await expect(page.getByRole("button", { name: /^Madcow 5×5/ })).toHaveAttribute("aria-pressed", "true");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Five sets, then a little heavier.");
});

test("a lifter's phone opens on their workout, without a glimpse of the landing page", async ({ phone }) => {
  const { page } = await phone();
  await createAccount(page, "Isaac");
  await expect(page).toHaveURL(/\/$/);
  await page.addInitScript(() => {
    const seen = () => {
      const h1 = [...document.querySelectorAll("h1")].find((h) => h.textContent?.startsWith("Five sets"));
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
  const html = await (await request.get("/")).text();
  expect(html).toContain("Five sets, then a little heavier.");
  expect(html).toContain('property="og:image"');
});
