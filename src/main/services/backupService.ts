import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import AdmZip from "adm-zip";
import Database from "better-sqlite3";
import { app, dialog, type BrowserWindow } from "electron";
import { openDatabase, type AppPaths } from "../database/connection";
import { readLastBackupExport, writeLastBackupExport } from "./backupMetadata";

const requiredTables = ["empresa", "clientes", "recibos", "recibo_pagamentos"];

export class BackupService {
  constructor(
    private readonly paths: AppPaths,
    private readonly getDb: () => Database.Database,
    private readonly replaceDb: (db: Database.Database) => void,
  ) {
    fs.mkdirSync(this.paths.backups, { recursive: true });
    fs.mkdirSync(this.paths.pdfs, { recursive: true });
  }

  async export(window: BrowserWindow): Promise<string | null> {
    const result = await dialog.showSaveDialog(window, {
      title: "Exportar backup dPay",
      defaultPath: path.join(app.getPath("documents"), `dPay-backup-${this.timestamp()}.zip`),
      filters: [{ name: "Backup dPay", extensions: ["zip"] }],
    });
    if (result.canceled || !result.filePath) return null;

    const zip = new AdmZip();
    zip.addFile("database/dpay.db", await this.createDatabaseSnapshot());
    if (fs.existsSync(this.paths.media)) zip.addLocalFolder(this.paths.media, "media");
    if (fs.existsSync(this.paths.pdfs)) zip.addLocalFolder(this.paths.pdfs, "pdfs");
    zip.writeZip(result.filePath);
    writeLastBackupExport(path.join(this.paths.root, "backup-metadata.json"));
    return result.filePath;
  }

  getLastExport(): string | null {
    return readLastBackupExport(path.join(this.paths.root, "backup-metadata.json"));
  }

