import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Utensils,
  Shuffle,
  Store,
  History,
  Tags,
  Settings,
  Plus,
  Search,
  Heart,
  MapPin,
  ArrowUpRight,
  Pencil,
  Trash2,
  Download,
  Upload,
  Check,
  ChevronRight,
  Crosshair,
  ArrowRight,
  ShieldCheck,
  RotateCcw,
  X,
  AlertCircle,
} from "lucide-react";
import {
  type AppData,
  type Restaurant,
  type Filters,
  type TagGroup,
  type Tag,
  type ImportPreview,
} from "./core/types";
import {
  choose,
  emptyData,
  eligibleRestaurants,
  filterRestaurants,
  newId,
  recordMeal,
  removeTag,
  sampleData,
  segments,
  addGroup,
  renameGroup,
  saveTag,
} from "./core/domain";
import { isSafeUrl } from "./core/validation";
import { Empty, Modal, TargetScanner, dossierId } from "./components";

import { GroupField, TagDialog, type GroupActions } from "./TagEditor";

type Page = "pick" | "restaurants" | "history" | "tags" | "settings";
const blankFilters: Filters = {
  search: "",
  tagIds: [],
  budget: null,
  favorites: false,
};
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const formatDate = (v: string) =>
  new Date(v).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
const localNow = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};

