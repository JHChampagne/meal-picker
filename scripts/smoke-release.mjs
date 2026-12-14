import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
const target = path.resolve(process.argv[2] || "release");
const dir = target.endsWith(".exe") ? path.dirname(target) : target;
const { version } = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);
const name = target.endsWith(".exe")
  ? path.basename(target)
  : `MealPicker-${version}-Portable-x64.exe`;
if (!name) throw new Error("Packaged EXE not found");
const server = net.createServer();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
await new Promise((resolve) => server.close(resolve));
const child = spawn(path.join(dir, name), [`--remote-debugging-port=${port}`], {
  stdio: "ignore",
});
let browser;
try {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {
        timeout: 1000,
      });
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  if (!browser)
    throw new Error("Portable EXE did not expose a window within 60 seconds");
  const context = browser.contexts()[0];
  let page = context.pages()[0];
  if (!page) page = await context.waitForEvent("page", { timeout: 10000 });
  await page
    .getByRole("heading", { name: "行动简报" })
    .waitFor({ timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  const fontsReady = await page.evaluate(() =>
    ["Noto Sans SC", "Barlow Condensed"].every((name) =>
      Array.from(document.fonts).some(
        (face) =>
          face.family.replaceAll('"', "") === name && face.status === "loaded",
      ),
    ),
  );
  if (!fontsReady) throw new Error("Packaged offline fonts failed to load");
  if ((await page.evaluate(() => typeof window.desktop.load)) !== "function")
    throw new Error("Preload API missing");
  const result = await page.evaluate(() => window.desktop.load());
  if (result.data.schemaVersion !== 2)
    throw new Error("Packaged data API failed");
  console.log("Packaged EXE opened successfully: " + name);
  await page.close();
} finally {
  await browser?.close();
  if (child.exitCode === null) {
    await Promise.race([
      once(child, "exit"),
      delay(5000, undefined, { ref: false }),
    ]);
    if (child.exitCode === null) child.kill();
  }
}
