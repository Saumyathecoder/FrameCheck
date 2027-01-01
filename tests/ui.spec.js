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
  test.setTimeout(180000);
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
  // CPU inference can keep the browser busy while Playwright finishes the click.
  await button(page, "Capture sample 1").click({ timeout: 16000 });
  await expect(button(page, "Capture sample 2")).toBeEnabled({
    timeout: 16000,
  });
  await button(page, "Capture sample 2").click({ timeout: 16000 });
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 16000 });
  await expect(page.getByText("Enrolled", { exact: true })).toBeVisible();
  await click(page, "Overview");
  const guide = page.locator("#guide");
  const expectName = async (name) => {
    await expect(guide).toHaveText(name, { timeout: 30000 });
    await expect(page.locator("#readout")).toHaveAttribute(
      "data-state",
      "matched",
    );
    await expect(
      page.getByRole("button", { name: /Scan face|Confirm check/ }),
    ).toHaveCount(0);
  };
  await page.evaluate(() => (window.person = 1));
  await click(page, "Start camera");
  await expect(guide).toHaveText("No close match", { timeout: 25000 });
  await expect(page.locator(".ring b")).toHaveText("0%");
  await page.evaluate(() => (window.person = 0));
  await expectName("Ada Example");
  await expect(page.locator(".ring b")).toHaveText("100%");
  await page.screenshot({ path: test.info().outputPath("auto.png") });
  const original = await page.evaluate(() => JSON.stringify(localStorage));
  await page.clock.setFixedTime(new Date(2026, 3, 10, 9, 18));
  await page.evaluate(() => (window.person = -1));
  await expect(guide).toHaveText("Center one face in the frame", {
    timeout: 20000,
  });
  await page.evaluate(() => (window.person = 0));
  await expectName("Ada Example");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(
    original,
  );
  await click(page, "Stop camera");
  expect(
    await page.evaluate(() => window.streams.every((s) => !s.active)),
  ).toBe(true);
  await page.clock.setFixedTime(new Date(2026, 3, 10, 17, 30));
  await page.keyboard.press("Tab");
  await expect(page.getByText("Workspace locked")).toBeVisible();
  await fill(page, "Password", pass);
  await click(page, "Unlock workspace");
  await click(page, "Start camera");
  await expectName("Ada Example");
  await click(page, "Stop camera");
  await click(page, "Attendance for Ada Example");
  await expect(page.getByLabel("Check-in", { exact: true })).toHaveValue(
    "09:15",
  );
  await expect(page.getByLabel("Check-out", { exact: true })).toHaveValue("");
  await click(page, "Close");
  await click(page, "Check out");
  await expectName("Ada Example");
  await click(page, "Done");
  await click(page, "Attendance for Ada Example");
  await expect(page.getByLabel("Check-out", { exact: true })).toHaveValue(
    "17:30",
  );
  await click(page, "Close");
  await click(page, "Start camera");
  await expectName("Ada Example");
  await click(page, "Stop camera");
  await expect(button(page, "Check out")).toHaveCount(0);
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

test("sample camera opens immediately and stays read-only", async ({
  page,
}) => {
  await synthetic(page);
  await page.goto("./");
  await click(page, "Start camera");
  await expect(page.locator("#guide")).toHaveText("No faces enrolled");
  await expect(page.locator("video")).toBeVisible();
  await click(page, "Switch camera");
  await expect(page.locator("#guide")).toHaveText("No faces enrolled");
  await click(page, "Close");
  expect(
    await page.evaluate(
      () =>
        window.streams.length === 2 && window.streams.every((s) => !s.active),
    ),
  ).toBe(true);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("legacy templates, two people in view and consecutive arrivals in the same session", async ({
  page,
}) => {
  test.setTimeout(150000);
  await synthetic(page);
  await page.goto("./");
  // Recreate descriptors with the original Tiny-only pipeline, before switching to the new scanner.
  await page.evaluate(async (password) => {
    const { ready } = await import("./vision.js");
    const { dateKey, empty } = await import("./core.js");
    const { storageKey, createKey, seal } = await import("./vault.js");
    const api = await ready(),
      db = empty();
    for (const [i, name] of ["First Person", "Second Person"].entries()) {
      window.person = i;
      const v = document.createElement("video");
      v.muted = true;
      v.srcObject = await navigator.mediaDevices.getUserMedia({ video: true });
      await v.play();
      const [face] = await api
        .detectAllFaces(
          v,
          new api.TinyFaceDetectorOptions({
            inputSize: 416,
            scoreThreshold: 0.45,
          }),
        )
        .withFaceLandmarks()
        .withFaceDescriptors();
      v.srcObject.getTracks().forEach((t) => t.stop());
      const template = Array.from(face.descriptor);
      db.people.push({
        uid: crypto.randomUUID(),
        name,
        start: dateKey(),
        consent: dateKey(),
        faces: [template, template],
        code: "TEST" + i,
        team: "",
        role: "",
        phone: "",
        email: "",
      });
    }
    localStorage.setItem(storageKey, await seal(db, await createKey(password)));
  }, pass);
  await page.reload();
  await fill(page, "Password", pass);
  await click(page, "Unlock workspace");
  await page.evaluate(() => (window.person = -2));
  await click(page, "Start camera");
  await expect(page.locator("#guide")).toHaveText("One person at a time", {
    timeout: 30000,
  });
  await expect(page.locator(".ring b")).toHaveText("0%");
  await page.evaluate(() => (window.person = 0));
  await expect(page.locator("#guide")).toHaveText("First Person", {
    timeout: 30000,
  });
  await expect(page.locator(".ring b")).toHaveText("50%");
  await page.evaluate(() => (window.person = 1));
  await expect(page.locator("#guide")).toHaveText("Second Person", {
    timeout: 30000,
  });
  await expect(page.locator(".ring b")).toHaveText("100%");
  await click(page, "Stop camera");
});