export default function App() {
  const [data, setData] = useState<AppData>(emptyData);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [page, setPage] = useState<Page>("pick");
  const [filters, setFilters] = useState<Filters>(blankFilters);
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editor, setEditor] = useState<Restaurant | "new" | null>(null);
  const [confirm, setConfirm] = useState<{
    title: string;
    text: string;
    action: () => Promise<void>;
  } | null>(null);
  const [importing, setImporting] = useState<ImportPreview | null>(null);
  const [manual, setManual] = useState(false);
  const [dataPath, setDataPath] = useState("");
  const [version, setVersion] = useState("1.2.0");
  const [listSearch, setListSearch] = useState("");
  const [allowRepeat, setAllowRepeat] = useState(false);
  const [scanning, setScanning] = useState(false);
  const scanLock = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [scanItems, setScanItems] = useState<ReturnType<
    typeof segments
  > | null>(null);
  const [result, setResult] = useState<{
    restaurant: Restaurant;
    drawId: string;
  } | null>(null);
  const pending = useRef<{ restaurant: Restaurant; drawId: string } | null>(
    null,
  );
  const [tagForm, setTagForm] = useState<{
    id?: string;
    name: string;
    group: TagGroup;
  }>({ name: "", group: "自定义" });
  const [tagGroupEditing, setTagGroupEditing] = useState(false);

  useEffect(() => {
    if (!window.desktop) {
      setLoadError("请从 Windows 桌面软件打开。开发时请运行 npm run dev。");
      return;
    }
    void window.desktop
      .load()
      .then((r) => {
        setData(r.data);
        setDataPath(r.dataPath);
        setLoaded(true);
      })
      .catch((e) => setLoadError(errorText(e)));
    void window.desktop.version().then(setVersion);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => setNotice(""), 4000);
      return () => clearTimeout(t);
    }
  }, [notice]);
  const commit = async (next: AppData, success?: string) => {
    if (saveLock.current) return false;
    saveLock.current = true;
    setSaving(true);
    setError("");
    try {
      await window.desktop.save(next);
      setData(next);
      if (success) setNotice(success);
      return true;
    } catch (e) {
      setError(`保存失败：${errorText(e)}`);
      return false;
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };
  useEffect(() => {
    setTagForm((f) =>
      data.groups.includes(f.group) ? f : { ...f, group: data.groups[0] },
    );
  }, [data.groups]);
  const onAddGroup = async (name: string) => {
    const next = addGroup(data, name);
    return (await commit(next, "分组已添加")) ? name.trim() : null;
  };
  const onRenameGroup = async (previous: string, name: string) => {
    const next = renameGroup(data, previous, name);
    if (!(await commit(next, "分组已重命名"))) return null;
    setTagForm((f) =>
      f.group === previous ? { ...f, group: name.trim() } : f,
    );
    return name.trim();
  };
  const onCreateTag = async (
    name: string,
    group: string,
  ): Promise<Tag | null> => {
    const next = saveTag(data, { name, group });
    if (next.data === data) {
      setNotice("已选用已有标签");
      return next.tag;
    }
    return (await commit(next.data, "标签已添加")) ? next.tag : null;
  };
  const apiAction = async <T,>(
    action: () => Promise<T>,
  ): Promise<T | undefined> => {
    if (saveLock.current) return;
    saveLock.current = true;
    setSaving(true);
    setError("");
    try {
      return await action();
    } catch (e) {
      setError(errorText(e));
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };
  const filtered = useMemo(
    () => filterRestaurants(data, filters),
    [data, filters],
  );
  const matchKey = filtered.map((r) => r.id).join("|");
  useEffect(() => {
    setSelected(filtered.map((r) => r.id));
    setAllowRepeat(false);
    setResult(null);
    setScanItems(null);
  }, [matchKey, filters]);
  const picked = filtered.filter((r) => selected.includes(r.id));
  const pool = eligibleRestaurants(data, picked, allowRepeat);
  const slices = segments(pool, data.settings.weighted);
  const confirmed =
    !!result && data.history.some((h) => h.drawId === result.drawId);
  const updateFilters = (p: Partial<Filters>) =>
    setFilters((f) => ({ ...f, ...p }));
  const clearDraw = () => {
    setResult(null);
    setScanItems(null);
    setAllowRepeat(false);
  };
  const finish = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    scanLock.current = false;
    setScanning(false);
    setResult(pending.current);
  };
  const scan = () => {
    if (scanLock.current || !pool.length) return;
    scanLock.current = true;
    setScanning(true);
    setResult(null);
    const chosen = choose(pool, data.settings.weighted);
    pending.current = { restaurant: chosen.restaurant, drawId: newId() };
    setScanItems(slices);
    timer.current = setTimeout(
      finish,
      data.settings.reducedMotion ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : 1600,
    );
  };
  const closeEditor = useCallback(() => {
    if (!saveLock.current) setEditor(null);
  }, []);
  const closeConfirm = useCallback(() => {
    if (!saveLock.current) setConfirm(null);
  }, []);
  const closeImport = useCallback(() => {
    if (!saveLock.current) setImporting(null);
  }, []);
  const closeManual = useCallback(() => {
    if (!saveLock.current) setManual(false);
  }, []);
  const previewImport = async () => {
    const p = await apiAction(() => window.desktop.previewImport());
    if (p) setImporting(p);
  };
  const restore = () =>
    setConfirm({
      title: "恢复上一份自动备份？",
      text: "将恢复上一次成功保存前的数据。当前有效数据会另存为自动备份；损坏文件会被保留。",
      action: async () => {
        const d = await apiAction(() => window.desktop.restoreBackup());
        if (d) {
          setData(d);
          setLoaded(true);
          setLoadError("");
          clearDraw();
          setNotice("已恢复自动备份");
          setConfirm(null);
        }
      },
    });
  const importDialog = importing && (
    <Modal title="确认恢复备份" onClose={closeImport}>
      <p className="muted">
        已完成格式与版本校验。此操作将替换全部清单、标签、历史与设置，现有有效数据会自动备份。
      </p>
      <div className="import-stats">
        <b>
          {importing.restaurants}
          <small>家店铺</small>
        </b>
        <b>
          {importing.tags}
          <small>个标签</small>
        </b>
        <b>
          {importing.history}
          <small>条历史</small>
        </b>
      </div>
      <div className="modal-actions">
        <button onClick={closeImport} disabled={saving}>
          取消
        </button>
        <button
          className="primary"
          disabled={saving}
          onClick={async () => {
            const d = await apiAction(() =>
              window.desktop.confirmImport(importing.token),
            );
            if (d) {
              setData(d);
              setLoaded(true);
              setLoadError("");
              clearDraw();
              setImporting(null);
              setNotice("备份已恢复");
            }
          }}
        >
          确认替换并恢复
        </button>
      </div>
    </Modal>
  );
  const confirmDialog = confirm && (
    <Modal title={confirm.title} onClose={closeConfirm}>
      <p className="muted">{confirm.text}</p>
      <div className="modal-actions">
        <button disabled={saving} onClick={closeConfirm}>
          取消
        </button>
        <button
          className="primary"
          disabled={saving}
          onClick={() => void confirm.action()}
        >
          确认
        </button>
      </div>
    </Modal>
  );
  const alerts = (
    <>
      {error && (
        <div className="alert error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
          <button aria-label="关闭错误提示" onClick={() => setError("")}>
            <X size={16} />
          </button>
        </div>
      )}
      {notice && (
        <div className="toast" role="status">
          <Check size={17} />
          {notice}
        </div>
      )}
    </>
  );

  if (!loaded)
    return (
      <div className="loading">
        <div className="brand-mark">
          <Utensils />
        </div>
        <h1>今天吃啥</h1>
        {loadError ? (
          <>
            <p role="alert">{loadError}</p>
            {window.desktop && (
              <div className="button-row">
                <button onClick={restore}>恢复自动备份</button>
                <button
                  className="primary"
                  onClick={() => void previewImport()}
                >
                  导入 JSON 备份
                </button>
              </div>
            )}
          </>
        ) : (
          <p>载入本地档案…</p>
        )}
        {alerts}
        {confirmDialog}
        {importDialog}
      </div>
    );
  const nav: [Page, typeof Shuffle, string][] = [
    ["pick", Crosshair, "任务台"],
    ["restaurants", Store, "店铺档案"],
    ["history", History, "饮食历史"],
    ["tags", Tags, "标签管理"],
    ["settings", Settings, "设置与备份"],
  ];
  const title = {
    pick: "行动简报",
    restaurants: "店铺档案",
    history: "饮食历史",
    tags: "标签管理",
    settings: "设置与备份",
  }[page];
  const subtitle = {
    pick: "筛选候选店铺，随机推荐一家。",
    restaurants: "店铺信息、用餐条件与偏好。",
    history: "已确认的每一餐，按时间归档。",
    tags: "按用餐方式、菜系与自定义条件组织档案。",
    settings: "抽选偏好、本地存储与完整备份。",
  }[page];
  return (
    <div className="app">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={(e) => e.preventDefault()}>
          <span className="brand-mark">
            <span className="brand-glyph">
              M<span>\</span>
            </span>
          </span>
          <span className="brand-type">
            MEAL OPS<small>今天吃啥</small>
          </span>
        </a>
        <div className="nav-label">
          WORKSPACE <span>/ 01</span>
        </div>
        <nav>
          {nav.map(([id, Icon, label]) => (
            <button
              key={id}
              aria-label={label}
              className={`nav-item ${page === id ? "active" : ""}`}
              disabled={scanning || saving}
              onClick={() => setPage(id)}
            >
              <span className="nav-index">
                {String(nav.findIndex((n) => n[0] === id) + 1).padStart(2, "0")}
              </span>

              {label}
              {id === "restaurants" && (
                <span className="nav-count">{data.restaurants.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-note">
          <span>PRIVATE ARCHIVE</span>
          <p>今天吃啥</p>
          <small>仅本地存储</small>
        </div>
        <div className="local-label">
          <span />
          LOCAL / OFFLINE<small>v{version}</small>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <span>
            {nav.find((n) => n[0] === page)?.[2]} <ChevronRight size={13} />
            <span className="muted">
              {page === "pick" ? "MISSION BRIEFING" : "LOCAL ARCHIVE"}
            </span>
          </span>
          <span className="top-note">
            <span className="terminal-dot" />
            本地存储
            <span className="top-date">
              {new Date().toLocaleDateString("sv-SE")}
            </span>
          </span>
        </header>
        <div className="content">
          <div className="page-heading">
            <div>
              <span className="eyebrow">
                {page === "pick" ? "01 / BRIEFING" : "ARCHIVE"}
              </span>
              <h1>{title}</h1>
              <p>{subtitle}</p>
            </div>
            {page === "restaurants" && (
              <button
                className="primary"
                disabled={saving}
                onClick={() => setEditor("new")}
              >
                <Plus size={17} />
                添加店铺
              </button>
            )}
            {page === "history" && (
              <button
                disabled={saving || !data.restaurants.length}
                onClick={() => setManual(true)}
              >
                <Plus size={17} />
                补记一餐
              </button>
            )}
          </div>
          {alerts}
          <fieldset className="app-fieldset" disabled={saving}>
            {page === "pick" && (
              <div className="pick-layout">
                <section className="panel candidate-panel">
                  <div className="panel-title">
                    <div>
                      <span className="step">01</span>
                      <h2>筛选候选</h2>
                    </div>
                    <button
                      className="text-button"
                      disabled={scanning}
                      onClick={() => setFilters({ ...blankFilters })}
                    >
                      重置筛选
                    </button>
                  </div>
                  <fieldset disabled={scanning} className="plain-fieldset">
                    <div className="search-box">
                      <Search size={17} />
                      <input
                        aria-label="搜索候选店铺"
                        placeholder="按店铺名称检索"
                        value={filters.search}
                        onChange={(e) =>
                          updateFilters({ search: e.target.value })
                        }
                      />
                    </div>
                    <div className="filter-groups">
                      {data.groups.map((group) => (
                        <div className="filter-group" key={group}>
                          <label>{group}</label>
                          <div className="chips">
                            {data.tags
                              .filter((t) => t.group === group)
                              .map((t) => (
                                <button
                                  key={t.id}
                                  className={`chip ${filters.tagIds.includes(t.id) ? "chosen" : ""}`}
                                  aria-pressed={filters.tagIds.includes(t.id)}
                                  onClick={() =>
                                    updateFilters({
                                      tagIds: filters.tagIds.includes(t.id)
                                        ? filters.tagIds.filter(
                                            (id) => id !== t.id,
                                          )
                                        : [...filters.tagIds, t.id],
                                    })
                                  }
                                >
                                  {t.name}
                                </button>
                              ))}
                            {!data.tags.some((t) => t.group === group) && (
                              <span className="tiny muted">去标签管理添加</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="filter-options">
                      <label className="budget">
                        人均 ≤ <span>¥</span>
                        <input
                          type="number"
                          aria-label="人均预算上限"
                          min="0"
                          max="1000000"
                          placeholder="不限"
                          value={filters.budget ?? ""}
                          onChange={(e) =>
                            updateFilters({
                              budget:
                                e.target.value === ""
                                  ? null
                                  : Math.max(0, Number(e.target.value)),
                            })
                          }
                        />
                      </label>
                      <label className="check-label">
                        <input
                          type="checkbox"
                          checked={filters.favorites}
                          onChange={(e) =>
                            updateFilters({ favorites: e.target.checked })
                          }
                        />
                        <Heart size={14} />
                        只看收藏
                      </label>
                    </div>
                    {filters.budget !== null && (
                      <p className="tiny muted">已排除未填写人均价格的店铺。</p>
                    )}
                    <div className="candidate-header">
                      <span>
                        候选店铺 <b>{filtered.length}</b>
                      </span>
                      <button
                        className="text-button"
                        onClick={() => {
                          setSelected(
                            selected.length === filtered.length
                              ? []
                              : filtered.map((r) => r.id),
                          );
                          clearDraw();
                        }}
                      >
                        {selected.length === filtered.length && filtered.length
                          ? "取消全选"
                          : "全选"}
                      </button>
                    </div>
                    <div className="candidate-list">
                      {filtered.map((r) => {
                        const eligible = pool.some((p) => p.id === r.id);
                        const probability = slices.find(
                          (s) => s.restaurant.id === r.id,
                        )?.probability;
                        return (
                          <label
                            className={`candidate ${selected.includes(r.id) ? "selected" : ""}`}
                            key={r.id}
                          >
                            <input
                              type="checkbox"
                              checked={selected.includes(r.id)}
                              onChange={() => {
                                setSelected((v) =>
                                  v.includes(r.id)
                                    ? v.filter((id) => id !== r.id)
                                    : [...v, r.id],
                                );
                                setResult(null);
                                setScanItems(null);
                              }}
                            />
                            <span className="restaurant-avatar">
                              {String(
                                data.restaurants.findIndex(
                                  (x) => x.id === r.id,
                                ) + 1,
                              ).padStart(2, "0")}
                            </span>
                            <span className="candidate-info">
                              <b>{r.name}</b>
                              <small>
                                {data.tags
                                  .filter((t) => r.tagIds.includes(t.id))
                                  .map((t) => t.name)
                                  .join(" · ") || "暂未添加标签"}
                              </small>
                            </span>
                            <span className="candidate-meta">
                              {r.price === null ? "待填价格" : `¥${r.price}/人`}
                              <small>
                                {selected.includes(r.id) && !eligible
                                  ? "近期吃过"
                                  : probability
                                    ? `${(probability * 100).toFixed(1)}%`
                                    : "未参与"}
                              </small>
                            </span>
                          </label>
                        );
                      })}
                      {!filtered.length && (
                        <Empty
                          title={
                            data.restaurants.length
                              ? "暂时没有符合的店铺"
                              : "候选档案为空"
                          }
                          description={
                            data.restaurants.length
                              ? "调整标签、预算或名称条件。"
                              : "添加常去的店铺，或载入虚构示例以体验流程。"
                          }
                        >
                          {!data.restaurants.length && (
                            <div className="empty-actions">
                              <button
                                className="primary"
                                onClick={() => setEditor("new")}
                              >
                                <Plus size={15} />
                                添加店铺
                              </button>
                              <button
                                onClick={() =>
                                  void commit(
                                    sampleData(),
                                    "已载入虚构示例，可随时编辑或删除",
                                  )
                                }
                              >
                                试试示例
                              </button>
                            </div>
                          )}
                        </Empty>
                      )}
                    </div>
                  </fieldset>
                  <div className="candidate-footer">
                    <span>
                      <b>{selected.length}</b> 家已勾选 · <b>{pool.length}</b>{" "}
                      家可抽选
                    </span>
                    <button
                      className="text-button"
                      disabled={scanning}
                      onClick={() => setEditor("new")}
                    >
                      <Plus size={15} />
                      添加店铺
                    </button>
                  </div>
                </section>
                <section className="panel draw-panel">
                  <div className="panel-title">
                    <div>
                      <span className="step">02</span>
                      <h2>推荐结果</h2>
                    </div>
                    <span className="pill">
                      {data.settings.weighted ? "偏好加权" : "公平随机"}
                    </span>
                  </div>
                  <fieldset
                    disabled={scanning}
                    className="draw-options plain-fieldset"
                  >
                    <label className="switch-label">
                      <input
                        type="checkbox"
                        role="switch"
                        checked={data.settings.weighted}
                        onChange={(e) => {
                          clearDraw();
                          void commit({
                            ...data,
                            settings: {
                              ...data.settings,
                              weighted: e.target.checked,
                            },
                          });
                        }}
                      />
                      <span />
                      偏好权重
                    </label>
                    <label className="switch-label">
                      <input
                        type="checkbox"
                        role="switch"
                        checked={data.settings.avoidRecent}
                        onChange={(e) => {
                          clearDraw();
                          void commit({
                            ...data,
                            settings: {
                              ...data.settings,
                              avoidRecent: e.target.checked,
                            },
                          });
                        }}
                      />
                      <span />
                      避开最近 {data.settings.recentCount} 餐
                    </label>
                  </fieldset>
                  <TargetScanner
                    items={scanItems || slices}
                    scanning={scanning}
                    result={result?.restaurant || null}
                    confirmed={confirmed}
                    tags={data.tags}
                  />
                  <div className="draw-actions">
                    {scanning ? (
                      <button className="primary big" onClick={finish}>
                        跳过动画
                      </button>
                    ) : result ? (
                      <>
                        <button
                          className="primary big"
                          disabled={confirmed}
                          onClick={async () => {
                            if (
                              await commit(
                                recordMeal(
                                  data,
                                  result.restaurant,
                                  "draw",
                                  new Date().toISOString(),
                                  result.drawId,
                                ),
                                "已记录这一餐",
                              )
                            )
                              setAllowRepeat(false);
                          }}
                        >
                          <Check size={18} />
                          {confirmed ? "已确认用餐" : "确认用餐"}
                        </button>
                        <button
                          className="secondary-draw"
                          disabled={!pool.length}
                          onClick={scan}
                        >
                          <RotateCcw size={17} />
                          重新扫描
                        </button>
                      </>
                    ) : (
                      <button
                        className="primary big"
                        disabled={!pool.length}
                        onClick={scan}
                      >
                        <Crosshair size={18} />
                        锁定推荐
                        <ArrowRight size={16} />
                      </button>
                    )}
                  </div>
                  {!pool.length &&
                    picked.length > 0 &&
                    data.settings.avoidRecent &&
                    !allowRepeat && (
                      <div className="repeat-warning">
                        候选店铺最近都吃过了。
                        <button
                          className="text-button"
                          onClick={() => {
                            setAllowRepeat(true);
                            setScanItems(null);
                          }}
                        >
                          本次允许重复
                        </button>
                      </div>
                    )}
                  {allowRepeat && (
                    <p className="tiny muted">
                      本次已允许近期吃过的店铺参与，确认后恢复排除。
                    </p>
                  )}
                  <div className="draw-footnote">
                    <ShieldCheck size={14} />
                    {data.settings.weighted
                      ? "概率按 1–5 偏好权重分配"
                      : "公平随机 / 每家候选机会相同"}
                  </div>
                </section>
              </div>
            )}

            {page === "restaurants" && (
              <>
                <div className="collection-toolbar">
                  <div className="search-box">
                    <Search size={17} />
                    <input
                      placeholder="搜索你的店铺"
                      aria-label="搜索我的店铺"
                      value={listSearch}
                      onChange={(e) => setListSearch(e.target.value)}
                    />
                  </div>
                  <span className="muted">
                    共 {data.restaurants.length} 家 ·{" "}
                    {data.restaurants.filter((r) => r.enabled).length}{" "}
                    家参与抽选
                  </span>
                </div>
                <div className="restaurant-grid">
                  {data.restaurants
                    .filter((r) =>
                      r.name.toLowerCase().includes(listSearch.toLowerCase()),
                    )
                    .map((r) => (
                      <article
                        className={`restaurant-card ${!r.enabled ? "paused" : ""}`}
                        key={r.id}
                      >
                        <div className="card-top">
                          <span className="restaurant-avatar large">
                            {dossierId(r).slice(0, 2)}
                          </span>
                          <span className="card-ref">REF. {dossierId(r)}</span>
                          <button
                            className={`icon-button ${r.favorite ? "favorited" : ""}`}
                            aria-label={`${r.favorite ? "取消收藏" : "收藏"} ${r.name}`}
                            onClick={() =>
                              void commit({
                                ...data,
                                restaurants: data.restaurants.map((x) =>
                                  x.id === r.id
                                    ? {
                                        ...x,
                                        favorite: !x.favorite,
                                        updatedAt: new Date().toISOString(),
                                      }
                                    : x,
                                ),
                              })
                            }
                          >
                            <Heart
                              size={19}
                              fill={r.favorite ? "currentColor" : "none"}
                            />
                          </button>
                        </div>
                        <h3>{r.name}</h3>
                        <div className="card-price">
                          {r.price === null ? (
                            "人均待补充"
                          ) : (
                            <>
                              ¥<strong>{r.price}</strong>
                              <span>/ 人</span>
                            </>
                          )}
                          <span className="weight">
                            偏好 {"●".repeat(r.weight)}
                            {"○".repeat(5 - r.weight)}
                          </span>
                        </div>
                        <div className="chips card-tags">
                          {data.tags
                            .filter((t) => r.tagIds.includes(t.id))
                            .map((t) => (
                              <span className="chip" key={t.id}>
                                {t.name}
                              </span>
                            ))}
                        </div>
                        <p className="card-notes">
                          {r.notes || "暂无店铺备注。"}
                        </p>
                        {r.address && (
                          <p className="address">
                            <MapPin size={13} />
                            {r.address}
                          </p>
                        )}
                        <div className="card-actions">
                          <label className="check-label">
                            <input
                              type="checkbox"
                              checked={r.enabled}
                              onChange={(e) =>
                                void commit({
                                  ...data,
                                  restaurants: data.restaurants.map((x) =>
                                    x.id === r.id
                                      ? {
                                          ...x,
                                          enabled: e.target.checked,
                                          updatedAt: new Date().toISOString(),
                                        }
                                      : x,
                                  ),
                                })
                              }
                            />
                            {r.enabled ? "参与抽选" : "已暂停"}
                          </label>
                          <div>
                            {r.url && (
                              <button
                                className="icon-button"
                                aria-label={`打开 ${r.name} 的链接`}
                                onClick={() =>
                                  void apiAction(() =>
                                    window.desktop.openExternal(r.url),
                                  )
                                }
                              >
                                <ArrowUpRight size={17} />
                              </button>
                            )}
                            <button
                              className="icon-button"
                              aria-label={`编辑 ${r.name}`}
                              onClick={() => setEditor(r)}
                            >
                              <Pencil size={16} />
                            </button>
                            <button
                              className="icon-button danger"
                              aria-label={`删除 ${r.name}`}
                              onClick={() =>
                                setConfirm({
                                  title: "删除这家店铺？",
                                  text: `“${r.name}”将从清单移除，饮食历史仍会保留。`,
                                  action: async () => {
                                    if (
                                      await commit(
                                        {
                                          ...data,
                                          restaurants: data.restaurants.filter(
                                            (x) => x.id !== r.id,
                                          ),
                                        },
                                        "店铺已删除",
                                      )
                                    )
                                      setConfirm(null);
                                  },
                                })
                              }
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                </div>
                {!data.restaurants.length && (
                  <Empty
                    title="建立店铺档案"
                    description="添加店铺信息、用餐标签与个人偏好。"
                  >
                    <button
                      className="primary"
                      onClick={() => setEditor("new")}
                    >
                      <Plus size={16} />
                      添加第一家店铺
                    </button>
                  </Empty>
                )}
                {data.restaurants.length > 0 &&
                  !data.restaurants.some((r) =>
                    r.name.toLowerCase().includes(listSearch.toLowerCase()),
                  ) && (
                    <Empty
                      title="没有搜到这家店"
                      description="换个关键词试试看。"
                    />
                  )}
              </>
            )}

            {page === "history" && (
              <section className="panel history-panel">
                <div className="panel-title">
                  <div>
                    <History size={19} />
                    <h2>用餐记录</h2>
                  </div>
                  <span className="muted">共 {data.history.length} 餐</span>
                </div>
                {[...data.history]
                  .sort((a, b) => Date.parse(b.eatenAt) - Date.parse(a.eatenAt))
                  .map((h) => (
                    <div className="history-row" key={h.id}>
                      <div className="history-dot">
                        <Utensils size={18} />
                      </div>
                      <div>
                        <h3>{h.name}</h3>
                        <small className="muted">
                          {formatDate(h.eatenAt)} ·{" "}
                          {h.source === "draw" ? "扫描推荐" : "手动补记"}
                        </small>
                      </div>
                      <button
                        className="icon-button danger"
                        aria-label={`删除历史 ${h.name}`}
                        onClick={() =>
                          setConfirm({
                            title: "删除这条饮食记录？",
                            text: "删除后，这一餐不再用于近期重复排除。",
                            action: async () => {
                              if (
                                await commit(
                                  {
                                    ...data,
                                    history: data.history.filter(
                                      (x) => x.id !== h.id,
                                    ),
                                  },
                                  "记录已删除",
                                )
                              )
                                setConfirm(null);
                            },
                          })
                        }
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  ))}
                {!data.history.length && (
                  <Empty
                    title="暂无确认记录"
                    description="在任务台点击“确认用餐”，或手动补记一餐。"
                  />
                )}
              </section>
            )}

            {page === "tags" && (
              <div className="tags-layout">
                <section className="panel">
                  <div className="panel-title">
                    <div>
                      <Tags size={19} />
                      <h2>我的标签</h2>
                    </div>
                    <span className="muted">{data.tags.length} 个</span>
                  </div>
                  {data.groups.map((group) => (
                    <div className="tag-section" key={group}>
                      <h3>{group}</h3>
                      {data.tags
                        .filter((t) => t.group === group)
                        .map((t) => (
                          <div className="tag-row" key={t.id}>
                            <span>{t.name}</span>
                            <small>
                              {
                                data.restaurants.filter((r) =>
                                  r.tagIds.includes(t.id),
                                ).length
                              }{" "}
                              家店铺
                            </small>
                            <button
                              className="icon-button"
                              aria-label={`重命名标签 ${t.name}`}
                              onClick={() => setTagForm({ ...t })}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              className="icon-button danger"
                              aria-label={`删除标签 ${t.name}`}
                              onClick={() =>
                                setConfirm({
                                  title: "删除这个标签？",
                                  text: `将解除“${t.name}”与所有店铺的关联，店铺本身会保留。`,
                                  action: async () => {
                                    const next = removeTag(data, t.id);
                                    if (await commit(next, "标签已删除")) {
                                      setFilters((f) => ({
                                        ...f,
                                        tagIds: f.tagIds.filter(
                                          (id) => id !== t.id,
                                        ),
                                      }));
                                      if (tagForm.id === t.id)
                                        setTagForm({
                                          name: "",
                                          group: tagForm.group,
                                        });
                                      setConfirm(null);
                                    }
                                  },
                                })
                              }
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        ))}
                      {!data.tags.some((t) => t.group === group) && (
                        <p className="muted tiny">这一组还没有标签</p>
                      )}
                    </div>
                  ))}
                </section>
                <section className="panel tag-editor">
                  <h2>{tagForm.id ? "编辑标签" : "添加一个标签"}</h2>
                  <p className="muted">新增筛选条件，或调整现有标签。</p>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (tagGroupEditing) return;
                      try {
                        const next = saveTag(data, tagForm);
                        if (
                          next.data === data ||
                          (await commit(next.data, "标签已保存"))
                        )
                          setTagForm({ name: "", group: tagForm.group });
                      } catch (e) {
                        setError(errorText(e));
                      }
                    }}
                  >
                    <label className="form-label">
                      标签名称
                      <input
                        required
                        maxLength={40}
                        value={tagForm.name}
                        placeholder="例如：适合独食、周末营业"
                        onChange={(e) =>
                          setTagForm((f) => ({ ...f, name: e.target.value }))
                        }
                      />
                    </label>
                    <GroupField
                      groups={data.groups}
                      value={tagForm.group}
                      saving={saving}
                      onChange={(group) => setTagForm((f) => ({ ...f, group }))}
                      onAddGroup={onAddGroup}
                      onRenameGroup={onRenameGroup}
                      onEditingChange={setTagGroupEditing}
                    />
                    <div className="button-row">
                      <button
                        className="primary"
                        type="submit"
                        disabled={tagGroupEditing}
                      >
                        <Plus size={16} />
                        {tagForm.id ? "保存修改" : "添加标签"}
                      </button>
                      {tagForm.id && (
                        <button
                          type="button"
                          onClick={() =>
                            setTagForm({ name: "", group: tagForm.group })
                          }
                        >
                          取消编辑
                        </button>
                      )}
                    </div>
                  </form>
                  <div className="tip">
                    <b>筛选小提示</b>
                    <p>
                      同组内选多个标签，满足任意一个即可；跨组选择时，需要同时满足。
                    </p>
                    <p>例如：外卖 +（湘菜或江西菜）。</p>
                  </div>
                </section>
              </div>
            )}

            {page === "settings" && (
              <div className="settings-stack">
                <section className="panel settings-panel">
                  <h2>
                    <Shuffle size={20} />
                    抽选偏好
                  </h2>
                  <SettingRow
                    title="默认使用偏好权重"
                    text="关闭时各候选等概率；开启时按店铺的 1–5 权重分配。"
                  >
                    <input
                      type="checkbox"
                      role="switch"
                      aria-label="默认使用偏好权重"
                      checked={data.settings.weighted}
                      onChange={(e) => {
                        clearDraw();
                        void commit({
                          ...data,
                          settings: {
                            ...data.settings,
                            weighted: e.target.checked,
                          },
                        });
                      }}
                    />
                  </SettingRow>
                  <SettingRow
                    title="避开近期吃过的店"
                    text="只依据已确认或补记的记录；没有可选店铺时会提示你。"
                  >
                    <input
                      type="checkbox"
                      role="switch"
                      aria-label="避开近期吃过的店"
                      checked={data.settings.avoidRecent}
                      onChange={(e) => {
                        clearDraw();
                        void commit({
                          ...data,
                          settings: {
                            ...data.settings,
                            avoidRecent: e.target.checked,
                          },
                        });
                      }}
                    />
                  </SettingRow>
                  <SettingRow
                    title="近期范围"
                    text="按最近几次记录排除，不按自然天计算。"
                  >
                    <select
                      aria-label="近期范围"
                      value={data.settings.recentCount}
                      onChange={(e) => {
                        clearDraw();
                        void commit({
                          ...data,
                          settings: {
                            ...data.settings,
                            recentCount: Number(e.target.value),
                          },
                        });
                      }}
                    >
                      {Array.from({ length: 10 }, (_, i) => (
                        <option key={i + 1} value={i + 1}>
                          最近 {i + 1} 餐
                        </option>
                      ))}
                    </select>
                  </SettingRow>
                  <SettingRow
                    title="减少动画"
                    text="直接显示结果；也会尊重系统的减少动画设置。"
                  >
                    <input
                      type="checkbox"
                      role="switch"
                      aria-label="减少动画"
                      checked={data.settings.reducedMotion}
                      onChange={(e) =>
                        void commit({
                          ...data,
                          settings: {
                            ...data.settings,
                            reducedMotion: e.target.checked,
                          },
                        })
                      }
                    />
                  </SettingRow>
                </section>
                <section className="panel settings-panel">
                  <h2>
                    <ShieldCheck size={20} />
                    数据与备份
                  </h2>
                  <p className="muted">
                    店铺、标签、饮食历史和设置均保存在本机。备份可以用于换电脑或恢复数据。
                  </p>
                  <div className="backup-buttons">
                    <button
                      onClick={async () => {
                        if (
                          await apiAction(() => window.desktop.exportBackup())
                        )
                          setNotice("完整备份已导出");
                      }}
                    >
                      <Download size={18} />
                      导出完整备份
                    </button>
                    <button onClick={() => void previewImport()}>
                      <Upload size={18} />
                      导入 JSON 备份
                    </button>
                    <button onClick={restore}>
                      <RotateCcw size={17} />
                      恢复自动备份
                    </button>
                  </div>
                  <div className="data-path">
                    <small>本地数据位置</small>
                    <code>{dataPath}</code>
                  </div>
                  <p className="tiny muted">
                    安装版与免安装版共用此位置。免安装表示无需安装，不表示数据存放在
                    EXE 旁边。
                  </p>
                </section>
                <section className="panel about-panel">
                  <div className="brand-mark">
                    <Utensils size={22} />
                  </div>
                  <div>
                    <h3>
                      今天吃啥 <span>v{version}</span>
                    </h3>
                    <p>MEAL OPS / MIT 开源 / 本地优先</p>
                  </div>
                </section>
              </div>
            )}
          </fieldset>
          <footer className="page-footer">
            <span>
              MEAL OPS <span className="footer-divider">/</span> LOCAL
              OPERATIONS TERMINAL
            </span>
            <span>{saving ? "正在保存…" : "所有档案均保存在本机"}</span>
          </footer>
        </div>
      </main>
      {editor && (
        <RestaurantEditor
          restaurant={editor === "new" ? null : editor}
          data={data}
          saving={saving}
          onClose={closeEditor}
          onCreateTag={onCreateTag}
          onAddGroup={onAddGroup}
          onRenameGroup={onRenameGroup}
          onSave={async (r) => {
            const same = data.restaurants.some(
              (x) => x.id !== r.id && x.name === r.name,
            );
            const next = {
              ...data,
              restaurants:
                editor === "new"
                  ? [...data.restaurants, r]
                  : data.restaurants.map((x) => (x.id === r.id ? r : x)),
            };
            if (same) {
              setConfirm({
                title: "清单里已有同名店铺",
                text: "可能是不同分店。仍然保存这个店铺吗？",
                action: async () => {
                  if (await commit(next, "店铺已保存")) {
                    setConfirm(null);
                    setEditor(null);
                  }
                },
              });
            } else if (await commit(next, "店铺已保存")) setEditor(null);
          }}
        />
      )}
      {manual && (
        <ManualMeal
          data={data}
          saving={saving}
          onClose={closeManual}
          onSave={async (r, date) => {
            if (
              await commit(recordMeal(data, r, "manual", date), "这一餐已补记")
            )
              setManual(false);
          }}
        />
      )}
      {importDialog}
      {confirmDialog}
    </div>
  );
}

function SettingRow({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <div className="setting-row">
      <div>
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
      {children}
    </div>
  );
}

function RestaurantEditor({
  restaurant,
  data,
  saving,
  onClose,
  onSave,
  onCreateTag,
  onAddGroup,
  onRenameGroup,
}: GroupActions & {
  onCreateTag(name: string, group: string): Promise<Tag | null>;
  restaurant: Restaurant | null;
  data: AppData;
  saving: boolean;
  onClose: () => void;
  onSave: (r: Restaurant) => Promise<void>;
}) {
  const [tagDialog, setTagDialog] = useState(false);
  const closeTagDialog = useCallback(() => setTagDialog(false), []);
  const [name, setName] = useState(restaurant?.name || "");
  const [price, setPrice] = useState(restaurant?.price?.toString() || "");
  const [address, setAddress] = useState(restaurant?.address || "");
  const [url, setUrl] = useState(restaurant?.url || "");
  const [notes, setNotes] = useState(restaurant?.notes || "");
  const [ids, setIds] = useState(restaurant?.tagIds || []);
  const [weight, setWeight] = useState(restaurant?.weight || 1);
  const [favorite, setFavorite] = useState(restaurant?.favorite || false);
  const [enabled, setEnabled] = useState(restaurant?.enabled ?? true);
  const [err, setErr] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErr("请填写店铺名称");
      return;
    }
    if (url.trim() && !isSafeUrl(url.trim())) {
      setErr("请填写完整的 HTTP/HTTPS 链接");
      return;
    }
    const stamp = new Date().toISOString();
    await onSave({
      id: restaurant?.id || newId(),
      name: name.trim(),
      price: price === "" ? null : Number(price),
      address: address.trim(),
      url: url.trim(),
      notes: notes.trim(),
      tagIds: ids,
      weight,
      favorite,
      enabled,
      createdAt: restaurant?.createdAt || stamp,
      updatedAt: stamp,
    });
  };
  return (
    <>
      <Modal
        title={restaurant ? "编辑店铺" : "添加店铺档案"}
        onClose={onClose}
        wide
      >
        <form onSubmit={submit}>
          <fieldset className="plain-fieldset" disabled={saving}>
            <div className="form-grid">
              <label className="form-label">
                店铺名称 <span>*</span>
                <input
                  autoFocus
                  required
                  maxLength={100}
                  placeholder="例如：楼下的湘菜馆"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="form-label">
                人均价格（元，可不填）
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="1000000"
                  placeholder="例如：35"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </label>
            </div>
            <div className="store-tag-heading">
              <span>店铺标签</span>
              <button type="button" onClick={() => setTagDialog(true)}>
                <Plus size={14} />
                添加标签
              </button>
            </div>
            {data.groups.map((g) => (
              <div className="form-tag-group" key={g}>
                <label>{g}</label>
                <div className="chips">
                  {data.tags
                    .filter((t) => t.group === g)
                    .map((t) => (
                      <button
                        type="button"
                        className={`chip ${ids.includes(t.id) ? "chosen" : ""}`}
                        key={t.id}
                        aria-pressed={ids.includes(t.id)}
                        onClick={() =>
                          setIds((v) =>
                            v.includes(t.id)
                              ? v.filter((id) => id !== t.id)
                              : [...v, t.id],
                          )
                        }
                      >
                        {t.name}
                      </button>
                    ))}
                  {!data.tags.some((t) => t.group === g) && (
                    <span className="tiny muted">可通过上方按钮添加标签</span>
                  )}
                </div>
              </div>
            ))}
            <label className="form-label">
              地址
              <input
                maxLength={500}
                placeholder="可选，记下位置或分店"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </label>
            <label className="form-label">
              店铺 / 点餐链接
              <input
                maxLength={2000}
                placeholder="https://…（可选）"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </label>
            <label className="form-label">
              备注
              <textarea
                maxLength={5000}
                rows={3}
                placeholder="记录招牌菜、忌口或营业时间"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            <div className="form-bottom">
              <label className="form-label">
                偏好权重
                <select
                  value={weight}
                  onChange={(e) => setWeight(Number(e.target.value))}
                >
                  {[1, 2, 3, 4, 5].map((i) => (
                    <option key={i} value={i}>
                      {i} ·{" "}
                      {
                        [
                          "基础",
                          "较低偏好",
                          "中等偏好",
                          "较高偏好",
                          "最高偏好",
                        ][i - 1]
                      }
                    </option>
                  ))}
                </select>
              </label>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={favorite}
                  onChange={(e) => setFavorite(e.target.checked)}
                />
                收藏这家店
              </label>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
                参与抽选
              </label>
            </div>
            {err && (
              <p role="alert" className="form-error">
                {err}
              </p>
            )}
            <div className="modal-actions">
              <button type="button" onClick={onClose}>
                取消
              </button>
              <button className="primary" type="submit">
                {saving ? "正在保存…" : "保存店铺"}
              </button>
            </div>
          </fieldset>
        </form>
      </Modal>
      {tagDialog && (
        <TagDialog
          groups={data.groups}
          saving={saving}
          onClose={closeTagDialog}
          onAddGroup={onAddGroup}
          onRenameGroup={onRenameGroup}
          onCreateTag={async (name, group) => {
            const tag = await onCreateTag(name, group);
            if (tag)
              setIds((ids) => (ids.includes(tag.id) ? ids : [...ids, tag.id]));
            return tag;
          }}
        />
      )}
    </>
  );
}
function ManualMeal({
  data,
  saving,
  onClose,
  onSave,
}: {
  data: AppData;
  saving: boolean;
  onClose: () => void;
  onSave: (r: Restaurant, date: string) => Promise<void>;
}) {
  const [id, setId] = useState(data.restaurants[0]?.id || "");
  const [time, setTime] = useState(localNow);
  const [err, setErr] = useState("");
  return (
    <Modal title="补记一餐" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const d = new Date(time);
          if (
            !Number.isFinite(d.getTime()) ||
            d.getTime() > Date.now() + 60000
          ) {
            setErr("请选择有效的过去时间");
            return;
          }
          const r = data.restaurants.find((r) => r.id === id);
          if (r) await onSave(r, d.toISOString());
        }}
      >
        <fieldset className="plain-fieldset" disabled={saving}>
          <label className="form-label">
            吃的是哪家？
            <select value={id} onChange={(e) => setId(e.target.value)}>
              {data.restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label className="form-label">
            用餐时间
            <input
              required
              type="datetime-local"
              value={time}
              max={localNow()}
              onChange={(e) => setTime(e.target.value)}
            />
          </label>
          {err && (
            <p className="form-error" role="alert">
              {err}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="primary">
              记下这一餐
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
