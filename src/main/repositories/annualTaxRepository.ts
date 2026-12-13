import type Database from "better-sqlite3";
import type { AnnualTaxReport } from "../../shared/types";

interface ReceiptRow {
  id: number;
  cliente_id: number;
  cliente_nome: string;
  cliente_cpf: string;
  criado_em: string;
  valor_total: number;
  valor_pago: number;
  nota_fiscal_emitida: number;
  parcela_mes: number;
  parcela_ano: number;
  pagamento_id: number | null;
  data_pagamento: string | null;
  pagamento_valor: number | null;
}

interface AnnualPayment {
  data_pagamento: string;
  valor: number;
  nota_fiscal_emitida: boolean;
}

interface GroupedReceipt {
  id: number;
  cliente_id: number;
  cliente_nome: string;
  cliente_cpf: string;
  criado_em: string;
  valor_total: number;
  valor_pago: number;
  nota_fiscal_emitida: boolean;
  parcela_mes: number;
  parcela_ano: number;
  tem_extrato: boolean;
  pagamentos: AnnualPayment[];
}

interface CustomerTotals {
  cliente_id: number;
  nome: string;
  cpf: string;
  valor_recebido: number;
  recebido_com_nota_fiscal: number;
  recebido_sem_nota_fiscal: number;
  valor_contratado: number;
  contratado_com_nota_fiscal: number;
  contratado_sem_nota_fiscal: number;
  saldo_pendente: number;
  pendente_com_nota_fiscal: number;
  pendente_sem_nota_fiscal: number;
  pagamentos_count: number;
  recibos: Set<number>;
}

const monthCount = 12;

export class AnnualTaxRepository {
  constructor(private readonly getDb: () => Database.Database) {}

