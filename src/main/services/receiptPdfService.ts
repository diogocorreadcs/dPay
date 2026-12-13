import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { app, BrowserWindow } from "electron";
import type { AppPaths } from "../database/connection";
import type { CompanyProfile, ReceiptDetails } from "../../shared/types";
import { formatCurrency } from "../../shared/money";
import { formatCpf } from "../../shared/validation";
import { installmentMonths } from "../../shared/transportDescription";
import { MediaService } from "./mediaService";

export class ReceiptPdfService {
  private readonly defaultCompanyLogo: string;

  constructor(
    private readonly paths: AppPaths,
    private readonly media: MediaService,
  ) {
    fs.mkdirSync(this.paths.pdfs, { recursive: true });
    const logoPath = path.join(app.getAppPath(), "assets", "dpay-logo.png");
    this.defaultCompanyLogo = `data:image/png;base64,${fs.readFileSync(logoPath).toString("base64")}`;
  }

  async export(
    receipt: ReceiptDetails,
    company: CompanyProfile,
  ): Promise<{ filePath: string; fileName: string }> {
    const fileName = createUniqueFileName(this.paths.pdfs, createFileName(receipt.cliente_nome));
    const outputPath = path.join(this.paths.pdfs, fileName);
    const html = await this.renderHtml(receipt, company);
    const renderPath = path.join(this.paths.root, `receipt-render-${randomUUID()}.html`);
    fs.writeFileSync(renderPath, html, { flag: "wx" });
    let pdfWindow: BrowserWindow | null = null;
    try {
      pdfWindow = new BrowserWindow({
        show: false,
        width: 900,
        height: 1280,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });
      await pdfWindow.loadFile(renderPath);
      await pdfWindow.webContents.executeJavaScript(
        "document.fonts.ready.then(() => Promise.all(Array.from(document.images, image => image.decode().catch(() => undefined))))",
      );
      const content = await pdfWindow.webContents.printToPDF({
        pageSize: "A4",
        printBackground: true,
        preferCSSPageSize: true,
      });
      fs.writeFileSync(outputPath, content);
      return { filePath: outputPath, fileName: path.basename(outputPath) };
    } finally {
      if (pdfWindow && !pdfWindow.isDestroyed()) pdfWindow.destroy();
      if (fs.existsSync(renderPath)) fs.rmSync(renderPath);
    }
  }

