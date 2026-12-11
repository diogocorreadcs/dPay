import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { dialog, type BrowserWindow } from "electron";
import type { AppPaths } from "../database/connection";
import type { MediaKind } from "../../shared/types";

const maxImageBytes = 5 * 1024 * 1024;
const allowedExtensions = new Set([".png", ".jpg", ".jpeg", ".webp"]);

export class MediaService {
  constructor(private readonly paths: AppPaths) {
    fs.mkdirSync(this.paths.media, { recursive: true });
  }

  async importImage(window: BrowserWindow, kind: MediaKind): Promise<string | null> {
    const result = await dialog.showOpenDialog(window, {
      title: kind === "logo" ? "Selecionar logo" : "Selecionar assinatura",
      properties: ["openFile"],
      filters: [{ name: "Imagens", extensions: ["png", "jpg", "jpeg", "webp"] }],
    });
    const sourcePath = result.filePaths[0];
    if (result.canceled || !sourcePath) return null;

    const extension = path.extname(sourcePath).toLowerCase();
    const stat = fs.statSync(sourcePath);
    if (!allowedExtensions.has(extension) || stat.size > maxImageBytes) {
      throw new Error("Escolha uma imagem PNG, JPG ou WebP de até 5 MB.");
    }
    return this.copyIntoMedia(sourcePath, `${kind}-${randomUUID()}${extension}`);
  }

  saveSignature(dataUrl: string): string {
    const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) throw new Error("A assinatura desenhada não está em um formato válido.");
    const content = Buffer.from(match[1], "base64");
    if (content.length === 0 || content.length > maxImageBytes) {
      throw new Error("A imagem da assinatura deve ter até 5 MB.");
    }
    const filePath = path.join(this.paths.media, `company-signature-${randomUUID()}.png`);
    fs.writeFileSync(filePath, content, { flag: "wx" });
    return path.basename(filePath);
  }

  read(filePath: string | null): string | null {
    if (!filePath) return null;
    const mediaRoot = path.resolve(this.paths.media);
    const resolved = path.isAbsolute(filePath)
      ? path.resolve(filePath)
      : path.resolve(mediaRoot, filePath);
    const relativePath = path.relative(mediaRoot, resolved);
    if (
      !relativePath ||
      relativePath.startsWith(`..${path.sep}`) ||
      relativePath === ".." ||
      path.isAbsolute(relativePath) ||
      !fs.existsSync(resolved)
    ) {
      throw new Error("O arquivo local de mídia não foi encontrado.");
    }
    const extension = path.extname(resolved).toLowerCase();
    const mimeTypes: Record<string, string> = {
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
    };
    const mime = mimeTypes[extension];
    if (!mime) throw new Error("Formato de mídia local inválido.");
    return `data:${mime};base64,${fs.readFileSync(resolved).toString("base64")}`;
  }

  private copyIntoMedia(sourcePath: string, fileName: string): string {
    const destination = path.join(this.paths.media, fileName);
    fs.copyFileSync(sourcePath, destination, fs.constants.COPYFILE_EXCL);
    return fileName;
  }
}
