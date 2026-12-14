import {
  test,
  expect,
  _electron as electron,
  type ElectronApplication,
} from "@playwright/test";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
let app: ElectronApplication;
let dir: string;
test.beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "meal-picker-e2e-"));
  app = await electron.launch({
    args: ["."],
    env: { ...process.env, MEAL_PICKER_DATA_DIR: dir },
  });
});
test.afterEach(async () => {
  await app?.close();
  await rm(dir, { recursive: true, force: true });
});
test("真实窗口完成店铺、筛选、抽选、历史、备份与重启流程", async () => {
  let page = await app.firstWindow();
  await expect(page.getByRole("heading", { name: "行动简报" })).toBeVisible();
  await page.getByRole("button", { name: "试试示例" }).click();
  await expect(page.getByText("6 家已勾选")).toBeVisible();
  await page.getByRole("button", { name: "设置与备份" }).click();
  await page.getByRole("switch", { name: "减少动画", exact: true }).click();
  await expect(
    page.getByRole("switch", { name: "减少动画", exact: true }),
  ).toBeChecked();
  await page.getByRole("button", { name: "任务台", exact: true }).click();
  await page.getByRole("button", { name: "湘菜", exact: true }).click();
  await expect(page.getByText("1 家已勾选")).toBeVisible();
  await page.getByRole("button", { name: "锁定推荐" }).click();
  await page.getByRole("button", { name: "确认用餐" }).click();
  await expect(page.getByRole("button", { name: "已确认用餐" })).toBeDisabled();
  await page.getByRole("button", { name: "饮食历史", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "巷口湘菜馆（示例）" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /店铺档案/ }).click();
  await page.getByRole("button", { name: "添加店铺", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "添加店铺档案" });
  await dialog.getByLabel("店铺名称").fill("测试中文店铺");
  await dialog.getByLabel("人均价格").fill("42");
  await dialog.getByRole("button", { name: "外卖", exact: true }).click();
  await dialog.getByRole("button", { name: "保存店铺" }).click();
  await expect(
    page.getByRole("heading", { name: "测试中文店铺" }),
  ).toBeVisible();
  const backup = path.join(dir, "export.json");
  await app.evaluate(({ dialog }, target) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: target });
  }, backup);
  await page.getByRole("button", { name: "设置与备份" }).click();
  await page.getByRole("button", { name: "导出完整备份" }).click();
  await expect(page.getByRole("status")).toHaveText("完整备份已导出");
  const saved = JSON.parse(await readFile(backup, "utf8"));
  expect(saved.restaurants).toHaveLength(7);
  expect(saved.history).toHaveLength(1);
  const invalid = path.join(dir, "invalid.json");
  await writeFile(invalid, '{"schemaVersion":99}');
  await app.evaluate(({ dialog }, target) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [target],
    });
  }, invalid);
  await page.getByRole("button", { name: "导入 JSON 备份" }).click();
  await expect(page.getByRole("alert")).toContainText("不支持");
  await app.evaluate(({ dialog }, target) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [target],
    });
  }, backup);
  await page.getByRole("button", { name: "导入 JSON 备份" }).click();
  await expect(
    page.getByRole("dialog", { name: "确认恢复备份" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "确认替换并恢复" }).click();
  await expect(page.getByRole("status")).toHaveText("备份已恢复");
  await app.close();
  app = await electron.launch({
    args: ["."],
    env: { ...process.env, MEAL_PICKER_DATA_DIR: dir },
  });
  page = await app.firstWindow();
  await page.getByRole("button", { name: /店铺档案/ }).click();
  await expect(
    page.getByRole("heading", { name: "测试中文店铺" }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/collection.png" });
});
test("窗口截图、零候选与小窗口操作", async () => {
  const page = await app.firstWindow();
  await expect(page.getByRole("button", { name: "锁定推荐" })).toBeDisabled();
  await page.getByRole("button", { name: "试试示例" }).click();
  await expect(page.getByText("6 家已勾选")).toBeVisible();
  await expect(page.getByRole("status")).toBeHidden();
  await page.screenshot({ path: "test-results/home.png", fullPage: true });
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setSize(960, 680);
  });
  await page.screenshot({ path: "test-results/small-window.png" });
  await page.getByRole("button", { name: "锁定推荐" }).click();
  await page.getByRole("button", { name: "跳过动画" }).click();
  await expect(page.getByRole("button", { name: "确认用餐" })).toBeVisible();
});
test("标签编辑关联、手动补记、近期排除与显式允许重复", async () => {
  const page = await app.firstWindow();
  await page.getByRole("button", { name: "试试示例" }).click();
  await page.getByRole("button", { name: "标签管理", exact: true }).click();
  await page.getByLabel("标签名称").fill("适合独食");
  await page.getByRole("button", { name: "添加标签", exact: true }).click();
  await page
    .getByRole("button", { name: "重命名标签 适合独食", exact: true })
    .click();
  await page.getByLabel("标签名称").fill("一个人吃");
  await page.getByRole("button", { name: "保存修改", exact: true }).click();
  await page.getByRole("button", { name: /店铺档案/ }).click();
  await page
    .getByRole("button", { name: "编辑 巷口湘菜馆（示例）", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "一个人吃", exact: true })
    .click();
  await page.getByRole("button", { name: "保存店铺" }).click();
  await page.getByRole("button", { name: "饮食历史", exact: true }).click();
  await page.getByRole("button", { name: "补记一餐" }).click();
  await page.getByRole("button", { name: "记下这一餐" }).click();
  await expect(
    page.getByRole("heading", { name: "巷口湘菜馆（示例）" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "设置与备份", exact: true }).click();
  await page
    .getByRole("switch", { name: "避开近期吃过的店", exact: true })
    .click();
  await expect(
    page.getByRole("switch", { name: "避开近期吃过的店", exact: true }),
  ).toBeChecked();
  await page.getByRole("button", { name: "任务台", exact: true }).click();
  await page.getByRole("button", { name: "一个人吃", exact: true }).click();
  await expect(page.getByRole("button", { name: "锁定推荐" })).toBeDisabled();
  await page.getByRole("button", { name: "本次允许重复" }).click();
  await page.getByRole("button", { name: "锁定推荐" }).click();
  await page.getByRole("button", { name: "跳过动画" }).click();
  expect(
    (await page.evaluate(() => window.desktop.load())).data.history,
  ).toHaveLength(1);
  await page.getByRole("button", { name: "确认用餐" }).click();
  await expect(page.getByRole("button", { name: "已确认用餐" })).toBeDisabled();
  await page.getByRole("button", { name: "标签管理", exact: true }).click();
  await page
    .getByRole("button", { name: "删除标签 一个人吃", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "确认", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "删除标签 一个人吃", exact: true }),
  ).toHaveCount(0);
  const saved = (await page.evaluate(() => window.desktop.load())).data;
  expect(saved.history).toHaveLength(2);
  expect(
    saved.restaurants[0].tagIds.every((id) =>
      saved.tags.some((t) => t.id === id),
    ),
  ).toBe(true);
});
