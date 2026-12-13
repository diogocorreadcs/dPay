import path from "node:path";
import {
  app,
  BrowserWindow,
  WebContentsView,
  clipboard,
  ipcMain,
  Menu,
  session,
  shell,
} from "electron";
import { pathToFileURL } from "node:url";
import { createAppPaths, openDatabase } from "./database/connection";
import { CompanyRepository } from "./repositories/companyRepository";
import { CustomerRepository } from "./repositories/customerRepository";
import { CustomerReportRepository } from "./repositories/customerReportRepository";
import { AnnualTaxRepository } from "./repositories/annualTaxRepository";
import { ReceiptRepository } from "./repositories/receiptRepository";
import { BackupService } from "./services/backupService";
import { MediaService } from "./services/mediaService";
import { ReceiptPdfService } from "./services/receiptPdfService";
import { PdfExportService } from "./services/pdfExportService";
import { resolveGeneratedPdfPath } from "./services/safePdfPath";
import { UpdateService } from "./services/updateService";
import type {
  CompanyInput,
  CustomerInput,
  CustomerReportFilters,
  MediaKind,
  ReceiptInput,
  ReceiptSignatureParty,
} from "../shared/types";

app.setName("dPay");

let mainWindow: BrowserWindow | null = null;
let whatsAppView: WebContentsView | null = null;
let whatsAppViewAttached = false;
const whatsAppUrl = "https://web.whatsapp.com";
const whatsAppUserAgent =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const paths = createAppPaths(app.getPath("appData"));
let database = openDatabase(paths.database);
const companyRepository = new CompanyRepository(() => database);
const customerRepository = new CustomerRepository(() => database);
const customerReportRepository = new CustomerReportRepository(() => database);
const annualTaxRepository = new AnnualTaxRepository(() => database);
const receiptRepository = new ReceiptRepository(() => database);
const mediaService = new MediaService(paths);
const receiptPdfService = new ReceiptPdfService(paths, mediaService);
const pdfExportService = new PdfExportService(paths);
const updateService = new UpdateService(() => mainWindow, app.isPackaged);
const backupService = new BackupService(
  paths,
  () => database,
  (replacement) => {
    database = replacement;
  },
);

