import { useEffect, useRef, useState, type ReactNode } from "react";
import { X, Crosshair } from "lucide-react";
import type { Segment } from "./core/domain";
import type { Restaurant, Tag } from "./core/types";

export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const old = document.activeElement as HTMLElement | null;
    const focusable = () =>
      Array.from(
        ref.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
        ) || [],
      );
    (
      ref.current?.querySelector<HTMLElement>("[data-autofocus]") ||
      focusable()[0]
    )?.focus();
    const listener = (e: KeyboardEvent) => {
      const modals = document.querySelectorAll('[role="dialog"]');
      if (modals[modals.length - 1] !== ref.current) return;
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const all = focusable();
        if (!all.length) return;
        const first = all[0],
          last = all[all.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", listener);
    return () => {
      document.removeEventListener("keydown", listener);
      old?.focus();
    };
  }, [onClose]);
  return (
    <div className="overlay">
      <div
        ref={ref}
        className={`modal ${wide ? "wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <button
            className="icon-button"
            aria-label="关闭弹窗"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
export const dossierId = (restaurant: Restaurant) =>
  restaurant.id.replaceAll("-", "").slice(0, 6).toUpperCase();

export function TargetScanner({
  items,
  scanning,
  result,
  confirmed,
  tags,
}: {
  items: Segment[];
  scanning: boolean;
  result: Restaurant | null;
  confirmed: boolean;
  tags: Tag[];
}) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    setFrame(0);
    if (!scanning) return;
    const timer = setInterval(() => setFrame((v) => v + 1), 160);
    return () => clearInterval(timer);
  }, [scanning]);
  const preview =
    scanning && items.length ? items[frame % items.length].restaurant : null;
  const state = scanning
    ? "scanning"
    : result
      ? confirmed
        ? "confirmed"
        : "locked"
      : "idle";
  const status = {
    scanning: "检索中",
    confirmed: "已确认",
    locked: "已锁定",
    idle: "待命",
  }[state];
  const probability = result
    ? items.find((s) => s.restaurant.id === result.id)?.probability
    : undefined;
  return (
    <div
      className={`target-scanner ${scanning ? "is-scanning" : ""} ${result ? "is-locked" : ""}`}
      data-testid="target-scanner"
      data-state={state}
    >
      <div className="scanner-topline">
        <span>
          <i />
          {status}
        </span>
        <span>{result ? `REF. ${dossierId(result)}` : "NO ASSIGNMENT"}</span>
      </div>
      <div className="assignment-field">
        <div className="assignment-label">
          {result ? "ASSIGNMENT" : "SELECTION"}
        </div>
        <div className="assignment-title" aria-live="polite">
          {result ? (
            <h3 data-testid="locked-name" title={result.name}>
              {result.name}
            </h3>
          ) : (
            <>
              <span className="assignment-dash" aria-hidden="true">
                —
              </span>
              <h3>{scanning ? "正在检索" : "尚未指定"}</h3>
            </>
          )}
        </div>
        <div className="scan-preview" aria-hidden="true">
          {scanning ? (
            <>
              <span className="scan-cursor" />
              {preview?.name}
            </>
          ) : result ? (
            <span>
              {tags
                .filter((t) => result.tagIds.includes(t.id))
                .map((t) => t.name)
                .join(" / ") || "未分类"}
            </span>
          ) : (
            <span>筛选候选店铺后开始检索。</span>
          )}
        </div>
        <div className="assignment-meter" aria-hidden="true">
          <span />
        </div>
      </div>
      <div className="assignment-stats">
        <div>
          <small>候选店铺</small>
          <b>{String(items.length).padStart(2, "0")}</b>
        </div>
        <div>
          <small>抽中概率</small>
          <b>
            {probability === undefined
              ? "—"
              : `${(probability * 100).toFixed(1)}%`}
          </b>
        </div>
        <div>
          <small>人均价格</small>
          <b>{result?.price == null ? "—" : `¥${result.price}`}</b>
        </div>
      </div>
      <div className="assignment-detail">
        <div>
          <span>备注</span>
          <p title={result?.notes}>{result?.notes || "—"}</p>
        </div>
        <div>
          <span>地址</span>
          <p title={result?.address}>{result?.address || "—"}</p>
        </div>
      </div>
    </div>
  );
}
export function Empty({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Crosshair size={27} strokeWidth={1} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}