  get(year: number): AnnualTaxReport {
    if (!Number.isSafeInteger(year) || year < 1900 || year > 9999) {
      throw new Error("Selecione um ano-calendário válido.");
    }

    const start = `${year}-01-01`;
    const end = `${year + 1}-01-01`;
    const rows = this.getDb()
      .prepare(
        `SELECT r.id, r.cliente_id, c.nome AS cliente_nome, c.cpf AS cliente_cpf,
                r.criado_em, r.valor_total,
                r.nota_fiscal_emitida, r.parcela_mes, r.parcela_ano,
                MAX(r.valor_pago, COALESCE(payment_totals.valor_pago, 0)) AS valor_pago,
                p.id AS pagamento_id, p.data_pagamento, p.valor AS pagamento_valor
         FROM recibos r
         JOIN clientes c ON c.id = r.cliente_id
         LEFT JOIN (
           SELECT recibo_id, SUM(valor) AS valor_pago
           FROM recibo_pagamentos
           GROUP BY recibo_id
         ) payment_totals ON payment_totals.recibo_id = r.id
         LEFT JOIN recibo_pagamentos p ON p.recibo_id = r.id
         WHERE (r.criado_em >= ? AND r.criado_em < ?)
            OR (p.data_pagamento >= ? AND p.data_pagamento < ?)
            OR r.parcela_ano = ?
         ORDER BY c.nome COLLATE NOCASE, r.id, p.data_pagamento, p.id`,
      )
      .all(start, end, start, end, year) as ReceiptRow[];

    const receipts = new Map<number, GroupedReceipt>();
    for (const row of rows) {
      let receipt = receipts.get(row.id);
      if (!receipt) {
        receipt = {
          id: row.id,
          cliente_id: row.cliente_id,
          cliente_nome: row.cliente_nome,
          cliente_cpf: row.cliente_cpf,
          criado_em: row.criado_em,
          valor_total: row.valor_total,
          valor_pago: row.valor_pago,
          nota_fiscal_emitida: row.nota_fiscal_emitida === 1,
          parcela_mes: row.parcela_mes,
          parcela_ano: row.parcela_ano,
          tem_extrato: row.pagamento_id !== null,
          pagamentos: [],
        };
        receipts.set(row.id, receipt);
      }

      if (row.pagamento_id !== null) {
        if (!row.data_pagamento || row.pagamento_valor === null) {
          throw new Error("O banco contém um pagamento inválido no demonstrativo anual.");
        }
        receipt.pagamentos.push({
          data_pagamento: row.data_pagamento,
          valor: row.pagamento_valor,
          nota_fiscal_emitida: receipt.nota_fiscal_emitida,
        });
      }
    }

    const months = Array.from({ length: monthCount }, (_, index) => ({
      mes: index + 1,
      valor_recebido: 0,
      recebido_com_nota_fiscal: 0,
      recebido_sem_nota_fiscal: 0,
      pagamentos_count: 0,
    }));
    const customers = new Map<number, CustomerTotals>();
    const includedReceiptIds = new Set<number>();
    let valueContracted = 0;
    let contractedWithInvoice = 0;
    let contractedWithoutInvoice = 0;
    let balancePending = 0;
    let pendingWithInvoice = 0;
    let pendingWithoutInvoice = 0;

    for (const receipt of receipts.values()) {
      const referencedThisYear = receipt.parcela_ano === year;
      const detailedPaymentsTotal = receipt.pagamentos.reduce(
        (sum, payment) => addCents(sum, payment.valor),
        0,
      );
      const unitemizedPaid = Math.max(0, receipt.valor_pago - detailedPaymentsTotal);
      const yearlyPayments = receipt.pagamentos.filter((payment) =>
        isInYear(payment.data_pagamento, year),
      );
      if (referencedThisYear && unitemizedPaid > 0) {
        yearlyPayments.push({
          data_pagamento: `${receipt.parcela_ano}-${String(receipt.parcela_mes).padStart(2, "0")}-01`,
          valor: unitemizedPaid,
          nota_fiscal_emitida: receipt.nota_fiscal_emitida,
        });
      }
      if (!referencedThisYear && yearlyPayments.length === 0) continue;

      const customer = customers.get(receipt.cliente_id) ?? {
        cliente_id: receipt.cliente_id,
        nome: receipt.cliente_nome,
        cpf: receipt.cliente_cpf,
        valor_recebido: 0,
        recebido_com_nota_fiscal: 0,
        recebido_sem_nota_fiscal: 0,
        valor_contratado: 0,
        contratado_com_nota_fiscal: 0,
        contratado_sem_nota_fiscal: 0,
        saldo_pendente: 0,
        pendente_com_nota_fiscal: 0,
        pendente_sem_nota_fiscal: 0,
        pagamentos_count: 0,
        recibos: new Set<number>(),
      };
      customer.recibos.add(receipt.id);
      includedReceiptIds.add(receipt.id);

      if (referencedThisYear) {
        valueContracted = addCents(valueContracted, receipt.valor_total);
        customer.valor_contratado = addCents(customer.valor_contratado, receipt.valor_total);
        if (receipt.nota_fiscal_emitida) {
          contractedWithInvoice = addCents(contractedWithInvoice, receipt.valor_total);
          customer.contratado_com_nota_fiscal = addCents(
            customer.contratado_com_nota_fiscal,
            receipt.valor_total,
          );
        } else {
          contractedWithoutInvoice = addCents(contractedWithoutInvoice, receipt.valor_total);
          customer.contratado_sem_nota_fiscal = addCents(
            customer.contratado_sem_nota_fiscal,
            receipt.valor_total,
          );
        }
        const remaining = Math.max(0, receipt.valor_total - receipt.valor_pago);
        balancePending = addCents(balancePending, remaining);
        customer.saldo_pendente = addCents(customer.saldo_pendente, remaining);
        if (receipt.nota_fiscal_emitida) {
          pendingWithInvoice = addCents(pendingWithInvoice, remaining);
          customer.pendente_com_nota_fiscal = addCents(
            customer.pendente_com_nota_fiscal,
            remaining,
          );
        } else {
          pendingWithoutInvoice = addCents(pendingWithoutInvoice, remaining);
          customer.pendente_sem_nota_fiscal = addCents(
            customer.pendente_sem_nota_fiscal,
            remaining,
          );
        }
      }

      for (const payment of yearlyPayments) {
        const monthIndex = Number(payment.data_pagamento.slice(5, 7)) - 1;
        if (!Number.isInteger(monthIndex) || monthIndex < 0 || monthIndex >= monthCount) {
          throw new Error("O banco contém uma data de pagamento inválida.");
        }
        months[monthIndex].valor_recebido = addCents(
          months[monthIndex].valor_recebido,
          payment.valor,
        );
        const monthField = payment.nota_fiscal_emitida
          ? "recebido_com_nota_fiscal"
          : "recebido_sem_nota_fiscal";
        months[monthIndex][monthField] = addCents(
          months[monthIndex][monthField],
          payment.valor,
        );
        months[monthIndex].pagamentos_count += 1;
        customer.valor_recebido = addCents(customer.valor_recebido, payment.valor);
        const customerReceiptField = payment.nota_fiscal_emitida
          ? "recebido_com_nota_fiscal"
          : "recebido_sem_nota_fiscal";
        customer[customerReceiptField] = addCents(
          customer[customerReceiptField],
          payment.valor,
        );
        customer.pagamentos_count += 1;
      }
      customers.set(receipt.cliente_id, customer);
    }

    const customerRows = [...customers.values()]
      .map((customer) => ({
        cliente_id: customer.cliente_id,
        nome: customer.nome,
        cpf: customer.cpf,
        valor_recebido: customer.valor_recebido,
        recebido_com_nota_fiscal: customer.recebido_com_nota_fiscal,
        recebido_sem_nota_fiscal: customer.recebido_sem_nota_fiscal,
        valor_contratado: customer.valor_contratado,
        contratado_com_nota_fiscal: customer.contratado_com_nota_fiscal,
        contratado_sem_nota_fiscal: customer.contratado_sem_nota_fiscal,
        saldo_pendente: customer.saldo_pendente,
        pendente_com_nota_fiscal: customer.pendente_com_nota_fiscal,
        pendente_sem_nota_fiscal: customer.pendente_sem_nota_fiscal,
        recibos_count: customer.recibos.size,
        pagamentos_count: customer.pagamentos_count,
      }))
      .sort((first, second) =>
        second.valor_recebido - first.valor_recebido ||
        first.nome.localeCompare(second.nome, "pt-BR") ||
        first.cliente_id - second.cliente_id,
      );

    const availableYears = this.getAvailableYears();
    return {
      ano_calendario: year,
      anos_disponiveis: [...new Set([new Date().getFullYear(), year, ...availableYears])]
        .sort((first, second) => second - first),
      resumo: {
        valor_contratado: valueContracted,
        contratado_com_nota_fiscal: contractedWithInvoice,
        contratado_sem_nota_fiscal: contractedWithoutInvoice,
        valor_recebido: months.reduce((sum, month) => addCents(sum, month.valor_recebido), 0),
        recebido_com_nota_fiscal: months.reduce(
          (sum, month) => addCents(sum, month.recebido_com_nota_fiscal),
          0,
        ),
        recebido_sem_nota_fiscal: months.reduce(
          (sum, month) => addCents(sum, month.recebido_sem_nota_fiscal),
          0,
        ),
        saldo_pendente: balancePending,
        pendente_com_nota_fiscal: pendingWithInvoice,
        pendente_sem_nota_fiscal: pendingWithoutInvoice,
        clientes_count: customerRows.length,
        recibos_count: includedReceiptIds.size,
      },
      meses: months,
      clientes: customerRows,
    };
  }

  private getAvailableYears(): number[] {
    const rows = this.getDb()
      .prepare(
        `SELECT DISTINCT CAST(substr(date_value, 1, 4) AS INTEGER) AS year
         FROM (
           SELECT criado_em AS date_value FROM recibos
           UNION ALL
           SELECT CAST(parcela_ano AS TEXT) || '-01-01' AS date_value FROM recibos
           UNION ALL
           SELECT data_pagamento AS date_value FROM recibo_pagamentos
         )
         WHERE CAST(substr(date_value, 1, 4) AS INTEGER) BETWEEN 1900 AND 9999
         ORDER BY year DESC`,
      )
      .all() as Array<{ year: number }>;
    return rows.map((row) => row.year);
  }
}

function isInYear(date: string, year: number): boolean {
  return date.slice(0, 4) === String(year);
}

function addCents(total: number, amount: number): number {
  const result = total + amount;
  if (!Number.isSafeInteger(result)) {
    throw new Error("O total do demonstrativo excede o limite financeiro permitido.");
  }
  return result;
}
