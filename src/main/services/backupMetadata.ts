import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

export function readLastBackupExport(metadataPath: string): string | null {
  if (!fs.existsSync(metadataPath)) return null;
  let value: unknown;
  try {
    value = JSON.parse(fs.readFileSync(metadataPath, "utf8"));
  } catch {
    throw new Error("O registro local do último backup está inválido.");
  }
  if (
    !value ||
    typeof value !== "object" ||
    !("lastExportedAt" in value) ||
    typeof value.lastExportedAt !== "string" ||
    !Number.isFinite(Date.parse(value.lastExportedAt))
  ) {
    throw new Error("O registro local do último backup está inválido.");
  }
  return value.lastExportedAt;
}

export function writeLastBackupExport(metadataPath: string, exportedAt = new Date()): void {
  fs.mkdirSync(path.dirname(metadataPath), { recursive: true });
  const temporaryPath = `${metadataPath}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(
      temporaryPath,
      JSON.stringify({ lastExportedAt: exportedAt.toISOString() }),
      { flag: "wx" },
    );
    fs.renameSync(temporaryPath, metadataPath);
  } finally {
    if (fs.existsSync(temporaryPath)) fs.rmSync(temporaryPath);
  }
}
