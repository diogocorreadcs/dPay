import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { BrowserWindow } from "electron";
import type {
  AnnualTaxReport,
  CustomerReport,
  CustomerReportReceipt,
  MonthlyReceiptStatus,
} from "../../shared/types";
import { formatCurrency } from "../../shared/money";
import { formatCpf } from "../../shared/validation";
import { installmentMonths } from "../../shared/transportDescription";
import type { AppPaths } from "../database/connection";

const monthNames = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
const shortMonthNames = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

export class PdfExportService {
  constructor(private readonly paths: AppPaths) {
    fs.mkdirSync(this.paths.pdfs, { recursive: true });
  }

  async saveCustomerReport(report: CustomerReport, calendarYear: number): Promise<string> {
    if (calendarYear !== report.filtros.ano_parcela) {
      throw new Error("O ano da parcela do PDF precisa corresponder ao ano filtrado no relatório.");
    }
    const groups = new Map<number, {
      name: string;
      cpf: string;
      receipts: CustomerReportReceipt[];
    }>();
    for (const receipt of report.recibos) {
      const group = groups.get(receipt.cliente_id) ?? {
        name: receipt.cliente_nome,
        cpf: receipt.cliente_cpf,
        receipts: [],
      };
      group.receipts.push(receipt);
      groups.set(receipt.cliente_id, group);
    }

    const groupHtml = [...groups.entries()].map(([customerId, group]) => {
      const calendar = report.calendarios.find((item) =>
        item.cliente_id === customerId && item.ano === calendarYear,
      );
      const months = calendar?.meses ?? Array<MonthlyReceiptStatus>(12).fill("sem_recibo");
      const receipts = group.receipts.map((receipt) => `
        <article class="receipt">
          <div class="receipt-heading">
            <strong>${escapeHtml(receipt.descricao)}</strong>
            <span class="status ${receipt.valor_falta === 0 ? "paid" : "pending"}">
              ${receipt.valor_falta === 0 ? "Quitado" : "Saldo pendente"}
            </span>
          </div>
          <p class="muted">Parcela: ${escapeHtml(installmentMonths[receipt.parcela_mes - 1])} de ${receipt.parcela_ano} · Emitido em ${escapeHtml(formatDate(receipt.criado_em))}</p>
          <p class="muted">${receipt.nota_fiscal_emitida ? "Nota fiscal emitida" : "Sem nota fiscal"}</p>
          <div class="receipt-values">
            <span>Contratado <strong>${formatCurrency(receipt.valor_total)}</strong></span>
            <span>Pago <strong>${formatCurrency(receipt.valor_pago)}</strong></span>
            <span>Falta <strong>${formatCurrency(receipt.valor_falta)}</strong></span>
          </div>
          ${receipt.pagamentos.length ? `
            <table class="payments">
              <thead><tr><th>Data</th><th>Forma</th><th>Valor</th></tr></thead>
              <tbody>${receipt.pagamentos.map((payment) => `
                <tr>
                  <td>${escapeHtml(formatDate(payment.data_pagamento))}</td>
                  <td>${payment.sem_extrato ? "Valor informado sem extrato" : escapeHtml(payment.forma_pagamento ?? "")}</td>
                  <td class="money">${formatCurrency(payment.valor)}</td>
                </tr>
              `).join("")}</tbody>
            </table>
          ` : `<p class="muted">Sem pagamentos registrados no período.</p>`}
        </article>
      `).join("");
      return `
        <section class="client">
          <header class="client-heading">
            <div>
              <h2>${escapeHtml(group.name)}</h2>
              ${group.cpf ? `<p>CPF ${escapeHtml(formatCpf(group.cpf))}</p>` : ""}
            </div>
            <ol class="calendar">
              ${shortMonthNames.map((name, index) => {
                const status = months[index] ?? "sem_recibo";
                return `<li class="month ${calendarStatusClass(status)}">
                  <strong>${name}</strong><span>${calendarStatusLabel(status)}</span>
                </li>`;
              }).join("")}
            </ol>
          </header>
          ${receipts}
        </section>
      `;
    }).join("");

    const filterSummary = [
      report.filtros.cliente_ids.length
        ? `${report.filtros.cliente_ids.length} cliente(s) selecionado(s)`
        : "Todos os clientes",
      report.filtros.limite_clientes === null
        ? ""
        : `Top ${report.filtros.limite_clientes} clientes por valor pago`,
      report.filtros.data_inicio || report.filtros.data_fim
        ? `Pagamentos: ${formatDate(report.filtros.data_inicio)} a ${formatDate(report.filtros.data_fim)}`
        : "Pagamentos: todo o histórico",
      `Forma: ${report.filtros.forma_pagamento}`,
      `Situação: ${report.filtros.situacao}`,
      `Nota fiscal: ${invoiceFilterLabel(report.filtros.nota_fiscal)}`,
    ].filter(Boolean).join(" · ");

    const html = this.document(
      "Relatório por cliente",
      `Ano da parcela: ${calendarYear}`,
      filterSummary,
      `
        <section class="totals">
          ${summaryValueBreakdown(
            "Total contratado",
            report.valor_total_contratado,
            report.contratado_com_nota_fiscal,
            report.contratado_sem_nota_fiscal,
          )}
          ${summaryValueBreakdown(
            "Pago no período",
            report.valor_pago_no_periodo,
            report.pago_com_nota_fiscal,
            report.pago_sem_nota_fiscal,
          )}
          ${summaryValueBreakdown(
            "Em aberto",
            report.valor_em_aberto,
            report.em_aberto_com_nota_fiscal,
            report.em_aberto_sem_nota_fiscal,
            true,
          )}
        </section>
        <div class="legend">
          <span><i class="paid"></i>Quitado</span>
          <span><i class="pending"></i>Pendente</span>
          <span><i class="empty"></i>Sem recibo</span>
        </div>
        ${groupHtml || `<p class="muted">Nenhum recibo corresponde aos filtros selecionados.</p>`}
      `,
    );
    return this.render(html, `relatorio_clientes_${timestamp()}`);
  }

