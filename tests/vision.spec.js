import { test, expect } from "@playwright/test";
import { synthetic } from "./camera.js";
test("real CPU face engine distinguishes four generated portraits", async ({
  page,
}) => {
  await synthetic(page);
  page.on("pageerror", (err) => console.log(err.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 140));
  });
  await page.goto("./");
  const results = await page.evaluate(async () => {
    const { descriptor } = await import("./vision.js");
    const { distance } = await import("./core.js");
    const vectors = [];
    for (let i = 0; i < 4; i++) {
      window.person = i;
      const video = document.createElement("video");
      video.muted = true;
      video.srcObject = await navigator.mediaDevices.getUserMedia({
        video: true,
      });
      await video.play();
      vectors.push(await descriptor(video));
      video.srcObject.getTracks().forEach((t) => t.stop());
    }
    return vectors.map((a) => vectors.map((b) => distance(a, b)));
  });
  for (const [i, row] of results.entries())
    row.forEach((distance, j) =>
      i === j
        ? expect(distance).toBe(0)
        : expect(distance).toBeGreaterThan(0.46),
    );
});