  async restore(window: BrowserWindow): Promise<boolean> {
    const result = await dialog.showOpenDialog(window, {
      title: "Restaurar backup dPay",
      properties: ["openFile"],
      filters: [{ name: "Backup dPay", extensions: ["zip"] }],
    });
    if (result.canceled || !result.filePaths[0]) return false;

    const staging = path.join(this.paths.root, `restore-${randomUUID()}`);
    let mediaReplacement: string | null = null;
    let pdfReplacement: string | null = null;
    fs.mkdirSync(staging, { recursive: true });
    try {
      const archive = new AdmZip(result.filePaths[0]);
      const entries = archive.getEntries();
      if (entries.length > 10_000) throw new Error("O backup contém itens demais.");
      let totalUncompressed = 0;
      for (const entry of entries) {
        const normalized = entry.entryName.replace(/\\/g, "/");
        if (
          normalized.startsWith("/") ||
          /^[A-Za-z]:/.test(normalized) ||
          normalized.split("/").includes("..")
        ) {
          throw new Error("O backup contém um caminho de arquivo inválido.");
        }
        totalUncompressed += entry.header.size;
        if (totalUncompressed > 500 * 1024 * 1024) {
          throw new Error("O backup excede o limite de 500 MB.");
        }
      }

      archive.extractAllTo(staging, true);
      const stagedDbPath = path.join(staging, "database", "dpay.db");
      this.validateDatabase(stagedDbPath);
      const stagedMedia = path.join(staging, "media");
      mediaReplacement = path.join(this.paths.root, `media-restore-${randomUUID()}`);
      fs.mkdirSync(mediaReplacement, { recursive: true });
      if (fs.existsSync(stagedMedia)) {
        fs.cpSync(stagedMedia, mediaReplacement, { recursive: true });
      }
      const stagedPdfs = path.join(staging, "pdfs");
      pdfReplacement = path.join(this.paths.root, `pdfs-restore-${randomUUID()}`);
      fs.mkdirSync(pdfReplacement, { recursive: true });
      if (fs.existsSync(stagedPdfs)) {
        fs.cpSync(stagedPdfs, pdfReplacement, { recursive: true });
      }

      const safetyBackup = path.join(
        this.paths.backups,
        `pre-restore-${this.timestamp()}.zip`,
      );
      const safeZip = new AdmZip();
      safeZip.addFile("database/dpay.db", await this.createDatabaseSnapshot());
      if (fs.existsSync(this.paths.media)) safeZip.addLocalFolder(this.paths.media, "media");
      if (fs.existsSync(this.paths.pdfs)) safeZip.addLocalFolder(this.paths.pdfs, "pdfs");
      safeZip.writeZip(safetyBackup);

      const oldDatabasePath = `${this.paths.database}.restore-old`;
      const oldMediaPath = `${this.paths.media}.restore-old`;
      const oldPdfsPath = `${this.paths.pdfs}.restore-old`;
      let liveDb = this.getDb();
      liveDb.pragma("wal_checkpoint(TRUNCATE)");
      liveDb.close();
      let databaseSwapped = false;
      let previousMediaMoved = false;
      let newMediaInstalled = false;
      let previousPdfsMoved = false;
      let newPdfsInstalled = false;
      try {
        if (fs.existsSync(oldDatabasePath)) fs.rmSync(oldDatabasePath);
        fs.renameSync(this.paths.database, oldDatabasePath);
        fs.renameSync(stagedDbPath, this.paths.database);
        databaseSwapped = true;
        if (fs.existsSync(oldMediaPath)) fs.rmSync(oldMediaPath, { recursive: true });
        if (fs.existsSync(this.paths.media)) {
          fs.renameSync(this.paths.media, oldMediaPath);
          previousMediaMoved = true;
        }
        fs.renameSync(mediaReplacement, this.paths.media);
        newMediaInstalled = true;
        if (fs.existsSync(oldPdfsPath)) fs.rmSync(oldPdfsPath, { recursive: true });
        if (fs.existsSync(this.paths.pdfs)) {
          fs.renameSync(this.paths.pdfs, oldPdfsPath);
          previousPdfsMoved = true;
        }
        fs.renameSync(pdfReplacement, this.paths.pdfs);
        newPdfsInstalled = true;
        liveDb = openDatabase(this.paths.database);
        this.replaceDb(liveDb);
      } catch (error) {
        if (liveDb.open) liveDb.close();
        if (newMediaInstalled && fs.existsSync(this.paths.media)) {
          fs.rmSync(this.paths.media, { recursive: true, force: true });
        }
        if (previousMediaMoved && fs.existsSync(oldMediaPath)) {
          fs.renameSync(oldMediaPath, this.paths.media);
        }
        if (newPdfsInstalled && fs.existsSync(this.paths.pdfs)) {
          fs.rmSync(this.paths.pdfs, { recursive: true, force: true });
        }
        if (previousPdfsMoved && fs.existsSync(oldPdfsPath)) {
          fs.renameSync(oldPdfsPath, this.paths.pdfs);
        }
        if (databaseSwapped && fs.existsSync(this.paths.database)) {
          fs.rmSync(this.paths.database);
          for (const suffix of ["-wal", "-shm"]) {
            const sidecar = `${this.paths.database}${suffix}`;
            if (fs.existsSync(sidecar)) fs.rmSync(sidecar);
          }
        }
        if (!fs.existsSync(this.paths.database) && fs.existsSync(oldDatabasePath)) {
          fs.renameSync(oldDatabasePath, this.paths.database);
        }
        const restoredDb = openDatabase(this.paths.database);
        this.replaceDb(restoredDb);
        throw error;
      }
      fs.rmSync(oldDatabasePath, { force: true });
      fs.rmSync(oldMediaPath, { recursive: true, force: true });
      fs.rmSync(oldPdfsPath, { recursive: true, force: true });
      return true;
    } finally {
      fs.rmSync(staging, { recursive: true, force: true });
      if (mediaReplacement && fs.existsSync(mediaReplacement)) {
        fs.rmSync(mediaReplacement, { recursive: true, force: true });
      }
      if (pdfReplacement && fs.existsSync(pdfReplacement)) {
        fs.rmSync(pdfReplacement, { recursive: true, force: true });
      }
    }
  }

  private async createDatabaseSnapshot(): Promise<Buffer> {
    const snapshotPath = path.join(this.paths.root, `snapshot-${randomUUID()}.db`);
    try {
      await this.getDb().backup(snapshotPath);
      return fs.readFileSync(snapshotPath);
    } finally {
      if (fs.existsSync(snapshotPath)) fs.rmSync(snapshotPath);
    }
  }

  private validateDatabase(filePath: string): void {
    if (!fs.existsSync(filePath)) throw new Error("O backup não contém o banco dPay.");
    const candidate = new Database(filePath, { readonly: true, fileMustExist: true });
    try {
      const integrity = candidate.pragma("integrity_check") as Array<{ integrity_check: string }>;
      if (integrity[0]?.integrity_check !== "ok") {
        throw new Error("O banco do backup não passou na verificação de integridade.");
      }
      const tables = candidate
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all() as Array<{ name: string }>;
      if (!requiredTables.every((table) => tables.some((row) => row.name === table))) {
        throw new Error("O arquivo selecionado não contém um banco dPay compatível.");
      }
    } finally {
      candidate.close();
    }
  }

  private timestamp(): string {
    return new Date().toISOString().replace(/[:.]/g, "-");
  }

}