  async saveAnnualTaxReport(report: AnnualTaxReport): Promise<string> {
    const monthlyRows = report.meses.map((month) => `
      <tr>
        <td>${monthNames[month.mes - 1] ?? "Mês inválido"}</td>
        <td class="money">${formatCurrency(month.recebido_com_nota_fiscal)}</td>
        <td class="money">${formatCurrency(month.recebido_sem_nota_fiscal)}</td>
        <td class="money">${formatCurrency(month.valor_recebido)}</td>
        <td class="count">${month.pagamentos_count}</td>
      </tr>
    `).join("");
    const customerRows = report.clientes.map((customer) => `
      <tr>
        <td>${escapeHtml(customer.nome)}</td>
        <td>${customer.cpf ? escapeHtml(formatCpf(customer.cpf)) : "Não informado"}</td>
        <td class="money">${formatCurrency(customer.recebido_com_nota_fiscal)}</td>
        <td class="money">${formatCurrency(customer.recebido_sem_nota_fiscal)}</td>
        <td class="money">${formatCurrency(customer.contratado_com_nota_fiscal)}</td>
        <td class="money">${formatCurrency(customer.contratado_sem_nota_fiscal)}</td>
        <td class="count">${customer.recibos_count}</td>
        <td class="count">${customer.pagamentos_count}</td>
      </tr>
    `).join("");
    const html = this.document(
      "Demonstrativo anual para conferência do IRPF",
      `Ano-calendário ${report.ano_calendario}`,
      `${report.resumo.clientes_count} clientes · ${report.resumo.recibos_count} recibos · Calendário, contratado e saldo por referência da parcela (legados pela emissão); recebido por data do pagamento; sem extrato detalhado pela referência da parcela`,
      `
        <section class="totals annual-totals">
          ${summaryValueBreakdown(
            "Total contratado no ano",
            report.resumo.valor_contratado,
            report.resumo.contratado_com_nota_fiscal,
            report.resumo.contratado_sem_nota_fiscal,
          )}
          ${summaryValueBreakdown(
            "Total recebido no ano",
            report.resumo.valor_recebido,
            report.resumo.recebido_com_nota_fiscal,
            report.resumo.recebido_sem_nota_fiscal,
          )}
          ${summaryValueBreakdown(
            "Saldo pendente atual",
            report.resumo.saldo_pendente,
            report.resumo.pendente_com_nota_fiscal,
            report.resumo.pendente_sem_nota_fiscal,
            true,
          )}
          <div class="summary-value"><span>Clientes / recibos</span><strong>${report.resumo.clientes_count} / ${report.resumo.recibos_count}</strong></div>
        </section>
        <section>
          <h2>Recebimentos por mês</h2>
          <table class="wide-table">
            <thead><tr><th>Mês</th><th>Recebido com NF</th><th>Recebido sem NF</th><th>Total recebido</th><th>Pagamentos</th></tr></thead>
            <tbody>${monthlyRows}</tbody>
          </table>
        </section>
        <section>
          <h2>Detalhamento por cliente / pagador</h2>
          <table class="wide-table">
            <thead><tr><th>Cliente</th><th>CPF</th><th>Recebido c/ NF</th><th>Recebido s/ NF</th><th>Contratado c/ NF</th><th>Contratado s/ NF</th><th>Recibos</th><th>Pagamentos</th></tr></thead>
            <tbody>${customerRows || `<tr><td colspan="8" class="muted">Nenhum lançamento para este ano.</td></tr>`}</tbody>
          </table>
        </section>
      `,
      "landscape",
    );
    return this.render(html, `demonstrativo_irpf_${report.ano_calendario}_${timestamp()}`);
  }

