/** Choosing how to train, and shaping a free-form routine in the app. */
import { test, expect } from "./fixtures";
import { createAccount, doWorkout, signInWithPasskey } from "./steps";

test("Silvana builds her own routine, and it follows her to her other phone", async ({ phone }) => {
  const p = await phone();
  await createAccount(p.page, "Silvana", "Custom routine");
  await p.page.getByRole("navigation").getByRole("link", { name: "Program" }).click();

  // Name the first day and fill it.
  await p.page.getByRole("button", { name: "Edit day Day 1" }).click();
  await p.page.getByRole("textbox", { name: "Day name" }).fill("Glutes");
  await p.page.getByRole("button", { name: "Done" }).click();
  for (const name of ["Hip thrust", "Bulgarian split squat"]) {
    await p.page.getByRole("button", { name: "Add exercise" }).first().click();
    await p.page.getByPlaceholder("Exercise name").fill(name);
    await p.page.getByRole("dialog").getByRole("button", { name: "Add exercise" }).click();
  }
  // Bulgarians first.
  await p.page.getByRole("button", { name: "Edit Bulgarian split squat" }).click();
  await p.page.getByRole("button", { name: "Move up" }).click();
  await p.page.getByRole("button", { name: "Done" }).click();

  // A second day.
  await p.page.getByRole("button", { name: "Add day" }).click();
  await p.page.getByRole("textbox", { name: "Day name" }).fill("Upper");
  await p.page.getByRole("dialog").getByRole("button", { name: "Add day" }).click();
  await expect(p.page.getByRole("heading", { name: "Upper" })).toBeVisible();

  // Home leads with her first day, in her order.
  await p.page.getByRole("navigation").getByRole("link", { name: "Home" }).click();
  await expect(p.page.getByRole("link", { name: "Start Glutes" })).toBeVisible();
  const nextCard = p.page.locator("section").filter({ has: p.page.getByRole("heading", { name: "Glutes" }) });
  await expect(nextCard.getByRole("listitem").first()).toContainText("Bulgarian split squat");

  // The program travels by the cloud backup, which follows edits within seconds.
  await p.page.waitForResponse(
    (r) => r.url().endsWith("/api/backup") && r.request().method() === "POST" && r.ok(),
    { timeout: 15_000 },
  );
  const other = await phone();
  await p.sharePasskeysWith(other);
  await signInWithPasskey(other.page);
  await other.page.getByRole("navigation").getByRole("link", { name: "Program" }).click();
  await expect(other.page.getByRole("heading", { name: "Glutes" })).toBeVisible();
  await expect(other.page.getByRole("heading", { name: "Upper" })).toBeVisible();
});

test("a guided program can be switched later without losing history", async ({ phone }) => {
  const p = await phone();
  await createAccount(p.page, "Isaac", "Madcow 5×5");
  await expect(p.page.getByRole("heading", { name: /Monday/ })).toBeVisible();
  await p.page.getByRole("navigation").getByRole("link", { name: "Settings" }).click();
  await p.page.getByRole("button", { name: /^StrongLifts 5×5 The original/ }).click();
  await p.page.getByRole("alertdialog").getByRole("button", { name: "Switch program" }).click();
  await p.page.getByRole("navigation").getByRole("link", { name: "Home" }).click();
  await expect(p.page.getByRole("heading", { name: "Workout A" })).toBeVisible();
});

test("trying a custom routine and coming back keeps the program's weights", async ({ phone }) => {
  const p = await phone();
  await createAccount(p.page, "Isaac", "StrongLifts 5×5");
  const tab = (name: string) => p.page.getByRole("navigation").getByRole("link", { name }).click();
  const switchTo = async (name: RegExp) => {
    await tab("Settings");
    await p.page.getByRole("button", { name }).click();
    await p.page.getByRole("alertdialog").getByRole("button", { name: "Switch program" }).click();
    await expect(p.page.getByText(/^Switched to/)).toBeVisible();
  };
  const weight = p.page.getByRole("spinbutton", { name: /Bench press starting weight/ });
  await tab("Program");
  await p.page.getByRole("button", { name: "Edit Bench press" }).first().click();
  await weight.fill("47.5");
  await weight.blur();
  await p.page.getByRole("button", { name: "Done" }).click();

  await switchTo(/^Custom routine/);
  await switchTo(/^StrongLifts 5×5 The original/);
  await tab("Program");
  await p.page.getByRole("button", { name: "Edit Bench press" }).first().click();
  await expect(weight).toHaveValue("47.5");
});

test("a switch can be undone, and a program put back to the last workout", async ({ phone }) => {
  const p = await phone();
  await createAccount(p.page, "Isaac", "StrongLifts 5×5");
  const tab = (name: string) => p.page.getByRole("navigation").getByRole("link", { name }).click();
  await doWorkout(p.page, 15); // all of Workout A: bench 20 → 22.5

  await tab("Settings");
  const goBack = p.page.getByRole("button", { name: /^Go back to my last workout/ });
  await p.page.getByRole("button", { name: /^Custom routine/ }).click();
  await p.page.getByRole("alertdialog").getByRole("button", { name: "Switch program" }).click();
  await p.page.getByRole("button", { name: "Undo" }).click();
  await expect(p.page.getByText("Switched to StrongLifts 5×5.")).toBeVisible();
  await expect(goBack).toBeHidden();

  // Lose the weight; the workout still knows it.
  const weight = p.page.getByRole("spinbutton", { name: /Bench press starting weight/ });
  await tab("Program");
  await p.page.getByRole("button", { name: "Edit Bench press" }).first().click();
  await expect(weight).toHaveValue("22.5");
  await weight.fill("10");
  await weight.blur();
  await p.page.getByRole("button", { name: "Done" }).click();
  await tab("Settings");
  await expect(goBack).toContainText("Bench press 22.5kg");
  await goBack.click();
  await expect(p.page.getByRole("alertdialog")).toContainText("Bench press 10kg → 22.5kg");
  await p.page.getByRole("alertdialog").getByRole("button", { name: "Go back" }).click();
  await expect(goBack).toBeHidden();
  await tab("Program");
  await p.page.getByRole("button", { name: "Edit Bench press" }).first().click();
  await expect(weight).toHaveValue("22.5");
});
