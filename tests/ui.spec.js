import { test, expect } from "@playwright/test";
import { synthetic } from "./camera.js";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const click = (page, name) => button(page, name).click({ timeout: 4000 });
const fill = (page, label, val) =>
  page.getByLabel(label, { exact: true }).fill(val, { timeout: 4000 });
const pass = "correct horse orange";
async function create(page) {
  await page.goto("./");
  await click(page, "Add person");
  await fill(page, "Password · 10 or more characters", pass);
  await fill(page, "Repeat password", pass);
  await click(page, "Create workspace");
  await fill(page, "Full name", "Ada Example");
  await fill(page, "Person ID", "AX-01");
  await fill(page, "Group", "Engineering");
  await fill(page, "Start date", "2024-01-01");
  await click(page, "Save person");
}
for (const w of [320, 375, 390, 768, 1024, 1440]) {
  test("responsive overview at " + w, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 930 });
    await page.goto("./");
    await expect(page.getByText("Face check-in")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: test.info().outputPath(w + ".png") });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await fill(page, "Search people", "Noah");
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await page.getByLabel("Filter by status").selectOption("Absent");
    await expect(page.getByText("No matching records")).toBeVisible();
    await click(page, "Clear filters");
    await click(page, "Attendance");
    await click(page, "Previous Month");
    await expect(page.locator(".cell").first()).toBeVisible();
    const download = page.waitForEvent("download");
    await click(page, "Export CSV");
    expect((await download).suggestedFilename()).toMatch(/sample.*csv/);
  });
}
test("mobile enrollment, recognition, duplicate prevention, removal and denied access", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 3, 10, 9, 15));
  await synthetic(page);
  await create(page);
  await click(page, "Enroll face");
  await page.getByRole("checkbox").check();
  await click(page, "Open camera");
  await expect(button(page, "Capture sample 1")).toBeEnabled({
    timeout: 18000,
  });
  await click(page, "Capture sample 1");
  await expect(button(page, "Capture sample 2")).toBeEnabled({
    timeout: 16000,
  });
  await click(page, "Capture sample 2");
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 16000 });
  await expect(page.getByText("Enrolled", { exact: true })).toBeVisible();
  await click(page, "Overview");
  const scan = async () => {
    await click(page, "Start camera");
    await expect(button(page, "Scan face")).toBeEnabled({ timeout: 10000 });
    await click(page, "Scan face");
  };
  await page.evaluate(() => (window.person = 1));
  await scan();
  await expect(page.getByRole("alert")).toContainText("No close match", {
    timeout: 16000,
  });
  await click(page, "Close");
  await page.evaluate(() => (window.person = 0));
  await scan();
  await expect(button(page, "Confirm check-in")).toBeVisible({
    timeout: 16000,
  });
  await click(page, "Confirm check-in");
  await expect(page.getByText("100%")).toBeVisible();
  expect(
    await page.evaluate(() => window.streams.every((s) => !s.active)),
  ).toBe(true);
  await page.clock.setFixedTime(new Date(2026, 3, 10, 17, 30));
  await page.keyboard.press("Tab");
  await expect(page.getByText("Workspace locked")).toBeVisible();
  await fill(page, "Password", pass);
  await click(page, "Unlock workspace");
  await scan();
  await expect(button(page, "Confirm check-out")).toBeVisible({
    timeout: 16000,
  });
  await click(page, "Confirm check-out");
  await click(page, "Attendance for Ada Example");
  await expect(page.getByLabel("Check-out", { exact: true })).toHaveValue(
    "17:30",
  );
  await click(page, "Close");
  await scan();
  await expect(page.getByText("Attendance complete")).toBeVisible({
    timeout: 16000,
  });
  await click(page, "Close");
  await page.evaluate(
    () =>
      (navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException("Denied", "NotAllowedError");
      }),
  );
  await click(page, "Start camera");
  await expect(page.getByRole("alert")).toContainText("denied");
  await click(page, "Close");
  await click(page, "People");
  await click(page, "Edit Ada Example");
  await click(page, "Remove face template");
  await click(page, "Remove face template");
  await expect(page.getByText("Manual only")).toBeVisible();
  await click(page, "Edit Ada Example");
  await click(page, "Delete person");
  await click(page, "Delete person");
  await expect(page.getByText("Add your first person")).toBeVisible();
});
test("encrypted data persists, manual history, backup and restore", async ({
  browser,
  page,
}) => {
  await create(page);
  await click(page, "Skip for now");
  await click(page, "Attendance");
  await click(page, "Previous Month");
  await page.locator("td .cell").first().click();
  await page.getByLabel("Status", { exact: true }).selectOption("Present");
  await fill(page, "Check-in", "09:01");
  await fill(page, "Check-out", "17:30");
  await fill(page, "Note", "Workshop");
  await click(page, "Save attendance");
  await expect(page.locator("td .cell").first()).toHaveText("P");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    "Ada Example",
  );
  await page.reload();
  await fill(page, "Password", "incorrect!");
  await click(page, "Unlock workspace");
  await expect(page.getByRole("alert")).toContainText("Incorrect password");
  await fill(page, "Password", pass);
  await click(page, "Unlock workspace");
  await click(page, "My workspace");
  const file = page.waitForEvent("download");
  await click(page, "Download encrypted backup");
  const target = await browser.newPage();
  await target.goto("http://127.0.0.1:4269/FrameCheck/");
  await click(target, "Sample data");
  await click(target, "Restore from backup");
  await target
    .locator("input[type=file]")
    .setInputFiles(await (await file).path());
  await fill(target, "Backup password", pass);
  await click(target, "Restore workspace");
  await click(target, "Attendance");
  await click(target, "Previous Month");
  await target.locator("td .cell").first().click();
  await expect(target.getByLabel("Note")).toHaveValue("Workshop");
  await expect(target.getByLabel("Check-out", { exact: true })).toHaveValue(
    "17:30",
  );
  await target.close();
});
