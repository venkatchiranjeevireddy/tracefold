import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { MongoClient } from "mongodb";
import { initialize, createApp } from "./server.js";
import { readFile } from "node:fs/promises";
test.use({ launchOptions: { executablePath: process.env.CHROMIUM_PATH } });
for (const width of [1360, 390]) {
  test(
    "inspect, save, reload and import at " + width + "px",
    async ({ page }) => {
      const client = await new MongoClient(
        process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017",
        { serverSelectionTimeoutMS: 4000 },
      ).connect();
      const db = client.db("tracefold_test_" + randomUUID());
      let server;
      try {
        server = createApp(await initialize(db)).listen(0, "127.0.0.1");
        await new Promise((r) => server.once("listening", r));
        await page.setViewportSize({ width, height: 860 });
        if (width === 390) await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto("http://127.0.0.1:" + server.address().port);
        const click = (name) => page.getByRole("button", { name }).click();
        await expect(page.getByText("Self 988 ms")).toBeVisible();
        const scrub = page.getByRole("slider", { name: "Trace position" });
        await expect(page.getByText("Peak 4")).toBeVisible();
        await scrub.press("End");
        await expect(page.locator(".span[data-playing=true]")).toHaveCount(0);
        await scrub.press("Home");
        await expect(page.locator(".span[data-playing=true]")).toHaveCount(1);
        await scrub.press("PageUp");
        await expect(page.locator(".span[data-playing=true]")).toHaveCount(4);
        await page.getByLabel("Replay speed").selectOption("0.5");
        await click("Play trace");
        await click("Pause replay");
        await click("Reset replay");
        await expect(page.getByText("Peak 4")).toBeVisible();
        await click("Use light theme");
        await page.reload();
        await expect(
          page.getByRole("button", { name: "Use dark theme" }),
        ).toBeVisible();
        await click("Use dark theme");
        await click("Compare");
        await expect(page.locator("button.change").first()).toContainText(
          "payments",
        );
        await expect(page.locator("button.change").first()).toContainText(
          "+900",
        );
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        await page.locator("button.change").first().click();
        await page.getByLabel("Filter spans").fill("Verify session");
        await expect(page.locator(".details strong").first()).toHaveText(
          "auth / Verify session",
        );
        await page.getByLabel("Filter spans").fill("timeout");
        await expect(page.locator(".span")).toHaveCount(1);
        await page.getByLabel("Filter spans").fill("");
        await click("Errors");
        await expect(page.locator(".request")).toHaveCount(2);
        await click("Findings");
        await page.getByLabel(/Finding for/).fill("Check payment timeout");
        const competing = await page.request.post(
          page.url() + "api/traces/000000000000000000000001/notes",
          {
            data: {
              version: 0,
              text: "Other responder note",
              state: "Investigating",
              spanId: "5",
            },
          },
        );
        expect(competing.ok()).toBe(true);
        await click("Save finding");
        await expect(page.getByText("Other responder note")).toBeVisible();
        await expect(page.getByLabel(/Finding for/)).toHaveValue(
          "Check payment timeout",
        );
        await click("I reviewed the new findings");
        await click("Save finding");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await page.reload();
        await click("Investigations");
        await expect(page.locator(".request")).toHaveCount(1);
        await click("Findings");
        await expect(page.getByText("Check payment timeout")).toBeVisible();
        await page.keyboard.press("Escape");
        const event = page.waitForEvent("download");
        await click("Export trace");
        const json = JSON.parse(
          await readFile(await (await event).path(), "utf8"),
        );
        expect(json.notes).toBeUndefined();
        await click("Import trace");
        await page.getByLabel("Trace JSON").fill("{");
        await click(/^Import$/);
        await expect(page.getByRole("alert")).toContainText("Invalid JSON");
        json.name = "POST /replayed";
        await page.getByLabel("Choose JSON file").setInputFiles({
          name: "trace.json",
          mimeType: "application/json",
          buffer: Buffer.from(JSON.stringify(json)),
        });
        await click(/^Import$/);
        await expect(
          page.getByRole("heading", { name: json.name }),
        ).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
      } finally {
        server?.close();
        await db.dropDatabase();
        await client.close();
      }
    },
  );
}
