import { afterEach, describe, it, expect, vi } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Store } from "../electron/storage";
import { sampleData } from "../src/core/domain";
const dirs: string[] = [];
const make = async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "meal-picker-test-"));
  dirs.push(dir);
  return new Store(dir);
};
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(
    dirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })),
  );
});
describe("持久化与恢复", () => {
  it("旧版读取不写盘，首次保存留存原格式备份，之后不覆盖该备份", async () => {
    const s = await make();
    const { groups: _, ...fields } = sampleData();
    const original = JSON.stringify({ ...fields, schemaVersion: 1 }, null, 4);
    await fs.writeFile(s.file, original, "utf8");
    const migrated = await s.load();
    expect(migrated.schemaVersion).toBe(2);
    expect(await fs.readFile(s.file, "utf8")).toBe(original);
    await s.save(migrated);
    migrated.groups.push("营业时段");
    await s.save(migrated);
    expect(
      await fs.readFile(path.join(s.dir, "data.v1.backup.json"), "utf8"),
    ).toBe(original);
    expect((await s.load()).groups).toContain("营业时段");
  });
  it("首次为空，保存重启可读，上一份数据可恢复", async () => {
    const s = await make();
    expect((await s.load()).restaurants).toEqual([]);
    const d = sampleData();
    await s.save(d);
    const next = structuredClone(d);
    next.restaurants[0].name = "修改";
    await s.save(next);
    expect((await new Store(s.dir).load()).restaurants[0].name).toBe("修改");
    expect(await s.restore()).toEqual(d);
  });
  it("非法保存不会覆盖已有数据", async () => {
    const s = await make();
    const d = sampleData();
    await s.save(d);
    expect(() => s.save({ ...d, schemaVersion: 3 } as any)).toThrow();
    expect(await s.load()).toEqual(d);
  });
  it("损坏文件不会被默默覆盖；可恢复并保留损坏文件", async () => {
    const s = await make();
    const d = sampleData();
    await s.save(d);
    await s.save(d);
    await fs.writeFile(s.file, "BROKEN");
    await expect(s.load()).rejects.toThrow("无法读取");
    await expect(s.save(d)).rejects.toThrow("损坏");
    expect(await s.restore()).toEqual(d);
    expect(
      (await fs.readdir(s.dir)).some((f) => f.startsWith("data.corrupt-")),
    ).toBe(true);
  });
  it("无效导入不修改主文件", async () => {
    const s = await make();
    const d = sampleData();
    await s.save(d);
    const file = path.join(s.dir, "invalid.json");
    await fs.writeFile(file, '{"schemaVersion":999}');
    await expect(s.readImport(file)).rejects.toThrow();
    expect(await s.load()).toEqual(d);
  });
  it("磁盘写入失败会报告错误且保留原始数据", async () => {
    const s = await make();
    const d = sampleData();
    await s.save(d);
    const open = vi
      .spyOn(fs, "open")
      .mockRejectedValueOnce(new Error("disk full"));
    await expect(s.save(d)).rejects.toThrow("disk full");
    open.mockRestore();
    expect(await s.load()).toEqual(d);
  });
  it("串行保存避免并发写入破坏文件", async () => {
    const s = await make();
    const a = sampleData(),
      b = sampleData();
    await Promise.all([s.save(a), s.save(b)]);
    expect(await s.load()).toEqual(b);
  });
});
