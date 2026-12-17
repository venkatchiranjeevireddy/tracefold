import { issueInvite } from "./auth.js";
import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { MongoClient } from "mongodb";
import { initialize, createApp } from "./server.js";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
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
        const { code } = await issueInvite(db, "admin");
        await click("Activate account");
        await page.getByLabel("Invitation code").fill(code);
        await page.getByLabel("Username").fill("owner");
        await page.locator("[name=password]").fill(randomUUID());
        await click("Create account");
        await click("Account and team");
        await click("Create invite");
        await expect(page.getByLabel(/One-time viewer/)).toHaveValue(/.{43}/);
        await page.keyboard.press("Escape");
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
        await click("Use dark theme");
        await page.reload();
        await expect(
          page.getByRole("button", { name: "Use light theme" }),
        ).toBeVisible();
        await click("Use light theme");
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

test("a viewer can inspect traces until an admin disables the account", async ({
  page,
  browser,
}) => {
  const client = await new MongoClient(
    process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017",
    { serverSelectionTimeoutMS: 4000 },
  ).connect();
  const db = client.db("tracefold_test_" + randomUUID());
  let server;
  const viewer = await browser.newPage({
    viewport: { width: 360, height: 800 },
  });
  try {
    server = createApp(await initialize(db)).listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const url = "http://127.0.0.1:" + server.address().port;
    const password = randomUUID();
    const activate = async (tab, username, code) => {
      await tab.goto(url);
      await tab.getByText("Activate account").click();
      await tab.fill("[name=code]", code);
      await tab.fill("[name=username]", username);
      await tab.fill("[name=password]", password);
      await tab.getByText("Create account").click();
      await expect(tab.locator(".request")).toHaveCount(6);
    };
    await activate(page, "owner", (await issueInvite(db, "admin")).code);
    await page.getByLabel("Account and team").click();
    await page.getByText("Create invite").click();
    await activate(
      viewer,
      "reviewer",
      await page.getByLabel(/One-time viewer/).inputValue(),
    );
    await expect(viewer.getByText("Import trace")).toHaveCount(0);
    await viewer.getByRole("button", { name: /Findings/ }).click();
    await expect(viewer.getByText(/Read-only access/)).toBeVisible();
    await viewer.keyboard.press("Escape");
    await viewer.getByLabel("Account and team").click();
    await viewer.getByText("Sign out").click();
    await viewer.fill("[name=username]", "reviewer");
    await viewer.fill("[name=password]", password);
    await viewer.getByRole("button", { name: "Sign in" }).click();
    await expect(viewer.locator(".request")).toHaveCount(6);
    await expect(page.getByText("reviewer", { exact: true })).toBeVisible();
    const member = page.locator(".member").filter({ hasText: "reviewer" });
    await member.getByRole("combobox").selectOption("analyst");
    await expect(viewer.getByText("Import trace")).toBeVisible();
    await page.keyboard.press("Escape");
    await viewer.getByRole("button", { name: /Findings/ }).click();
    await viewer.getByLabel(/Finding for/).fill("Draft about the checkout");
    await page.getByRole("button", { name: /Findings/ }).click();
    await page.getByLabel(/Finding for/).fill("Look at the upstream response");
    await page.getByText("Save finding").click();
    await expect(
      viewer.getByText("Look at the upstream response"),
    ).toBeVisible();
    await expect(viewer.getByLabel(/Finding for/)).toHaveValue(
      "Draft about the checkout",
    );
    await viewer.getByText("Save finding").click();
    await viewer.getByText("I reviewed the new findings").click();
    await viewer.getByText("Save finding").click();
    await expect(
      page.getByRole("button", { name: "Findings (2)" }),
    ).toBeVisible();
    await page.getByLabel("Recent activity").click();
    await page.getByText("Draft about the checkout").click();
    await expect(
      page.getByRole("dialog", { name: "Investigation" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await viewer.getByText("Import trace").click();
    await viewer.getByText("OTLP sample").click();
    await viewer.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.locator(".request")).toHaveCount(7);
    await page.getByLabel("Account and team").click();
    await page.getByRole("button", { name: "Security" }).click();
    const replacement = randomUUID();
    await page.locator("[name=current]").fill(password);
    await page.locator("[name=password]").fill(replacement);
    await page.locator("[name=repeat]").fill(replacement);
    await page.getByText("Update password").click();
    await expect(page.getByText(/Password changed/)).toBeVisible();
    await page.getByRole("button", { name: "Team", exact: true }).click();
    await page.getByText("Disable", { exact: true }).click();
    await expect(page.getByText("Enable", { exact: true })).toBeVisible();

    await expect(
      viewer.getByRole("heading", { name: "Sign in" }),
    ).toBeVisible();
  } finally {
    await viewer.close();
    server?.close();
    await db.dropDatabase();
    await client.close();
  }
});

test("a guest can investigate and import sample data without any API requests", async ({
  page,
}) => {
  const { default: express } = await import("express");
  const server = express().use(express.static("dist")).listen(0, "127.0.0.1");
  try {
    await new Promise((resolve) => server.once("listening", resolve));
    const api = [];
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/"))
        api.push(request.url());
    });
    const click = (name) => page.getByRole("button", { name }).click();
    await page.goto("http://127.0.0.1:" + server.address().port + "/?demo");
    await expect(page.locator(".callNode")).toHaveCount(8);
    await click(/vault/);
    await expect(page.locator(".details strong").first()).toHaveText(
      "vault / Read token",
    );
    await click("View timing");
    await expect(page.locator(".span[aria-pressed=true]")).toContainText(
      "Read token",
    );
    await page.setViewportSize({ width: 360, height: 800 });
    await click("Walkthrough");
    await click("Check difference");
    await expect(page.locator("button.change").first()).toContainText("+900");
    await click("Inspect timing");
    await click("Write a finding");
    await page.getByLabel(/Finding for payments/).fill("Review timeout");
    await click("Save finding");
    await click("Investigations");
    await expect(page.locator(".request")).toHaveCount(1);
    await click("Explorer");
    await page.getByLabel("Order requests").selectOption("Slowest");
    await expect(page.locator(".request").nth(1)).toContainText("/login");
    await page.keyboard.press("Control+k");
    await expect(page.getByLabel("Search traces")).toBeFocused();
    await click("Import trace");
    await click("OTLP sample");
    await click(/^Import$/);
    await expect(page.locator(".callNode")).toHaveCount(3);
    await expect(page.locator(".details")).toContainText("Cart unavailable");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
    await page.reload();
    await expect(page.locator(".request")).toHaveCount(6);
    expect(api).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    server.close();
  }
});

test("the standalone file demo opens and saves findings without an API", async ({
  page,
}) => {
  const api = [];
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/"))
      api.push(request.url());
  });
  await page.goto(pathToFileURL(resolve("dist/Tracefold-Demo.html")).href);
  await expect(page.locator(".callNode")).toHaveCount(8);
  await page.getByRole("button", { name: "Walkthrough" }).click();
  await page.getByRole("button", { name: "Check difference" }).click();
  await expect(page.locator("button.change").first()).toContainText("+900");
  expect(api).toEqual([]);
  expect(errors).toEqual([]);
});
