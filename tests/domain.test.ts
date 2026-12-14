import { describe, it, expect } from "vitest";
import {
  emptyData,
  sampleData,
  filterRestaurants,
  choose,
  segments,
  recordMeal,
  eligibleRestaurants,
  removeTag,
} from "../src/core/domain";
import { validateData, isSafeUrl } from "../src/core/validation";
describe("候选与概率", () => {
  it("同组 OR，跨组 AND，预算及收藏共同生效", () => {
    const d = sampleData();
    const tag = (name: string) => d.tags.find((t) => t.name === name)!.id;
    const f = {
      search: "",
      tagIds: [tag("外卖"), tag("湘菜"), tag("江西菜")],
      budget: 35,
      favorites: false,
    };
    expect(filterRestaurants(d, f).map((r) => r.price)).toEqual([32]);
    expect(
      filterRestaurants(d, { ...f, budget: null, favorites: true }).map(
        (r) => r.price,
      ),
    ).toEqual([38]);
  });
  it("预算排除未知价格，暂停的店不参与，搜索忽略空格与大小写", () => {
    const d = sampleData();
    d.restaurants[0].price = null;
    d.restaurants[1].enabled = false;
    d.restaurants[2].name = "ABC 日料";
    expect(
      filterRestaurants(d, {
        search: "",
        tagIds: [],
        budget: 40,
        favorites: false,
      }).map((r) => r.price),
    ).toEqual([28, 22]);
    expect(
      filterRestaurants(d, {
        search: " abc ",
        tagIds: [],
        budget: null,
        favorites: false,
      }),
    ).toHaveLength(1);
  });
  it("公平抽选在每个概率区间和边界都有准确归属", () => {
    const pool = sampleData().restaurants.slice(0, 2);
    expect(segments(pool, false).map((s) => s.probability)).toEqual([0.5, 0.5]);
    expect(choose(pool, false, () => 0).restaurant.id).toBe(pool[0].id);
    expect(choose(pool, false, () => 0.49999).restaurant.id).toBe(pool[0].id);
    expect(choose(pool, false, () => 0.5).restaurant.id).toBe(pool[1].id);
    expect(choose(pool, false, () => 0.999999).restaurant.id).toBe(pool[1].id);
  });
  it("加权抽选、空候选、单候选和非法随机数", () => {
    const pool = sampleData().restaurants.slice(0, 2);
    pool[0].weight = 1;
    pool[1].weight = 3;
    expect(segments(pool, true).map((s) => s.probability)).toEqual([
      0.25, 0.75,
    ]);
    expect(choose(pool, true, () => 0.25).restaurant.id).toBe(pool[1].id);
    expect(choose([pool[0]], true, () => 0.99).probability).toBe(1);
    expect(() => choose([], false)).toThrow();
    expect(() => choose(pool, false, () => 1)).toThrow();
  });
  it("仅确认记录，同一次抽选不会重复记入；近期按时间排序且不会静默回退", () => {
    let d = sampleData();
    const r = d.restaurants[0];
    d = recordMeal(d, r, "draw", "2026-12-13T10:00:00.000Z", "draw1");
    d = recordMeal(d, r, "draw", "2026-12-13T10:00:00.000Z", "draw1");
    expect(d.history).toHaveLength(1);
    d = recordMeal(d, d.restaurants[1], "manual", "2026-12-12T10:00:00.000Z");
    d.settings.avoidRecent = true;
    d.settings.recentCount = 1;
    expect(eligibleRestaurants(d, [r])).toHaveLength(0);
    expect(eligibleRestaurants(d, [r], true)).toHaveLength(1);
    expect(eligibleRestaurants(d, d.restaurants)).toHaveLength(5);
  });
  it("删除标签解除引用；历史快照可引用已删除店铺", () => {
    let d = sampleData();
    d = recordMeal(d, d.restaurants[0], "manual");
    d.restaurants = [];
    d = removeTag(d, d.tags[0].id);
    expect(validateData(d).history[0].name).toContain("示例");
  });
});
describe("导入数据验证", () => {
  it("中文数据完整往返，校验不修改调用方数据", () => {
    const d = sampleData();
    const c = validateData(JSON.parse(JSON.stringify(d)));
    expect(c).toEqual(d);
    c.restaurants[0].name = "不同";
    expect(d.restaurants[0].name).not.toBe("不同");
  });
  it.each([null, {}, { ...emptyData(), schemaVersion: 3 }])(
    "拒绝不兼容数据 %j",
    (v) => expect(() => validateData(v)).toThrow(),
  );
  it("拒绝非法关联、重复 ID、无穷价格、权重越界和不安全链接", () => {
    const invalid = [
      (d: any) => d.restaurants[0].tagIds.push("missing"),
      (d: any) => d.restaurants.push(d.restaurants[0]),
      (d: any) => (d.restaurants[0].price = Infinity),
      (d: any) => (d.restaurants[0].weight = 0),
      (d: any) => (d.restaurants[0].url = "javascript:alert(1)"),
    ];
    for (const change of invalid) {
      const d = sampleData();
      change(d);
      expect(() => validateData(d)).toThrow();
    }
  });
  it("只接受不含凭据的 HTTP/HTTPS", () => {
    expect(isSafeUrl("https://example.com/shop")).toBe(true);
    for (const url of [
      "file:///c:/secret",
      "javascript:alert(1)",
      "https://user:pass@example.com",
      "bad",
    ])
      expect(isSafeUrl(url)).toBe(false);
  });
});
