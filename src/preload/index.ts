import { contextBridge, ipcRenderer } from "electron";
import type { DpayApi } from "../shared/types";

const api: DpayApi = {
  getCompany: () => ipcRenderer.invoke("company:get"),
  saveCompany: (input) => ipcRenderer.invoke("company:save", input),
  importMedia: (kind) => ipcRenderer.invoke("media:import", kind),
  saveSignature: (dataUrl) => ipcRenderer.invoke("media:save-signature", dataUrl),
  readMedia: (filePath) => ipcRenderer.invoke("media:read", filePath),
  listCustomers: (search) => ipcRenderer.invoke("customers:list", search),
  saveCustomer: (input) => ipcRenderer.invoke("customers:save", input),
  deleteCustomer: (id) => ipcRenderer.invoke("customers:delete", id),
  getCustomerReport: (filters) => ipcRenderer.invoke("customers:report", filters),
  exportCustomerReportPdf: (filters, calendarYear) =>
    ipcRenderer.invoke("customers:report:export-pdf", filters, calendarYear),
  getAnnualTaxReport: (year) => ipcRenderer.invoke("income-tax:report", year),
  exportAnnualTaxPdf: (year) => ipcRenderer.invoke("income-tax:export-pdf", year),
  copyText: (text) => ipcRenderer.invoke("clipboard:write-text", text),
  openGeneratedPdf: (filePath) => ipcRenderer.invoke("pdf:open-generated", filePath),
  showGeneratedPdf: (filePath) => ipcRenderer.invoke("pdf:show-generated", filePath),
  listReceipts: () => ipcRenderer.invoke("receipts:list"),
  getReceipt: (id) => ipcRenderer.invoke("receipts:get", id),
  setReceiptSignatureStatus: (id, party, signed) =>
    ipcRenderer.invoke("receipts:set-signature", id, party, signed),
  saveReceipt: (input) => ipcRenderer.invoke("receipts:save", input),
  exportReceiptPdf: (id) => ipcRenderer.invoke("receipts:export-pdf", id),
  openReceiptPdf: (id) => ipcRenderer.invoke("receipts:open-pdf", id),
  openReceiptFolder: (id) => ipcRenderer.invoke("receipts:open-folder", id),
  exportBackup: () => ipcRenderer.invoke("backup:export"),
  getLastBackup: () => ipcRenderer.invoke("backup:last-exported"),
  restoreBackup: () => ipcRenderer.invoke("backup:restore"),
  setWhatsAppPanelBounds: (bounds) => ipcRenderer.invoke("whatsapp:set-panel-bounds", bounds),
  openWhatsAppChat: (phone) => ipcRenderer.invoke("whatsapp:open-chat", phone),
  openWhatsAppExternal: () => ipcRenderer.invoke("whatsapp:open-external"),
  reloadWhatsApp: () => ipcRenderer.invoke("whatsapp:reload"),
  onWhatsAppError: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, message: string) => listener(message);
    ipcRenderer.on("whatsapp:error", handler);
    return () => ipcRenderer.removeListener("whatsapp:error", handler);
  },
  checkForUpdates: () => ipcRenderer.invoke("updates:check"),
  downloadUpdate: () => ipcRenderer.invoke("updates:download"),
  installUpdate: () => ipcRenderer.invoke("updates:install"),
  getAppVersion: () => ipcRenderer.invoke("app:version"),
  onUpdateState: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, state: Parameters<typeof listener>[0]) =>
      listener(state);
    ipcRenderer.on("updates:state", handler);
    return () => ipcRenderer.removeListener("updates:state", handler);
  },
};

contextBridge.exposeInMainWorld("dpay", api);
