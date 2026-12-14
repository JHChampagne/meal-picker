import { promises as fs } from "node:fs";
import { constants } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { emptyData } from "../src/core/domain";
import { validateData } from "../src/core/validation";
import type { AppData } from "../src/core/types";

export class Store {
  readonly file: string;
  readonly backup: string;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(readonly dir: string) {
    this.file = path.join(dir, "data.json");
    this.backup = path.join(dir, "data.backup.json");
  }
  private async read(file: string) {
    const stat = await fs.stat(file);
    if (stat.size > 25 * 1024 * 1024) throw new Error("数据文件超过 25 MB");
    return validateData(JSON.parse(await fs.readFile(file, "utf8")));
  }
  async load(): Promise<AppData> {
    try {
      return await this.read(this.file);
    } catch (e: any) {
      if (e.code === "ENOENT") return emptyData();
      throw new Error(
        "本地数据无法读取。请恢复上一份备份，或导入你导出的备份；原文件会被保留。",
      );
    }
  }
  async readImport(file: string) {
    return this.read(file);
  }
  save(data: AppData, recovery = false): Promise<void> {
    const valid = validateData(data);
    const serialized = JSON.stringify(valid, null, 2);
    if (Buffer.byteLength(serialized, "utf8") > 25 * 1024 * 1024)
      throw new Error("数据超过 25 MB，请精简备注或历史后重试");
    const next = this.queue
      .catch(() => {})
      .then(async () => {
        await fs.mkdir(this.dir, { recursive: true });
        const temp = `${this.file}.${randomUUID()}.tmp`;
        let previous: AppData | undefined;
        try {
          previous = await this.read(this.file);
        } catch (e: any) {
          if (e.code !== "ENOENT") {
            if (!recovery)
              throw new Error("现有数据损坏，已停止保存。请先恢复或导入备份。");
            await fs.copyFile(
              this.file,
              path.join(this.dir, `data.corrupt-${Date.now()}.json`),
            );
          }
        }
        try {
          if (previous) {
            const original = JSON.parse(await fs.readFile(this.file, "utf8"));
            if (original.schemaVersion === 1) {
              try {
                await fs.copyFile(
                  this.file,
                  path.join(this.dir, "data.v1.backup.json"),
                  constants.COPYFILE_EXCL,
                );
              } catch (e: any) {
                if (e.code !== "EEXIST") throw e;
              }
            }
          }
          if (previous) {
            const backupTemp = `${this.backup}.${randomUUID()}.tmp`;
            await fs.writeFile(
              backupTemp,
              JSON.stringify(previous, null, 2),
              "utf8",
            );
            await fs.rename(backupTemp, this.backup);
          }
          const handle = await fs.open(temp, "w");
          try {
            await handle.writeFile(serialized, "utf8");
            await handle.sync();
          } finally {
            await handle.close();
          }
          await fs.rename(temp, this.file);
        } finally {
          await fs.rm(temp, { force: true }).catch(() => {});
        }
      });
    this.queue = next;
    return next;
  }
  async restore(): Promise<AppData> {
    let data: AppData;
    try {
      data = await this.read(this.backup);
    } catch {
      throw new Error("没有可用的自动备份。请尝试导入手动导出的 JSON 备份。");
    }
    await this.save(data, true);
    return data;
  }
}
