import { useCallback, useEffect, useState } from "react";
import { Plus, Pencil } from "lucide-react";
import type { Tag } from "./core/types";
import { Modal } from "./components";

export interface GroupActions {
  onAddGroup(name: string): Promise<string | null>;
  onRenameGroup(previous: string, name: string): Promise<string | null>;
}

export function GroupField({
  groups,
  value,
  onChange,
  saving,
  onAddGroup,
  onRenameGroup,
  onEditingChange,
}: GroupActions & {
  groups: string[];
  value: string;
  onChange(value: string): void;
  saving: boolean;
  onEditingChange?(editing: boolean): void;
}) {
  const [mode, setMode] = useState<"add" | "rename" | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [previous, setPrevious] = useState("");
  useEffect(() => {
    onEditingChange?.(mode !== null);
    return () => onEditingChange?.(false);
  }, [mode, onEditingChange]);
  const begin = (next: "add" | "rename") => {
    setMode(next);
    setName(next === "rename" ? value : "");
    setPrevious(value);
    setError("");
  };
  const save = async () => {
    if (saving) return;
    setError("");
    try {
      const next =
        mode === "add"
          ? await onAddGroup(name)
          : await onRenameGroup(previous, name);
      if (next) {
        onChange(next);
        setMode(null);
        setName("");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "分组保存失败");
    }
  };
  return (
    <div className="group-field">
      <label className="form-label">
        所属分组
        <select
          value={value}
          disabled={saving || !!mode}
          onChange={(e) => onChange(e.target.value)}
        >
          {groups.map((group) => (
            <option key={group}>{group}</option>
          ))}
        </select>
      </label>
      <div className="group-tools">
        <button
          type="button"
          disabled={saving || !!mode}
          onClick={() => begin("add")}
        >
          <Plus size={13} />
          新增分组
        </button>
        <button
          type="button"
          disabled={saving || !!mode}
          onClick={() => begin("rename")}
        >
          <Pencil size={12} />
          重命名分组
        </button>
      </div>
      {mode && (
        <div className="group-inline-editor">
          <label className="form-label">
            {mode === "add" ? "新分组名称" : "分组新名称"}
            <input
              autoFocus
              data-autofocus
              maxLength={40}
              value={name}
              disabled={saving}
              placeholder="例如：距离、营业时段、适合场景"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  void save();
                }
              }}
            />
          </label>
          <div className="button-row">
            <button
              type="button"
              className="primary"
              disabled={saving}
              onClick={() => void save()}
            >
              保存分组
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setMode(null);
                setError("");
              }}
            >
              取消分组编辑
            </button>
          </div>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function TagDialog({
  groups,
  saving,
  onClose,
  onCreateTag,
  onAddGroup,
  onRenameGroup,
}: GroupActions & {
  groups: string[];
  saving: boolean;
  onClose(): void;
  onCreateTag(name: string, group: string): Promise<Tag | null>;
}) {
  const [name, setName] = useState("");
  const [group, setGroup] = useState(
    groups.includes("自定义") ? "自定义" : groups[0],
  );
  const [error, setError] = useState("");
  const [editingGroup, setEditingGroup] = useState(false);
  useEffect(() => {
    if (!groups.includes(group)) setGroup(groups[0]);
  }, [groups, group]);
  const close = useCallback(() => {
    if (!saving) onClose();
  }, [saving, onClose]);
  return (
    <Modal title="添加标签" onClose={close}>
      <p className="tag-dialog-description">
        新标签会保存在标签库，并自动勾选到当前店铺。
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (editingGroup) return;
          setError("");
          try {
            const tag = await onCreateTag(name, group);
            if (tag) onClose();
          } catch (e) {
            setError(e instanceof Error ? e.message : "标签保存失败");
          }
        }}
      >
        <fieldset className="plain-fieldset" disabled={saving}>
          <label className="form-label">
            标签名称
            <input
              required
              data-autofocus
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：步行可达、深夜营业"
            />
          </label>
          <GroupField
            groups={groups}
            value={group}
            onChange={setGroup}
            saving={saving}
            onAddGroup={onAddGroup}
            onRenameGroup={onRenameGroup}
            onEditingChange={setEditingGroup}
          />
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" onClick={close}>
              取消
            </button>
            <button type="submit" className="primary" disabled={editingGroup}>
              {saving ? "正在保存…" : "添加并选中"}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
