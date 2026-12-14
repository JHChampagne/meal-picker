import { describe, it, expect } from "vitest";
import {
  addGroup,
  renameGroup,
  saveTag,
  sampleData,
  filterRestaurants,
} from "../src/core/domain";
import { validateData } from "../src/core/validation";
import { DEFAULT_GROUPS } from "../src/core/types";

describe("自定义标签分组", () => {
  it("可以保存空分组；名称去空格，拒绝空名称、过长名称和不区分大小写的重名", () => {
    const original = sampleData();
    const next = addGroup(original, " 营业时段 ");
    expect(next.groups).toContain("营业时段");
    expect(validateData(next)).toEqual(next);
    expect(original.groups).not.toContain("营业时段");
    for (const name of ["", "  ", "A".repeat(41), "营业时段"])
      expect(() => addGroup(next, name)).toThrow();
    const latin = addGroup(next, "Lunch");
    expect(() => addGroup(latin, "lunch")).toThrow("同名");
  });
  it("重命名分组同步更新标签，保留标签 ID 与店铺关联，且不修改原对象", () => {
    const original = sampleData();
    const next = renameGroup(original, "菜系", "口味分类");
    expect(next.groups).toEqual(["用餐方式", "口味分类", "自定义"]);
    expect(next.tags.map((t) => t.id)).toEqual(original.tags.map((t) => t.id));
    expect(next.restaurants).toEqual(original.restaurants);
    expect(next.tags.filter((t) => t.group === "口味分类")).toHaveLength(7);
    expect(original.tags.filter((t) => t.group === "菜系")).toHaveLength(7);
    expect(() => renameGroup(next, "口味分类", "用餐方式")).toThrow("同名");
    expect(() => renameGroup(next, "不存在", "测试")).toThrow("不存在");
  });
  it("相同分组同名标签复用现有 ID，不同分组可有同名标签；编辑不能产生重复", () => {
    let d = addGroup(sampleData(), "营业时段");
    const first = saveTag(d, { name: " 深夜营业 ", group: "营业时段" });
    d = first.data;
    const duplicate = saveTag(d, { name: "深夜营业", group: "营业时段" });
    expect(duplicate.data).toBe(d);
    expect(duplicate.tag.id).toBe(first.tag.id);
    const other = saveTag(d, { name: "深夜营业", group: "自定义" });
    expect(other.created).toBe(true);
    expect(other.tag.id).not.toBe(first.tag.id);
    const another = saveTag(d, { name: "早餐", group: "营业时段" });
    expect(() =>
      saveTag(another.data, {
        id: another.tag.id,
        name: "深夜营业",
        group: "营业时段",
      }),
    ).toThrow("已经有");
    expect(() => saveTag(d, { name: "标签", group: "不存在" })).toThrow(
      "不存在",
    );
  });
  it("自定义分组参与同组 OR、跨组 AND，分组改名后仍正确筛选", () => {
    let d = addGroup(addGroup(sampleData(), "营业时段"), "距离");
    const night = saveTag(d, { name: "深夜", group: "营业时段" });
    d = night.data;
    const morning = saveTag(d, { name: "早餐", group: "营业时段" });
    d = morning.data;
    const nearby = saveTag(d, { name: "步行可达", group: "距离" });
    d = nearby.data;
    d.restaurants[0].tagIds.push(night.tag.id, nearby.tag.id);
    d.restaurants[1].tagIds.push(morning.tag.id);
    const f = {
      search: "",
      tagIds: [night.tag.id, morning.tag.id],
      budget: null,
      favorites: false,
    };
    expect(filterRestaurants(d, f)).toHaveLength(2);
    f.tagIds.push(nearby.tag.id);
    expect(filterRestaurants(d, f).map((r) => r.id)).toEqual([
      d.restaurants[0].id,
    ]);
    d = renameGroup(d, "营业时段", "营业时间");
    expect(filterRestaurants(d, f)).toHaveLength(1);
  });
});

describe("分组数据格式及旧版兼容", () => {
  it("读取 v1 自动补充默认分组，不修改传入的旧数据", () => {
    const { groups: _, ...fields } = sampleData();
    const old = { ...fields, schemaVersion: 1 };
    const migrated = validateData(old);
    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.groups).toEqual(DEFAULT_GROUPS);
    expect(migrated.tags).toEqual(old.tags);
    expect(old.schemaVersion).toBe(1);
    expect("groups" in old).toBe(false);
  });
  it("拒绝缺失、空或重名分组和不在分组中的标签", () => {
    for (const groups of [
      undefined,
      [],
      ["菜系", "菜系"],
      ["Lunch", "lunch"],
      [" 菜系"],
    ]) {
      expect(() => validateData({ ...sampleData(), groups })).toThrow("分组");
    }
    const d = sampleData();
    d.tags[0].group = "未注册分组";
    expect(() => validateData(d)).toThrow("分组");
  });
});
