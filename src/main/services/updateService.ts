import fs from "node:fs";
import path from "node:path";
import { autoUpdater } from "electron-updater";
import type { BrowserWindow } from "electron";
import type { UpdateState } from "../../shared/types";

const checkIntervalMs = 6 * 60 * 60 * 1000;

export class UpdateService {
  private state: UpdateState = {
    status: "disabled",
    message: "Atualizações automáticas indisponíveis nesta execução.",
  };
  private checkTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly getWindow: () => BrowserWindow | null,
    private readonly isPackaged: boolean,
  ) {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.allowDowngrade = false;
    if (process.env.DPAY_UPDATE_CHANNEL) {
      autoUpdater.channel = process.env.DPAY_UPDATE_CHANNEL;
    }
    this.bindEvents();
  }

  start(): void {
    if (!this.isConfigured()) {
      this.publish({
        status: "disabled",
        message: "Atualizações automáticas serão ativadas quando houver um canal publicado.",
      });
      return;
    }
    this.checkTimer = setInterval(() => {
      void this.check();
    }, checkIntervalMs);
    this.checkTimer.unref();
    setTimeout(() => void this.check(), 12_000).unref();
  }

  stop(): void {
    if (this.checkTimer) clearInterval(this.checkTimer);
    this.checkTimer = null;
  }

  async check(): Promise<UpdateState> {
    if (!this.isConfigured()) {
      const state: UpdateState = {
        status: "disabled",
        message: "Atualizações disponíveis apenas em instalações com canal publicado.",
      };
      this.publish(state);
      return state;
    }

    this.publish({ status: "checking", message: "Verificando atualizações…" });
    try {
      await autoUpdater.checkForUpdates();
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "Erro desconhecido.";
      this.publish({
        status: "error",
        message: `Não foi possível verificar atualizações. Confira a conexão e tente mais tarde. (${reason})`,
      });
    }
    return this.state;
  }

  async download(): Promise<void> {
    if (this.state.status !== "available") {
      throw new Error("Não há atualização pronta para baixar.");
    }
    await autoUpdater.downloadUpdate();
  }

  install(): void {
    if (this.state.status !== "downloaded") {
      throw new Error("A atualização ainda não terminou de baixar.");
    }
    autoUpdater.quitAndInstall(false, true);
  }

  private isConfigured(): boolean {
    return (
      this.isPackaged &&
      process.platform === "win32" &&
      fs.existsSync(path.join(process.resourcesPath, "app-update.yml"))
    );
  }

  private bindEvents(): void {
    autoUpdater.on("checking-for-update", () => {
      this.publish({ status: "checking", message: "Verificando atualizações…" });
    });
    autoUpdater.on("update-available", (info) => {
      this.publish({
        status: "available",
        version: info.version,
        message: `A versão ${info.version} está disponível.`,
      });
    });
    autoUpdater.on("update-not-available", () => {
      this.publish({
        status: "disabled",
        message: "O dPay está atualizado.",
      });
    });
    autoUpdater.on("download-progress", (progress) => {
      const version = this.state.status === "available" || this.state.status === "downloading"
        ? this.state.version
        : "nova";
      this.publish({
        status: "downloading",
        version,
        percent: Math.round(progress.percent),
        message: "Baixando atualização…",
      });
    });
    autoUpdater.on("update-downloaded", (info) => {
      this.publish({
        status: "downloaded",
        version: info.version,
        message: "Atualização pronta. Reinicie o dPay para instalar.",
      });
    });
    autoUpdater.on("error", (cause) => {
      const reason = cause instanceof Error ? cause.message : "Erro desconhecido.";
      this.publish({
        status: "error",
        message: `Não foi possível concluir a atualização. Tente novamente mais tarde. (${reason})`,
      });
    });
  }

  private publish(state: UpdateState): void {
    this.state = state;
    const window = this.getWindow();
    if (window && !window.isDestroyed()) {
      window.webContents.send("updates:state", state);
    }
  }
}
