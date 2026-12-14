import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  net,
  protocol,
  shell,
  nativeTheme,
} from "electron";
import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { Store } from "./storage";
import { validateData, isSafeUrl } from "../src/core/validation";
import type { AppData } from "../src/core/types";

protocol.registerSchemesAsPrivileged([
  {
    scheme: "meal",
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
]);
if (!app.isPackaged && process.env.MEAL_PICKER_DATA_DIR)
  app.setPath("userData", path.resolve(process.env.MEAL_PICKER_DATA_DIR));
else app.setPath("userData", path.join(app.getPath("appData"), "MealPicker"));
const single = app.requestSingleInstanceLock();
if (!single) app.quit();
let win: BrowserWindow | null = null;
app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
const devUrl = !app.isPackaged ? process.env.VITE_DEV_SERVER_URL : undefined;
const store = new Store(app.getPath("userData"));
let pendingImport: { token: string; data: AppData } | null = null;

function handle(channel: string, fn: (...args: any[]) => unknown) {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      if (
        !win ||
        event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame
      )
        throw new Error("不允许的调用");
      const u = new URL(event.senderFrame.url);
      if (
        devUrl
          ? u.origin !== new URL(devUrl).origin
          : u.protocol !== "meal:" || u.host !== "app"
      )
        throw new Error("不允许的来源");
      return { ok: true, value: await fn(...args) };
    } catch (e) {
      return {
        ok: false,
        error: e instanceof Error ? e.message : "操作失败，请重试",
      };
    }
  });
}
if (single)
  app.whenReady().then(() => {
    nativeTheme.themeSource = "dark";
    app.setAppUserModelId("io.mealpicker.desktop");
    const root = path.join(app.getAppPath(), "dist");
    protocol.handle("meal", (request) => {
      const u = new URL(request.url);
      if (u.host !== "app") return new Response("Forbidden", { status: 403 });
      let relative: string;
      try {
        relative =
          decodeURIComponent(u.pathname).replace(/^\/+/, "") || "index.html";
      } catch {
        return new Response("Bad request", { status: 400 });
      }
      const target = path.resolve(root, relative);
      if (
        path.relative(root, target).startsWith("..") ||
        path.isAbsolute(path.relative(root, target))
      )
        return new Response("Forbidden", { status: 403 });
      return net.fetch(pathToFileURL(target).toString());
    });
    win = new BrowserWindow({
      width: 1360,
      height: 880,
      minWidth: 960,
      minHeight: 680,
      title: "今天吃啥",
      backgroundColor: "#0B0D0F",
      autoHideMenuBar: true,
      icon: path.join(app.getAppPath(), "assets/icon.ico"),
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e, url) => {
      if (url !== (devUrl || "meal://app/index.html")) e.preventDefault();
    });
    win.webContents.session.setPermissionRequestHandler(
      (_wc, _permission, callback) => callback(false),
    );
    handle("data:load", async () => ({
      data: await store.load(),
      recovered: false,
      dataPath: store.file,
    }));
    handle("data:save", async (data) => store.save(validateData(data)));
    handle("data:export", async () => {
      const data = await store.load();
      const result = await dialog.showSaveDialog(win!, {
        title: "导出完整备份",
        defaultPath: `今天吃啥-备份-${new Date().toISOString().slice(0, 10)}.json`,
        filters: [{ name: "JSON 备份", extensions: ["json"] }],
      });
      if (result.canceled || !result.filePath) return false;
      if (
        [store.file, store.backup]
          .map((p) => p.toLowerCase())
          .includes(path.resolve(result.filePath).toLowerCase())
      )
        throw new Error("请选择应用数据目录之外的备份位置");
      await fs.writeFile(
        result.filePath,
        JSON.stringify(data, null, 2),
        "utf8",
      );
      return true;
    });
    handle("data:preview", async () => {
      pendingImport = null;
      const result = await dialog.showOpenDialog(win!, {
        title: "选择要恢复的备份",
        properties: ["openFile"],
        filters: [{ name: "JSON 备份", extensions: ["json"] }],
      });
      if (result.canceled || !result.filePaths[0]) return null;
      const data = await store.readImport(result.filePaths[0]);
      const token = randomUUID();
      pendingImport = { data, token };
      return {
        token,
        restaurants: data.restaurants.length,
        tags: data.tags.length,
        history: data.history.length,
      };
    });
    handle("data:import", async (token) => {
      if (!pendingImport || pendingImport.token !== token)
        throw new Error("导入预览已过期，请重新选择文件");
      const data = pendingImport.data;
      await store.save(data, true);
      pendingImport = null;
      return data;
    });
    handle("data:restore", () => store.restore());
    handle("app:open", async (url) => {
      if (typeof url !== "string" || !isSafeUrl(url))
        throw new Error("仅支持 HTTP/HTTPS 链接");
      await shell.openExternal(url);
    });
    handle("app:version", () => app.getVersion());
    if (devUrl) void win.loadURL(devUrl);
    else void win.loadURL("meal://app/index.html");
  });
app.on("window-all-closed", () => app.quit());