function registerHandlers(): void {
  ipcMain.handle("company:get", () => companyRepository.get());
  ipcMain.handle("company:save", (_event, input: CompanyInput) =>
    companyRepository.save(input),
  );
  ipcMain.handle("media:import", (event, kind: MediaKind) => {
    if (kind !== "logo" && kind !== "company-signature") {
      throw new Error("Tipo de imagem inválido.");
    }
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window) throw new Error("A janela do aplicativo não está disponível.");
    return mediaService.importImage(window, kind);
  });
  ipcMain.handle("media:save-signature", (_event, dataUrl: string) =>
    mediaService.saveSignature(dataUrl),
  );
  ipcMain.handle("media:read", (_event, filePath: string | null) =>
    mediaService.read(filePath),
  );
  ipcMain.handle("customers:list", (_event, search: string) =>
    customerRepository.list(search),
  );
  ipcMain.handle("customers:save", (_event, input: CustomerInput) =>
    customerRepository.save(input),
  );
  ipcMain.handle("customers:delete", (_event, id: number) => {
    if (!Number.isSafeInteger(id) || id < 1) throw new Error("Cliente inválido.");
    customerRepository.delete(id);
  });
  ipcMain.handle("customers:report", (_event, filters: CustomerReportFilters) =>
    customerReportRepository.get(filters),
  );
  ipcMain.handle(
    "customers:report:export-pdf",
    async (_event, filters: CustomerReportFilters, calendarYear: number) => {
      validateCalendarYear(calendarYear);
      return pdfExportService.saveCustomerReport(
        customerReportRepository.get(filters),
        calendarYear,
      );
    },
  );
  ipcMain.handle("income-tax:report", (_event, year: number) =>
    annualTaxRepository.get(year),
  );
  ipcMain.handle("income-tax:export-pdf", (_event, year: number) =>
    pdfExportService.saveAnnualTaxReport(annualTaxRepository.get(year)),
  );
  ipcMain.handle("clipboard:write-text", (_event, text: string) => {
    if (typeof text !== "string" || text.length > 1_000_000) {
      throw new Error("O texto para copiar é inválido ou excede o limite.");
    }
    clipboard.writeText(text);
  });
  ipcMain.handle("pdf:open-generated", (_event, filePath: string) =>
    openGeneratedPdf(filePath),
  );
  ipcMain.handle("pdf:show-generated", (_event, filePath: string) => {
    shell.showItemInFolder(resolveGeneratedPdfPath(filePath, paths));
  });
  ipcMain.handle("receipts:list", () => receiptRepository.list());
  ipcMain.handle("receipts:get", (_event, id: number) => {
    validateReceiptId(id);
    return receiptRepository.get(id);
  });
  ipcMain.handle(
    "receipts:set-signature",
    (_event, id: number, party: ReceiptSignatureParty, signed: boolean) => {
      validateReceiptId(id);
      return receiptRepository.setSignatureStatus(id, party, signed);
    },
  );
  ipcMain.handle("receipts:save", (_event, input: ReceiptInput) =>
    receiptRepository.save(input),
  );
  ipcMain.handle("receipts:export-pdf", async (event, id: number) => {
    validateReceiptId(id);
    const receipt = receiptRepository.get(id);
    const exported = await receiptPdfService.export(receipt, companyRepository.get());
    receiptRepository.setPdfPath(id, exported.fileName);
    return exported.filePath;
  });
  ipcMain.handle("receipts:open-pdf", (_event, id: number) => {
    validateReceiptId(id);
    const receipt = receiptRepository.get(id);
    if (!receipt.pdf_path) throw new Error("Este recibo ainda não tem PDF exportado.");
    return openGeneratedPdf(path.join(paths.pdfs, receipt.pdf_path));
  });
  ipcMain.handle("receipts:open-folder", (_event, id: number) => {
    validateReceiptId(id);
    const receipt = receiptRepository.get(id);
    if (!receipt.pdf_path) throw new Error("Este recibo ainda não tem PDF exportado.");
    shell.showItemInFolder(
      resolveGeneratedPdfPath(path.join(paths.pdfs, receipt.pdf_path), paths),
    );
  });
  ipcMain.handle("backup:export", async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window) throw new Error("A janela do aplicativo não está disponível.");
    return backupService.export(window);
  });
  ipcMain.handle("backup:last-exported", () => backupService.getLastExport());
  ipcMain.handle("whatsapp:set-panel-bounds", (event, bounds: unknown) => {
    assertTrustedRenderer(event.sender);
    if (bounds === null) {
      hideWhatsAppView();
      return;
    }
    if (!isPanelBounds(bounds)) throw new Error("A posição do painel do WhatsApp é inválida.");
    showWhatsAppView(bounds);
  });
  ipcMain.handle("whatsapp:open-chat", async (event, phone: unknown) => {
    assertTrustedRenderer(event.sender);
    const validPhone = validateWhatsAppPhone(phone);
    const chatUrl = new URL("/send", whatsAppUrl);
    chatUrl.searchParams.set("phone", validPhone);
    const isNewView = !whatsAppView || whatsAppView.webContents.isDestroyed();
    const view = ensureWhatsAppView(isNewView ? chatUrl.href : whatsAppUrl);
    if (!isNewView) await loadWhatsAppUrl(view, chatUrl.href);
  });
  ipcMain.handle("whatsapp:open-external", async (event) => {
    assertTrustedRenderer(event.sender);
    await shell.openExternal(whatsAppUrl);
  });
  ipcMain.handle("whatsapp:reload", async (event) => {
    assertTrustedRenderer(event.sender);
    const isNewView = !whatsAppView || whatsAppView.webContents.isDestroyed();
    const view = ensureWhatsAppView();
    if (!isNewView) await loadWhatsAppUrl(view, whatsAppUrl);
  });
  ipcMain.handle("backup:restore", async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window) throw new Error("A janela do aplicativo não está disponível.");
    return backupService.restore(window);
  });
  ipcMain.handle("updates:check", () => updateService.check());
  ipcMain.handle("updates:download", () => updateService.download());
  ipcMain.handle("updates:install", () => updateService.install());
  ipcMain.handle("app:version", () => app.getVersion());
}

function assertTrustedRenderer(sender: Electron.WebContents): void {
  if (!mainWindow || mainWindow.isDestroyed() || sender !== mainWindow.webContents) {
    throw new Error("A origem da solicitação não é confiável.");
  }
}

function isPanelBounds(
  value: unknown,
): value is { x: number; y: number; width: number; height: number } {
  if (!value || typeof value !== "object") return false;
  const bounds = value as Record<string, unknown>;
  return ["x", "y", "width", "height"].every((key) =>
    typeof bounds[key] === "number" && Number.isFinite(bounds[key]),
  );
}

function showWhatsAppView(
  requested: { x: number; y: number; width: number; height: number },
): void {
  if (!mainWindow || mainWindow.isDestroyed()) throw new Error("A janela do aplicativo não está disponível.");
  const view = ensureWhatsAppView();
  if (!whatsAppViewAttached) {
    mainWindow.contentView.addChildView(view);
    whatsAppViewAttached = true;
  }
  const content = mainWindow.getContentBounds();
  // Sem mínimo: a view deve ocupar exatamente a área do DOM, senão vaza sobre o app.
  const width = Math.min(760, Math.max(0, Math.round(requested.width)), content.width);
  const height = Math.min(900, Math.max(0, Math.round(requested.height)), content.height);
  const x = Math.max(0, Math.min(Math.round(requested.x), content.width - width));
  const y = Math.max(0, Math.min(Math.round(requested.y), content.height - height));
  view.setBounds({ x, y, width, height });
}

