import { DEFAULT_GROUPS, type AppData } from "./types";
const fail = (message: string): never => {
  throw new Error(`数据无效：${message}`);
};
const obj = (v: unknown): v is Record<string, any> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number, required = false): v is string =>
  typeof v === "string" && v.length <= max && (!required || !!v.trim());
const date = (v: unknown): v is string =>
  text(v, 40, true) &&
  /^\d{4}-\d{2}-\d{2}T/.test(v) &&
  Number.isFinite(Date.parse(v));
const id = (v: unknown): v is string => text(v, 150, true);
export function isSafeUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return (
      ["http:", "https:"].includes(u.protocol) && !u.username && !u.password
    );
  } catch {
    return false;
  }
}
export function validateData(raw: unknown): AppData {
  if (!obj(raw) || ![1, 2].includes(raw.schemaVersion))
    fail("不支持的数据格式或版本");
  const source = raw as Record<string, any>;
  const d =
    source.schemaVersion === 1
      ? { ...source, schemaVersion: 2, groups: [...DEFAULT_GROUPS] }
      : source;
  if (
    !Array.isArray(d.groups) ||
    !d.groups.length ||
    d.groups.length > 1000 ||
    d.groups.some((g: unknown) => !text(g, 40, true) || g !== g.trim()) ||
    new Set(d.groups.map((g: string) => g.toLocaleLowerCase())).size !==
      d.groups.length
  )
    fail("分组格式不正确、重名或数量超限");
  for (const key of ["restaurants", "tags", "history"])
    if (!Array.isArray(d[key]) || d[key].length > 100000)
      fail(`${key} 格式不正确或数量过大`);
  const tagIds = new Set<string>();
  const restaurantIds = new Set<string>();
  const mealIds = new Set<string>();
  const drawIds = new Set<string>();
  for (const t of d.tags) {
    if (
      !obj(t) ||
      !id(t.id) ||
      tagIds.has(t.id) ||
      !text(t.name, 40, true) ||
      !d.groups.includes(t.group)
    )
      fail("标签格式、分组或 ID 不正确");
    tagIds.add(t.id);
  }
  for (const r of d.restaurants) {
    if (
      !obj(r) ||
      !id(r.id) ||
      restaurantIds.has(r.id) ||
      !text(r.name, 100, true) ||
      !Array.isArray(r.tagIds) ||
      r.tagIds.some((t: unknown) => !id(t) || !tagIds.has(t)) ||
      new Set(r.tagIds).size !== r.tagIds.length
    )
      fail("店铺名称、标签或 ID 不正确");
    if (
      r.price !== null &&
      (typeof r.price !== "number" ||
        !Number.isFinite(r.price) ||
        r.price < 0 ||
        r.price > 1000000)
    )
      fail("人均价格不正确");
    if (
      !text(r.address, 500) ||
      !text(r.url, 2000) ||
      (r.url && !isSafeUrl(r.url)) ||
      !text(r.notes, 5000) ||
      typeof r.favorite !== "boolean" ||
      typeof r.enabled !== "boolean" ||
      !Number.isInteger(r.weight) ||
      r.weight < 1 ||
      r.weight > 5 ||
      !date(r.createdAt) ||
      !date(r.updatedAt)
    )
      fail("店铺字段不正确");
    restaurantIds.add(r.id);
  }
  for (const h of d.history) {
    if (
      !obj(h) ||
      !id(h.id) ||
      mealIds.has(h.id) ||
      !id(h.restaurantId) ||
      !text(h.name, 100, true) ||
      !date(h.eatenAt) ||
      !["draw", "manual"].includes(h.source) ||
      (h.drawId !== undefined && (!id(h.drawId) || drawIds.has(h.drawId)))
    )
      fail("饮食历史格式或 ID 不正确");
    // Deleted restaurants may still be referenced by historical snapshots.
    mealIds.add(h.id);
    if (h.drawId) drawIds.add(h.drawId);
  }
  const s = d.settings;
  if (
    !obj(s) ||
    typeof s.weighted !== "boolean" ||
    typeof s.avoidRecent !== "boolean" ||
    typeof s.reducedMotion !== "boolean" ||
    !Number.isInteger(s.recentCount) ||
    s.recentCount < 1 ||
    s.recentCount > 10
  )
    fail("设置不正确");
  return structuredClone(d) as AppData;
}