  private document(
    title: string,
    period: string,
    filters: string,
    content: string,
    orientation: "portrait" | "landscape" = "portrait",
  ): string {
    return `<!doctype html>
      <html lang="pt-BR">
      <head>
        <meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
        <style>
          @page { size: A4 ${orientation}; margin: 14mm; }
          * { box-sizing: border-box; }
          body { margin: 0; color: #13221B; font-family: "Segoe UI", sans-serif; font-size: 9pt; }
          h1, h2, p { margin: 0; }
          h1 { margin-bottom: 4px; font-size: 18pt; }
          h2 { margin: 0 0 9px; font-size: 12pt; }
          header.document-heading { padding-bottom: 13px; border-bottom: 1px solid #DCE5DF; }
          .brand { margin-bottom: 5px; color: #156F4B; font-size: 8pt; font-weight: 700; letter-spacing: .8px; }
          .period { margin-bottom: 4px; color: #4B6156; font-size: 10pt; font-weight: 600; }
          .filter-summary { color: #4B6156; font-size: 8pt; line-height: 1.4; }
          .totals { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9px; margin: 14px 0; }
          .annual-totals { grid-template-columns: repeat(4, minmax(0, 1fr)); }
          .summary-value { display: grid; gap: 6px; padding: 9px; background: #F6F9F7; border: 1px solid #DCE5DF; border-radius: 4px; }
          .summary-value span { color: #4B6156; font-size: 8pt; }
          .summary-value strong, .money { font-variant-numeric: tabular-nums; white-space: nowrap; }
          .summary-value strong { font-size: 11pt; }
          .summary-value.pending { background: #FEF3C7; border-color: #E7CA7E; }
          .summary-breakdown { display: grid; gap: 3px; margin-top: 2px; color: #4B6156; font-size: 7pt; }
          .summary-breakdown strong { color: #13221B; font-variant-numeric: tabular-nums; }
          section { margin-top: 15px; }
          .client { padding: 13px 0 11px; border-top: 1px solid #DCE5DF; break-inside: avoid; }
          .client-heading { display: grid; grid-template-columns: minmax(100px, .7fr) minmax(0, 2fr); gap: 12px; align-items: start; }
          .client-heading h2 { margin: 2px 0 4px; font-size: 11pt; }
          .client-heading p, .muted { color: #4B6156; font-size: 8pt; }
          .calendar { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 4px; margin: 0; padding: 0; list-style: none; }
          .month { display: flex; flex-direction: column; gap: 2px; min-height: 31px; padding: 4px 5px; border: 1px solid; border-radius: 3px; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
          .month strong { font-size: 7pt; }
          .month span { font-size: 6.5pt; }
          .paid { color: #0F4C33; background: #E3F2EB; border-color: #A9CDB8; }
          .pending { color: #8A5600; background: #FEF3C7; border-color: #E7CA7E; }
          .empty { color: #9B2828; background: #FEE2E2; border-color: #E6A7A7; }
          .legend { display: flex; gap: 13px; margin: 8px 0 2px; color: #4B6156; font-size: 7pt; }
          .legend span { display: inline-flex; align-items: center; gap: 4px; }
          .legend i { width: 9px; height: 9px; border: 1px solid #DCE5DF; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
          .receipt { margin-top: 8px; padding-bottom: 8px; border-bottom: 1px solid #E8EEE9; }
          .receipt-heading { display: flex; justify-content: space-between; gap: 10px; }
          .receipt-heading strong { font-size: 9pt; }
          .status { padding: 2px 5px; border-radius: 3px; font-size: 7pt; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
          .receipt-values { display: flex; flex-wrap: wrap; gap: 12px; margin: 6px 0; color: #4B6156; font-size: 7.5pt; }
          .receipt-values strong { color: #13221B; }
          table { width: 100%; margin-top: 7px; border-collapse: collapse; }
          th { padding: 5px; color: #4B6156; background: #F6F9F7; font-size: 7pt; font-weight: 650; text-align: left; }
          td { padding: 5px; border-bottom: 1px solid #E8EEE9; font-size: 8pt; }
          .wide-table { table-layout: fixed; }
          .wide-table th, .wide-table td { padding: 4px 3px; overflow-wrap: anywhere; font-size: 7pt; }
          .money { text-align: right; }
          th.money { text-align: right; }
          .count { text-align: center; font-variant-numeric: tabular-nums; }
          @media print { section, .totals { break-inside: avoid; } .client { break-inside: auto; } }
        </style>
      </head>
      <body>
        <main>
          <header class="document-heading">
            <div class="brand">dPay · DEMONSTRATIVO LOCAL</div>
            <h1>${escapeHtml(title)}</h1>
            <p class="period">${escapeHtml(period)}</p>
            <p class="filter-summary">${escapeHtml(filters)}</p>
          </header>
          ${content}
        </main>
      </body>
      </html>`;
  }