function ensureWhatsAppView(initialUrl = whatsAppUrl): WebContentsView {
  if (whatsAppView && !whatsAppView.webContents.isDestroyed()) return whatsAppView;

  const whatsAppSession = session.fromPartition("persist:dpay-whatsapp");
  whatsAppSession.setUserAgent(whatsAppUserAgent);
  whatsAppSession.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false);
  });
  whatsAppSession.setPermissionCheckHandler(() => false);
  const view = new WebContentsView({
    webPreferences: {
      partition: "persist:dpay-whatsapp",
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  view.webContents.setUserAgent(whatsAppUserAgent);
  view.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  view.webContents.on("will-attach-webview", (event) => event.preventDefault());
  const restrictNavigation = (event: Electron.Event, url: string) => {
    if (!isWhatsAppUrl(url)) event.preventDefault();
  };
  view.webContents.on("will-navigate", restrictNavigation);
  view.webContents.on("will-redirect", restrictNavigation);
  view.webContents.on("will-frame-navigate", (details) => {
    if (!isWhatsAppUrl(details.url)) details.preventDefault();
  });
  view.webContents.on("did-fail-load", (_event, errorCode, _description, _url, isMainFrame) => {
    if (isMainFrame && errorCode !== -3) notifyWhatsAppLoadError();
  });
  whatsAppView = view;
  void loadWhatsAppUrl(view, initialUrl).catch(() => undefined);
  return view;
}

async function loadWhatsAppUrl(view: WebContentsView, url: string): Promise<void> {
  if (!isWhatsAppUrl(url)) throw new Error("O endereço do WhatsApp não é permitido.");
  try {
    await view.webContents.loadURL(url);
  } catch {
    notifyWhatsAppLoadError();
    throw new Error(
      "O WhatsApp Web não carregou. Verifique a conexão e tente novamente ou abra no navegador.",
    );
  }
}

function notifyWhatsAppLoadError(): void {
  mainWindow?.webContents.send(
    "whatsapp:error",
    "O WhatsApp Web não carregou. Verifique a conexão e tente novamente ou abra no navegador.",
  );
}

function hideWhatsAppView(): void {
  if (whatsAppViewAttached && mainWindow && !mainWindow.isDestroyed() && whatsAppView) {
    mainWindow.contentView.removeChildView(whatsAppView);
  }
  whatsAppViewAttached = false;
}

function isWhatsAppUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      url.hostname === "web.whatsapp.com" &&
      url.port === "" &&
      url.username === "" &&
      url.password === "";
  } catch {
    return false;
  }
}

function validateWhatsAppPhone(value: unknown): string {
  if (typeof value !== "string" || !/^55\d{10,11}$/.test(value)) {
    throw new Error("O telefone do WhatsApp é inválido.");
  }
  return value;
}

function validateCalendarYear(year: number): void {
  if (!Number.isSafeInteger(year) || year < 1900 || year > 9999) {
    throw new Error("Selecione um ano-calendário válido.");
  }
}

async function openGeneratedPdf(filePath: string): Promise<void> {
  const error = await shell.openPath(resolveGeneratedPdfPath(filePath, paths));
  if (error) {
    throw new Error(
      "O Windows não conseguiu abrir o PDF. Verifique se há um aplicativo associado a arquivos PDF.",
    );
  }
}

function validateReceiptId(id: number): void {
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("Recibo inválido.");
}

function createWindow(): void {
  const iconBasePath = app.isPackaged ? process.resourcesPath : app.getAppPath();
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 820,
    minHeight: 620,
    backgroundColor: "#F6F9F7",
    icon: path.join(iconBasePath, "assets", "dpay.ico"),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isTrustedAppUrl(url)) event.preventDefault();
  });
  mainWindow.webContents.on("will-attach-webview", (event) => event.preventDefault());
  mainWindow.on("closed", () => {
    hideWhatsAppView();
    if (whatsAppView && !whatsAppView.webContents.isDestroyed()) {
      whatsAppView.webContents.close();
    }
    whatsAppView = null;
    whatsAppViewAttached = false;
    mainWindow = null;
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  }
}

function isTrustedAppUrl(value: string): boolean {
  if (process.env.ELECTRON_RENDERER_URL) {
    try {
      return new URL(value).origin === new URL(process.env.ELECTRON_RENDERER_URL).origin;
    } catch {
      return false;
    }
  }
  return value === pathToFileURL(path.resolve(__dirname, "../renderer/index.html")).href;
}

app.whenReady().then(() => {
  // Sem menu padrão: remove atalhos de zoom (desalinham a WebContentsView), Recarregar e DevTools.
  Menu.setApplicationMenu(null);
  registerHandlers();
  createWindow();
  updateService.start();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  updateService.stop();
  if (database.open) database.close();
});
