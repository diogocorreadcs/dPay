import fs from "node:fs";
import path from "node:path";
import type { AppPaths } from "../database/connection";

export function resolveGeneratedPdfPath(filePath: unknown, paths: AppPaths): string {
  if (typeof filePath !== "string" || filePath.length > 4096) {
    throw new Error("O caminho do PDF é inválido.");
  }
  const actualPath = realpathOrThrow(
    filePath,
    "Este PDF não está mais disponível. Gere uma nova cópia.",
  );
  const pdfRoot = realpathOrThrow(
    paths.pdfs,
    "A pasta de PDFs do dPay não está disponível. Gere uma nova cópia.",
  );
  const appRoot = realpathOrThrow(paths.root, "A pasta local do dPay não está disponível.");
  let isFile: boolean;
  try {
    isFile = fs.statSync(actualPath).isFile();
  } catch (cause) {
    if (isMissingPathError(cause)) {
      throw new Error("Este PDF não está mais disponível. Gere uma nova cópia.");
    }
    if (cause instanceof Error) throw new Error("Não foi possível validar o arquivo PDF.", { cause });
    throw new Error("Não foi possível validar o arquivo PDF.");
  }
  if (
    !isPathWithin(appRoot, pdfRoot) ||
    !isPathWithin(pdfRoot, actualPath) ||
    path.extname(actualPath).toLowerCase() !== ".pdf" ||
    !isFile
  ) {
    throw new Error("O arquivo selecionado não é um PDF gerado pelo dPay.");
  }
  return actualPath;
}

function realpathOrThrow(filePath: string, missingMessage: string): string {
  try {
    return fs.realpathSync(filePath);
  } catch (cause) {
    if (isMissingPathError(cause)) throw new Error(missingMessage);
    if (cause instanceof Error) throw new Error("Não foi possível validar o caminho do PDF.", { cause });
    throw new Error("Não foi possível validar o caminho do PDF.");
  }
}

function isMissingPathError(cause: unknown): boolean {
  return cause instanceof Error &&
    "code" in cause &&
    (cause.code === "ENOENT" || cause.code === "ENOTDIR");
}

function isPathWithin(parent: string, candidate: string): boolean {
  const relativePath = path.relative(parent, candidate);
  return Boolean(relativePath) &&
    relativePath !== ".." &&
    !relativePath.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relativePath);
}