  private async renderHtml(
    receipt: ReceiptDetails,
    company: CompanyProfile,
  ): Promise<string> {
    const logo = this.media.read(company.logo_path) ?? this.defaultCompanyLogo;
    const companySignature = receipt.empresa_assinou
      ? this.media.read(company.assinatura_empresa_path)
      : null;
    const customerSignature = receipt.status_assinatura === "ASSINADO"
      ? this.media.read(receipt.assinatura_cliente_path)
      : null;
    const itemizedPaid = receipt.pagamentos.reduce((sum, payment) => sum + payment.valor, 0);
    const unitemizedPaid = Math.max(0, receipt.valor_pago - itemizedPaid);
    const paymentRows = [
      ...receipt.pagamentos.map((payment, index) => `
          <tr>
            <td class="number">${index + 1}</td>
            <td>Pago em: ${escapeHtml(formatDate(payment.data_pagamento))}</td>
            <td class="money">${formatCurrency(payment.valor)}</td>
            <td>${escapeHtml(payment.forma_pagamento)}</td>
          </tr>
        `),
      ...(unitemizedPaid > 0
        ? [`<tr><td class="number">—</td><td>Valor informado sem detalhamento</td><td class="money">${formatCurrency(unitemizedPaid)}</td><td>Sem extrato</td></tr>`]
        : []),
    ].join("") || `<tr><td class="no-payments" colspan="4">Nenhum pagamento discriminado.</td></tr>`;

    return `<!doctype html>
      <html lang="pt-BR">
      <head>
        <meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
        <style>
          @page { size: A4; margin: 15mm; }
          * { box-sizing: border-box; }
          body { margin: 0; color: #13221B; font-family: "Segoe UI", Arial, sans-serif; font-size: 11pt; }
          h1, h2, p { margin: 0; }
          .receipt { width: 100%; }
          .top { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; padding-bottom: 20px; border-bottom: 1px solid #DCE5DF; }
          .client-label, .section-label { margin-bottom: 8px; color: #4B6156; font-size: 8pt; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; }
          .client h1 { margin-bottom: 7px; font-size: 19pt; font-weight: 650; }
          .client p, .company p { margin-top: 4px; color: #4B6156; font-size: 9pt; line-height: 1.4; }
          .company { text-align: right; }
          .company-logo { max-width: 135px; max-height: 58px; margin: 0 0 9px auto; object-fit: contain; }
          .company h2 { font-size: 12pt; font-weight: 650; }
          .financial { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 20px 0 17px; }
          .amount { padding: 11px 12px; background: #F6F9F7; border: 1px solid #DCE5DF; border-radius: 5px; }
          .amount span { display: block; margin-bottom: 6px; color: #4B6156; font-size: 8pt; }
          .amount strong { font-size: 13pt; font-variant-numeric: tabular-nums; }
          .amount.missing { background: #FEF3C7; border-color: #F2D99A; }
          .payment-status { margin: -7px 0 8px; font-size: 9pt; font-weight: 650; }
          .payment-status.paid { color: #146B43; }
          .payment-status.pending { color: #8A5600; }
          .invoice-status { margin: -2px 0 8px; color: #4B6156; font-size: 9pt; }
          .parcel-reference { margin: -2px 0 5px; color: #4B6156; font-size: 9pt; }
          .created { margin-bottom: 23px; color: #4B6156; font-size: 9pt; text-align: right; }
          section { margin-top: 19px; }
          section h2 { margin-bottom: 9px; font-size: 11pt; font-weight: 700; }
          table { width: 100%; border-collapse: collapse; }
          th { padding: 7px 8px; color: #4B6156; background: #F6F9F7; font-size: 8pt; font-weight: 650; text-align: left; }
          td { padding: 8px; border-bottom: 1px solid #E8EEE9; font-size: 9pt; }
          .number, .money { font-variant-numeric: tabular-nums; }
          .number { width: 30px; color: #4B6156; }
          .money { text-align: right; white-space: nowrap; }
          th:nth-child(3) { text-align: right; }
          .no-payments { color: #4B6156; font-style: italic; }
          .description { min-height: 74px; padding: 13px 14px; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid #DCE5DF; border-radius: 5px; line-height: 1.5; }
          .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; align-items: end; margin-top: 27px; }
          .signature { min-height: 100px; display: flex; flex-direction: column; justify-content: flex-end; text-align: center; }
          .signature-image { width: 100%; height: 65px; margin-bottom: 5px; object-fit: contain; }
          .signature-line { height: 1px; margin-bottom: 7px; background: #83948A; }
          .signature strong { font-size: 9pt; font-weight: 600; }
          .signature span { margin-top: 3px; color: #4B6156; font-size: 8pt; }
          .signature small { margin-top: 3px; color: #4B6156; font-size: 7pt; }
          @media print { section, .financial, .signatures { break-inside: avoid; } }
        </style>
      </head>
      <body>
        <main class="receipt">
          <header class="top">
            <div class="client">
              <div class="client-label">Recibo para</div>
              <h1>${escapeHtml(receipt.cliente_nome)}</h1>
              ${receipt.cliente_cpf ? `<p>CPF: ${escapeHtml(formatCpf(receipt.cliente_cpf))}</p>` : ""}
              ${receipt.cliente_telefone ? `<p>${escapeHtml(receipt.cliente_telefone)}</p>` : ""}
              ${receipt.cliente_endereco ? `<p>${escapeHtml(receipt.cliente_endereco)}</p>` : ""}
            </div>
            <div class="company">
              ${logo ? `<img class="company-logo" src="${escapeHtml(logo)}" alt="Logo da empresa">` : ""}
              <h2>${escapeHtml(company.nome_fantasia || company.razao_social || "Empresa")}</h2>
              ${company.razao_social && company.nome_fantasia ? `<p>${escapeHtml(company.razao_social)}</p>` : ""}
              ${company.cnpj ? `<p>CNPJ: ${escapeHtml(company.cnpj)}</p>` : ""}
              ${company.telefone ? `<p>${escapeHtml(company.telefone)}</p>` : ""}
            </div>
          </header>
          <section aria-label="Resumo financeiro">
            <div class="financial">
              <div class="amount"><span>Total</span><strong>${formatCurrency(receipt.valor_total)}</strong></div>
              <div class="amount"><span>Pago</span><strong>${formatCurrency(receipt.valor_pago)}</strong></div>
              <div class="amount missing"><span>Falta</span><strong>${formatCurrency(Math.max(0, receipt.valor_total - receipt.valor_pago))}</strong></div>
            </div>
            <p class="payment-status ${receipt.status_pagamento === "QUITADO" ? "paid" : "pending"}">
              Situação financeira: ${receipt.status_pagamento === "QUITADO" ? "Quitado" : "Saldo pendente"}
            </p>
            <p class="invoice-status">Nota fiscal: ${receipt.nota_fiscal_emitida ? "Emitida" : "Não emitida"}</p>
            <p class="parcel-reference">Parcela: ${escapeHtml(installmentMonths[receipt.parcela_mes - 1])} de ${receipt.parcela_ano}</p>
            <p class="created">Criado em ${escapeHtml(formatLongDate(receipt.criado_em))}</p>
          </section>
          <section>
            <h2>Extrato de pagamentos</h2>
            <table>
              <thead><tr><th>#</th><th>Data do pagamento</th><th>Valor</th><th>Forma de pagamento</th></tr></thead>
              <tbody>${paymentRows}</tbody>
            </table>
          </section>
          <section>
            <h2>Descrição</h2>
            <div class="description">${escapeHtml(receipt.descricao)}</div>
          </section>
          <section class="signatures" aria-label="Assinaturas">
            <div class="signature">
              ${companySignature ? `<img class="signature-image" src="${escapeHtml(companySignature)}" alt="Assinatura da empresa">` : ""}
              <div class="signature-line"></div>
              <strong>${escapeHtml(company.nome_fantasia || company.razao_social || "Empresa")}</strong>
              <span>Assinatura ${receipt.empresa_assinou ? "assinada" : "pendente"}</span>
              ${receipt.empresa_assinada_em ? `<small>Registrada em ${escapeHtml(formatDate(receipt.empresa_assinada_em))}</small>` : ""}
            </div>
            <div class="signature">
              ${customerSignature ? `<img class="signature-image" src="${escapeHtml(customerSignature)}" alt="Assinatura do cliente">` : ""}
              <div class="signature-line"></div>
              <strong>${escapeHtml(receipt.cliente_nome)}</strong>
              <span>Assinatura ${receipt.status_assinatura === "ASSINADO" ? "assinada" : "pendente"}</span>
              ${receipt.assinado_em ? `<small>Registrada em ${escapeHtml(formatDate(receipt.assinado_em))}</small>` : ""}
            </div>
          </section>
        </main>
      </body>
      </html>`;
  }

}

function createFileName(customerName: string): string {
  const safeName = customerName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60) || "cliente";
  const now = new Date();
  const timestamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join("");
  return `recibo_${safeName}_${timestamp}.pdf`;
}

function createUniqueFileName(directory: string, fileName: string): string {
  const extension = path.extname(fileName);
  const base = path.basename(fileName, extension);
  let suffix = 1;
  let candidate = fileName;
  while (fs.existsSync(path.join(directory, candidate))) {
    suffix += 1;
    candidate = `${base}_${String(suffix).padStart(2, "0")}${extension}`;
  }
  return candidate;
}

function formatDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

function formatLongDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long" })
    .format(new Date(year, month - 1, day));
  const capitalizedMonth = monthName[0].toLocaleUpperCase("pt-BR") + monthName.slice(1);
  return `${pad(day)} de ${capitalizedMonth} de ${year}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
