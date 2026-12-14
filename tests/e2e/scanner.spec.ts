import {
  test,
  expect,
  _electron as electron,
  type ElectronApplication,
} from "@playwright/test";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sampleData, recordMeal } from "../../src/core/domain";

let app: ElectronApplication;
let dir: string;
test.beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "meal-ops-scanner-"));
  app = await electron.launch({
    args: ["."],
    env: { ...process.env, MEAL_PICKER_DATA_DIR: dir },
  });
});
test.afterEach(async () => {
  await app?.close();
  await rm(dir, { recursive: true, force: true });
});

test("扫描跳过、正常结束与连续点击使用同一结果，确认前不写历史", async () => {
  const page = await app.firstWindow();
  await page.getByRole("button", { name: "试试示例" }).click();
  await page.evaluate(() => {
    Math.random = () => 0;
  });
  await page.getByRole("button", { name: "锁定推荐" }).evaluate((button) => {
    (button as HTMLButtonElement).click();
    (button as HTMLButtonElement).click();
  });
  await expect(page.getByTestId("target-scanner")).toHaveAttribute(
    "data-state",
    "scanning",
  );
  await expect(
    page.getByRole("button", { name: "店铺档案", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "跳过动画" }).click();
  await expect(page.getByTestId("locked-name")).toHaveText(
    "巷口湘菜馆（示例）",
  );
  expect(
    (await page.evaluate(() => window.desktop.load())).data.history,
  ).toHaveLength(0);
  await page.getByRole("button", { name: "重新扫描" }).click();
  await expect(page.getByTestId("target-scanner")).toHaveAttribute(
    "data-state",
    "locked",
  );
  await expect(page.getByTestId("locked-name")).toHaveText(
    "巷口湘菜馆（示例）",
  );
  expect(
    (await page.evaluate(() => window.desktop.load())).data.history,
  ).toHaveLength(0);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole("status")).toBeHidden();
  await page.screenshot({ path: "test-results/locked.png" });
  await page
    .getByRole("button", { name: "确认用餐", exact: true })
    .evaluate((button) => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
  await expect(page.getByTestId("target-scanner")).toHaveAttribute(
    "data-state",
    "confirmed",
  );
  expect(
    (await page.evaluate(() => window.desktop.load())).data.history,
  ).toHaveLength(1);
});

test("系统减少动画和软件减少动画均直接显示结果", async () => {
  const page = await app.firstWindow();
  await page.getByRole("button", { name: "试试示例" }).click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "锁定推荐" }).click();
  await expect(page.getByTestId("target-scanner")).toHaveAttribute(
    "data-state",
    "locked",
    { timeout: 1000 },
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.getByRole("button", { name: "设置与备份", exact: true }).click();
  await page.getByRole("switch", { name: "减少动画", exact: true }).click();
  await expect(
    page.getByRole("switch", { name: "减少动画", exact: true }),
  ).toBeChecked();
  await page.getByRole("button", { name: "任务台", exact: true }).click();
  await page.getByRole("button", { name: "重新扫描" }).click();
  await expect(page.getByTestId("target-scanner")).toHaveAttribute(
    "data-state",
    "locked",
    { timeout: 1000 },
  );
});

test("兼容旧版数据，长店名与大量候选可操作；全部页面和弹窗检查", async () => {
  // schemaVersion 1 and these fields are exactly the persisted v1.0.0 contract.
  let legacy = sampleData();
  legacy = recordMeal(
    legacy,
    legacy.restaurants[1],
    "manual",
    "2026-12-13T12:00:00.000Z",
  );
  legacy.restaurants[0].name =
    "旧版店铺档案・湘菜与家常菜・这是用于验证完整店名显示的虚构分店名称";
  legacy.restaurants[0].address = "虚构地址，仅供测试";
  const { groups: _groups, ...legacyFields } = legacy;
  const original = JSON.stringify(
    { ...legacyFields, schemaVersion: 1 },
    null,
    2,
  );
  await app.close();
  await writeFile(path.join(dir, "data.json"), original, "utf8");
  app = await electron.launch({
    args: ["."],
    env: { ...process.env, MEAL_PICKER_DATA_DIR: dir },
  });
  const page = await app.firstWindow();
  await expect(page.getByRole("heading", { name: "行动简报" })).toBeVisible();
  expect((await page.evaluate(() => window.desktop.load())).data).toEqual(
    legacy,
  );
  expect(await readFile(path.join(dir, "data.json"), "utf8")).toBe(original);
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(() =>
      document.fonts.check('400 14px "Noto Sans SC"', "店铺档案"),
    ),
  ).toBe(true);
  for (const [name, file] of [
    ["饮食历史", "history"],
    ["标签管理", "tags"],
    ["设置与备份", "settings"],
  ] as const) {
    await page.getByRole("button", { name, exact: true }).click();
    await page.screenshot({ path: `test-results/${file}.png` });
  }
  await page.getByRole("button", { name: "店铺档案", exact: true }).click();
  await page.getByRole("button", { name: "添加店铺", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.screenshot({ path: "test-results/editor.png" });
  await page.keyboard.press("Escape");
  const many = structuredClone(legacy);
  many.restaurants = Array.from({ length: 120 }, (_, i) => ({
    ...legacy.restaurants[0],
    id: `legacy-shop-${i}`,
    name: i === 0 ? legacy.restaurants[0].name : `虚构候选店铺 ${i}`,
  }));
  await page.evaluate((data) => window.desktop.save(data), many);
  await page.reload();
  await expect(page.locator(".candidate")).toHaveCount(120);
  await page.getByLabel("搜索候选店铺").fill("旧版店铺");
  await page.getByRole("button", { name: "锁定推荐" }).click();
  await page.getByRole("button", { name: "跳过动画" }).click();
  await expect(page.getByTestId("locked-name")).toHaveText(
    legacy.restaurants[0].name,
  );
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setSize(960, 680);
  });
  await expect(
    page.getByRole("button", { name: "确认用餐", exact: true }),
  ).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "确认用餐", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "已确认用餐", exact: true }),
  ).toBeDisabled();
});
