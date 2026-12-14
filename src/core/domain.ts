import {
  DEFAULT_GROUPS,
  type AppData,
  type Filters,
  type Restaurant,
  type Meal,
  type Tag,
} from "./types";

export const newId = () => globalThis.crypto.randomUUID();
export function emptyData(): AppData {
  const preset: [string, string[]][] = [
    ["用餐方式", ["堂食", "外卖"]],
    ["菜系", ["中餐", "外国菜", "湘菜", "江西菜", "粤菜", "日料", "美式"]],
  ];
  return {
    schemaVersion: 2,
    groups: [...DEFAULT_GROUPS],
    restaurants: [],
    history: [],
    tags: preset.flatMap(([group, names]) =>
      names.map((name, i) => ({ id: `preset-${group}-${i}`, name, group })),
    ),
    settings: {
      weighted: false,
      avoidRecent: false,
      recentCount: 3,
      reducedMotion: false,
    },
  };
}
export function filterRestaurants(data: AppData, f: Filters): Restaurant[] {
  const grouped = data.groups.map((g) =>
    data.tags
      .filter((t) => t.group === g && f.tagIds.includes(t.id))
      .map((t) => t.id),
  );
  return data.restaurants.filter(
    (r) =>
      r.enabled &&
      r.name
        .toLocaleLowerCase()
        .includes(f.search.trim().toLocaleLowerCase()) &&
      (!f.favorites || r.favorite) &&
      (f.budget === null || (r.price !== null && r.price <= f.budget)) &&
      grouped.every(
        (ids) => !ids.length || ids.some((id) => r.tagIds.includes(id)),
      ),
  );
}
export function recentIds(history: Meal[], count: number): Set<string> {
  return new Set(
    [...history]
      .sort((a, b) => Date.parse(b.eatenAt) - Date.parse(a.eatenAt))
      .slice(0, count)
      .map((m) => m.restaurantId),
  );
}
export function eligibleRestaurants(
  data: AppData,
  selected: Restaurant[],
  allowRepeat = false,
): Restaurant[] {
  if (!data.settings.avoidRecent || allowRepeat) return selected;
  const excluded = recentIds(data.history, data.settings.recentCount);
  return selected.filter((r) => !excluded.has(r.id));
}
export interface Segment {
  restaurant: Restaurant;
  probability: number;
  start: number;
  end: number;
}
export function segments(pool: Restaurant[], weighted: boolean): Segment[] {
  const total = pool.reduce((s, r) => s + (weighted ? r.weight : 1), 0);
  let cursor = 0;
  return pool.map((restaurant, i) => {
    const start = cursor;
    const probability = (weighted ? restaurant.weight : 1) / total;
    cursor = i === pool.length - 1 ? 1 : cursor + probability;
    return { restaurant, probability, start, end: cursor };
  });
}
export function choose(
  pool: Restaurant[],
  weighted: boolean,
  random = Math.random,
): Segment {
  if (!pool.length) throw new Error("没有可参与抽选的店铺");
  const value = random();
  if (!Number.isFinite(value) || value < 0 || value >= 1)
    throw new Error("随机数必须位于 [0, 1)");
  return segments(pool, weighted).find((s) => value < s.end)!;
}
export function recordMeal(
  data: AppData,
  restaurant: Restaurant,
  source: "draw" | "manual",
  eatenAt = new Date().toISOString(),
  drawId?: string,
): AppData {
  if (drawId && data.history.some((m) => m.drawId === drawId)) return data;
  return {
    ...data,
    history: [
      {
        id: newId(),
        restaurantId: restaurant.id,
        name: restaurant.name,
        eatenAt,
        source,
        ...(drawId ? { drawId } : {}),
      },
      ...data.history,
    ],
  };
}
export function removeTag(data: AppData, id: string): AppData {
  return {
    ...data,
    tags: data.tags.filter((t) => t.id !== id),
    restaurants: data.restaurants.map((r) => ({
      ...r,
      tagIds: r.tagIds.filter((t) => t !== id),
    })),
  };
}
const normalized = (name: string) => name.trim().toLocaleLowerCase();
function taxonomyName(value: string): string {
  const name = value.trim();
  if (!name || name.length > 40) throw new Error("名称需为 1–40 个字符");
  return name;
}
export function addGroup(data: AppData, value: string): AppData {
  const name = taxonomyName(value);
  if (data.groups.some((g) => normalized(g) === normalized(name)))
    throw new Error("已经存在同名分组");
  if (data.groups.length >= 1000) throw new Error("分组数量已达上限");
  return { ...data, groups: [...data.groups, name] };
}
export function renameGroup(
  data: AppData,
  previous: string,
  value: string,
): AppData {
  const name = taxonomyName(value);
  if (!data.groups.includes(previous))
    throw new Error("分组不存在，请重新选择");
  if (
    data.groups.some(
      (g) => g !== previous && normalized(g) === normalized(name),
    )
  )
    throw new Error("已经存在同名分组");
  return {
    ...data,
    groups: data.groups.map((g) => (g === previous ? name : g)),
    tags: data.tags.map((t) =>
      t.group === previous ? { ...t, group: name } : t,
    ),
  };
}
export function saveTag(
  data: AppData,
  input: { id?: string; name: string; group: string },
): { data: AppData; tag: Tag; created: boolean } {
  const name = taxonomyName(input.name);
  if (!data.groups.includes(input.group))
    throw new Error("所属分组不存在，请重新选择");
  if (input.id && !data.tags.some((t) => t.id === input.id))
    throw new Error("标签不存在，请重新选择");
  const existing = data.tags.find(
    (t) =>
      t.id !== input.id &&
      t.group === input.group &&
      normalized(t.name) === normalized(name),
  );
  if (existing) {
    if (input.id) throw new Error("同一分组中已经有这个标签了");
    return { data, tag: existing, created: false };
  }
  const tag: Tag = { id: input.id || newId(), name, group: input.group };
  return {
    data: {
      ...data,
      tags: input.id
        ? data.tags.map((t) => (t.id === input.id ? tag : t))
        : [...data.tags, tag],
    },
    tag,
    created: !input.id,
  };
}
export function sampleData(): AppData {
  const d = emptyData();
  const stamp = new Date().toISOString();
  const rows: [string, number, string[], boolean, number, string][] = [
    [
      "巷口湘菜馆",
      38,
      ["堂食", "外卖", "中餐", "湘菜"],
      true,
      3,
      "小炒肉很下饭，微辣刚刚好。",
    ],
    [
      "赣味小厨",
      32,
      ["堂食", "外卖", "中餐", "江西菜"],
      false,
      2,
      "想吃家常口味的时候就来这家。",
    ],
    [
      "一碗日式食堂",
      55,
      ["堂食", "外卖", "外国菜", "日料"],
      true,
      2,
      "照烧鸡腿饭，记得加一份温泉蛋。",
    ],
    [
      "广式烧腊铺",
      28,
      ["堂食", "外卖", "中餐", "粤菜"],
      false,
      1,
      "双拼饭，少汁。",
    ],
    [
      "街角汉堡社",
      46,
      ["堂食", "外卖", "外国菜", "美式"],
      false,
      1,
      "偶尔奖励自己一个芝士汉堡。",
    ],
    ["好好喝粥", 22, ["外卖", "中餐", "粤菜"], false, 1, "晚一点吃也没负担。"],
  ];
  d.restaurants = rows.map(([name, price, tags, favorite, weight, notes]) => ({
    id: newId(),
    name: `${name}（示例）`,
    price,
    tagIds: d.tags.filter((t) => tags.includes(t.name)).map((t) => t.id),
    favorite,
    weight,
    notes,
    address: "",
    url: "",
    enabled: true,
    createdAt: stamp,
    updatedAt: stamp,
  }));
  return d;
}