  private async render(html: string, baseName: string): Promise<string> {
    const filePath = uniqueFilePath(this.paths.pdfs, `${baseName}.pdf`);
    const renderPath = path.join(this.paths.root, `report-render-${randomUUID()}.html`);
    fs.writeFileSync(renderPath, html, { flag: "wx" });
    let pdfWindow: BrowserWindow | null = null;
    try {
      pdfWindow = new BrowserWindow({
        show: false,
        width: 1000,
        height: 1400,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });
      await pdfWindow.loadFile(renderPath);
      await pdfWindow.webContents.executeJavaScript("document.fonts.ready.then(() => true)");
      const content = await pdfWindow.webContents.printToPDF({
        pageSize: "A4",
        printBackground: true,
        preferCSSPageSize: true,
      });
      fs.writeFileSync(filePath, content, { flag: "wx" });
      return filePath;
    } finally {
      if (pdfWindow && !pdfWindow.isDestroyed()) pdfWindow.destroy();
      if (fs.existsSync(renderPath)) fs.rmSync(renderPath);
    }
  }
}

function summaryValue(label: string, cents: number, pending = false): string {
  return `<div class="summary-value${pending ? " pending" : ""}">
    <span>${escapeHtml(label)}</span><strong>${formatCurrency(cents)}</strong>
  </div>`;
}

function summaryValueBreakdown(
  label: string,
  total: number,
  withInvoice: number,
  withoutInvoice: number,
  pending = false,
): string {
  return `<div class="summary-value${pending ? " pending" : ""}">
    <span>${escapeHtml(label)}</span>
    <strong>${formatCurrency(total)}</strong>
    <div class="summary-breakdown">
      <span>Com nota fiscal <strong>${formatCurrency(withInvoice)}</strong></span>
      <span>Sem nota fiscal <strong>${formatCurrency(withoutInvoice)}</strong></span>
    </div>
  </div>`;
}

function invoiceFilterLabel(filter: CustomerReport["filtros"]["nota_fiscal"]): string {
  if (filter === "com_nf") return "Com nota fiscal";
  if (filter === "sem_nf") return "Sem nota fiscal";
  return "Todas";
}

function calendarStatusClass(status: MonthlyReceiptStatus): string {
  if (status === "quitado") return "paid";
  if (status === "pendente") return "pending";
  return "empty";
}

function calendarStatusLabel(status: MonthlyReceiptStatus): string {
  if (status === "quitado") return "Quitado";
  if (status === "pendente") return "Pendente";
  return "Sem recibo";
}

function formatDate(value: string): string {
  if (!value) return "—";
  const [year, month, day] = value.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

function timestamp(): string {
  const now = new Date();
  return [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join("");
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function uniqueFilePath(directory: string, fileName: string): string {
  const extension = path.extname(fileName);
  const base = path.basename(fileName, extension);
  let suffix = 1;
  let candidate = fileName;
  while (fs.existsSync(path.join(directory, candidate))) {
    suffix += 1;
    candidate = `${base}_${String(suffix).padStart(2, "0")}${extension}`;
  }
  return path.join(directory, candidate);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
