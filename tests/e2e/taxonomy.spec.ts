import {
  test,
  expect,
  _electron as electron,
  type ElectronApplication,
} from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

let app: ElectronApplication;
let dir: string;
test.beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "meal-ops-taxonomy-"));
  app = await electron.launch({
    args: ["."],
    env: { ...process.env, MEAL_PICKER_DATA_DIR: dir },
  });
});
test.afterEach(async () => {
  await app?.close();
  await rm(dir, { recursive: true, force: true });
});

test("店铺内创建标签和分组，自动勾选并保留店铺草稿；分组可重命名和备份恢复", async () => {
  let page = await app.firstWindow();
  await page.getByRole("button", { name: "店铺档案", exact: true }).click();
  await page.getByRole("button", { name: "添加店铺", exact: true }).click();
  let shop = page.getByRole("dialog", { name: "添加店铺档案", exact: true });
  await shop.getByLabel("店铺名称").fill("夜班食堂（测试）");
  await shop.getByLabel("人均价格").fill("35");
  await shop.getByLabel("地址", { exact: true }).fill("虚构测试地址");
  await shop.getByLabel("备注", { exact: true }).fill("草稿内容应被保留");
  await shop.getByLabel("偏好权重").selectOption("4");
  await shop.getByRole("button", { name: "添加标签", exact: true }).click();
  const tag = page.getByRole("dialog", { name: "添加标签", exact: true });
  await tag.getByLabel("标签名称").fill("深夜营业");
  await tag.getByRole("button", { name: "新增分组", exact: true }).click();
  await tag.getByLabel("新分组名称", { exact: true }).fill("营业时段");
  await tag.getByLabel("新分组名称", { exact: true }).press("Enter");
  await expect(tag.getByLabel("所属分组")).toHaveValue("营业时段");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "test-results/inline-tag.png" });
  await tag.getByRole("button", { name: "添加并选中", exact: true }).click();
  await expect(tag).toHaveCount(0);
  await expect(shop.getByLabel("店铺名称")).toHaveValue("夜班食堂（测试）");
  await expect(
    shop.getByRole("textbox", { name: "备注", exact: true }),
  ).toHaveValue("草稿内容应被保留");
  await expect(shop.getByLabel("偏好权重")).toHaveValue("4");
  await expect(
    shop.getByRole("button", { name: "深夜营业", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await shop.getByRole("button", { name: "保存店铺", exact: true }).click();
  await expect(shop).toHaveCount(0);
  let data = (await page.evaluate(() => window.desktop.load())).data;
  expect(data.groups).toContain("营业时段");
  expect(data.tags).toHaveLength(10);
  expect(data.restaurants[0].tagIds).toContain(
    data.tags.find((t) => t.name === "深夜营业")!.id,
  );

  // Reuse an existing label and cancel the restaurant editor without affecting the saved shop.
  await page.getByRole("button", { name: "添加店铺", exact: true }).click();
  shop = page.getByRole("dialog", { name: "添加店铺档案", exact: true });
  await shop.getByRole("button", { name: "添加标签", exact: true }).click();
  await tag.getByLabel("标签名称").fill("深夜营业");
  await tag.getByLabel("所属分组").selectOption("营业时段");
  await tag.getByRole("button", { name: "添加并选中", exact: true }).click();
  await expect(
    shop.getByRole("button", { name: "深夜营业", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await shop.getByRole("button", { name: "取消", exact: true }).click();
  expect(
    (await page.evaluate(() => window.desktop.load())).data.tags,
  ).toHaveLength(10);

  await page.getByRole("button", { name: "标签管理", exact: true }).click();
  await page.getByLabel("所属分组").selectOption("营业时段");
  await page.getByRole("button", { name: "重命名分组", exact: true }).click();
  await page.getByLabel("分组新名称", { exact: true }).fill("菜系");
  await page.getByRole("button", { name: "保存分组", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("同名");
  await page.getByLabel("分组新名称", { exact: true }).fill("营业时间");
  await page.getByRole("button", { name: "保存分组", exact: true }).click();
  await expect(page.getByLabel("所属分组")).toHaveValue("营业时间");
  await expect(
    page.getByRole("heading", { name: "营业时间", exact: true }),
  ).toBeVisible();
  data = (await page.evaluate(() => window.desktop.load())).data;
  expect(data.tags.find((t) => t.name === "深夜营业")!.group).toBe("营业时间");
  await page.getByRole("button", { name: "任务台", exact: true }).click();
  await page.getByRole("button", { name: "深夜营业", exact: true }).click();
  await expect(page.getByText("1 家已勾选")).toBeVisible();
  const backup = path.join(dir, "custom-groups.json");
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
  }, backup);
  await page.getByRole("button", { name: "设置与备份", exact: true }).click();
  await page.getByRole("button", { name: "导出完整备份", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("完整备份已导出");
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, backup);
  await page
    .getByRole("button", { name: "导入 JSON 备份", exact: true })
    .click();
  await page
    .getByRole("button", { name: "确认替换并恢复", exact: true })
    .click();
  await expect(page.getByRole("status")).toHaveText("备份已恢复");
  await app.close();
  app = await electron.launch({
    args: ["."],
    env: { ...process.env, MEAL_PICKER_DATA_DIR: dir },
  });
  page = await app.firstWindow();
  await expect(
    page.getByRole("button", { name: "深夜营业", exact: true }),
  ).toBeVisible();
  expect((await page.evaluate(() => window.desktop.load())).data).toEqual(data);
});

test("空分组与默认分组重命名可保存；取消标签弹窗不会关闭或清空店铺草稿", async () => {
  const page = await app.firstWindow();
  await page.getByRole("button", { name: "标签管理", exact: true }).click();
  await page.getByRole("button", { name: "新增分组", exact: true }).click();
  await page.getByLabel("新分组名称", { exact: true }).fill("距离");
  await page.getByRole("button", { name: "保存分组", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "距离", exact: true }),
  ).toBeVisible();
  await page.getByLabel("所属分组").selectOption("菜系");
  await page.getByRole("button", { name: "重命名分组", exact: true }).click();
  await page.getByLabel("分组新名称", { exact: true }).fill("口味分类");
  await page.getByRole("button", { name: "保存分组", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "口味分类", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "店铺档案", exact: true }).click();
  await page.getByRole("button", { name: "添加店铺", exact: true }).click();
  const shop = page.getByRole("dialog", { name: "添加店铺档案", exact: true });
  await shop.getByLabel("店铺名称").fill("草稿店铺");
  await shop.getByRole("button", { name: "添加标签", exact: true }).click();
  const tag = page.getByRole("dialog", { name: "添加标签", exact: true });
  await tag.getByLabel("标签名称").fill("不会保存");
  await tag.getByRole("button", { name: "取消", exact: true }).click();
  await expect(shop.getByLabel("店铺名称")).toHaveValue("草稿店铺");
  expect(
    (await page.evaluate(() => window.desktop.load())).data.tags.some(
      (t) => t.name === "不会保存",
    ),
  ).toBe(false);
  await expect(shop.getByText("口味分类", { exact: true })).toBeVisible();
});
