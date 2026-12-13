import type Database from "better-sqlite3";
import type {
  CustomerReport,
  CustomerReportCalendar,
  CustomerReportFilters,
  ReportInvoiceFilter,
  CustomerReportPayment,
  CustomerReportReceipt,
} from "../../shared/types";
import { paymentMethods } from "../../shared/types";

const allowedMethods = new Set<string>(paymentMethods);

interface ReceiptRow {
  id: number;
  cliente_id: number;
  cliente_nome: string;
  cliente_cpf: string;
  descricao: string;
  criado_em: string;
  valor_total: number;
  valor_pago: number;
  nota_fiscal_emitida: number;
  parcela_artigo: "do" | "da";
  parcela_nome_aluno: string;
  parcela_mes: number;
  parcela_ano: number;
  pagamento_id: number | null;
  data_pagamento: string | null;
  pagamento_valor: number | null;
  forma_pagamento: string | null;
}

interface GroupedReceipt extends CustomerReportReceipt {
  hasRecordedPayments: boolean;
}

export class CustomerReportRepository {
  constructor(private readonly getDb: () => Database.Database) {}

  get(filters: CustomerReportFilters): CustomerReport {
    const normalized = validateFilters(filters);
    const where: string[] = [
      "COALESCE(r.parcela_ano, CAST(substr(r.criado_em, 1, 4) AS INTEGER)) = ?",
    ];
    const parameters: Array<number | string> = [normalized.ano_parcela];
    if (normalized.nota_fiscal !== "todas") {
      where.push("r.nota_fiscal_emitida = ?");
      parameters.push(normalized.nota_fiscal === "com_nf" ? 1 : 0);
    }
    if (normalized.cliente_ids.length) {
      where.push(`r.cliente_id IN (${normalized.cliente_ids.map(() => "?").join(", ")})`);
      parameters.push(...normalized.cliente_ids);
    }
    const rows = this.getDb()
      .prepare(
        `SELECT r.id, r.cliente_id, c.nome AS cliente_nome, c.cpf AS cliente_cpf,
                r.descricao, r.criado_em, r.valor_total, r.nota_fiscal_emitida,
                r.parcela_artigo, r.parcela_nome_aluno,
                COALESCE(r.parcela_mes, CAST(substr(r.criado_em, 6, 2) AS INTEGER)) AS parcela_mes,
                COALESCE(r.parcela_ano, CAST(substr(r.criado_em, 1, 4) AS INTEGER)) AS parcela_ano,
                MAX(r.valor_pago, COALESCE(payment_totals.valor_pago, 0)) AS valor_pago,
                p.id AS pagamento_id, p.data_pagamento, p.valor AS pagamento_valor,
                p.forma_pagamento
         FROM recibos r
         JOIN clientes c ON c.id = r.cliente_id
         LEFT JOIN (
           SELECT recibo_id, SUM(valor) AS valor_pago
           FROM recibo_pagamentos
           GROUP BY recibo_id
         ) payment_totals ON payment_totals.recibo_id = r.id
         LEFT JOIN recibo_pagamentos p ON p.recibo_id = r.id
         WHERE ${where.join(" AND ")}
         ORDER BY parcela_ano, parcela_mes, substr(r.criado_em, 1, 10), r.id,
                  p.data_pagamento, p.id`,
      )
      .all(...parameters) as ReceiptRow[];

    const grouped = new Map<number, GroupedReceipt>();
    for (const row of rows) {
      let receipt = grouped.get(row.id);
      if (!receipt) {
        receipt = {
          id: row.id,
          cliente_id: row.cliente_id,
          cliente_nome: row.cliente_nome,
          cliente_cpf: row.cliente_cpf,
          descricao: row.descricao,
          criado_em: row.criado_em,
          valor_total: row.valor_total,
          valor_pago: row.valor_pago,
          valor_falta: Math.max(0, row.valor_total - row.valor_pago),
          nota_fiscal_emitida: row.nota_fiscal_emitida === 1,
          parcela_artigo: row.parcela_artigo,
          parcela_nome_aluno: row.parcela_nome_aluno,
          parcela_mes: row.parcela_mes,
          parcela_ano: row.parcela_ano,
          pagamentos: [],
          hasRecordedPayments: row.pagamento_id !== null,
        };
        grouped.set(row.id, receipt);
      }

      if (row.pagamento_id !== null) {
        const method = paymentMethods.find((item) => item === row.forma_pagamento);
        if (!method || !row.data_pagamento || row.pagamento_valor === null) {
          throw new Error("O banco contém um pagamento inválido para o relatório.");
        }
        receipt.pagamentos.push({
          data_pagamento: row.data_pagamento,
          valor: row.pagamento_valor,
          forma_pagamento: method,
        });
      }
    }

    const filteredReceipts: CustomerReportReceipt[] = [];
    for (const receipt of grouped.values()) {
      const hasRecordedPayments = receipt.hasRecordedPayments;
      const detailedPaymentsTotal = receipt.pagamentos.reduce(
        (sum, payment) => sum + payment.valor,
        0,
      );
      const unitemizedPaid = Math.max(0, receipt.valor_pago - detailedPaymentsTotal);
      const sourcePayments: CustomerReportPayment[] = [...receipt.pagamentos];
      if (unitemizedPaid > 0) {
        sourcePayments.push({
          data_pagamento: parcelReferenceDate(receipt.parcela_ano, receipt.parcela_mes),
          valor: unitemizedPaid,
          forma_pagamento: null,
          sem_extrato: true,
        });
      }
      const payments = sourcePayments.filter((payment) => matchesFilters(payment, normalized));

      const hasDateFilter = Boolean(normalized.data_inicio || normalized.data_fim);
      const referenceDate = parcelReferenceDate(receipt.parcela_ano, receipt.parcela_mes);
      const matchesReferencePeriod =
        (!normalized.data_inicio || referenceDate >= normalized.data_inicio) &&
        (!normalized.data_fim || referenceDate <= normalized.data_fim);
      const isUnitemizedPending = !hasRecordedPayments && receipt.valor_pago === 0;
      const canShowWithoutMatchingPayment =
        normalized.forma_pagamento === "Todas" &&
        ((!hasDateFilter && sourcePayments.length === 0) ||
          (hasDateFilter && matchesReferencePeriod && isUnitemizedPending));

      if (
        (!payments.length && !canShowWithoutMatchingPayment)
      ) {
        continue;
      }
      if (
        normalized.situacao === "quitado" && receipt.valor_falta > 0 ||
        normalized.situacao === "pendente" && receipt.valor_falta === 0
      ) {
        continue;
      }
      receipt.pagamentos = payments;
      const { hasRecordedPayments: _hasRecordedPayments, ...reportReceipt } = receipt;
      filteredReceipts.push(reportReceipt);
    }
    filteredReceipts.sort(compareReceiptReference);

    const clientTotals = new Map<number, { name: string; paid: number }>();
    for (const receipt of filteredReceipts) {
      const current = clientTotals.get(receipt.cliente_id) ?? {
        name: receipt.cliente_nome,
        paid: 0,
      };
      current.paid = sumCents([
        current.paid,
        sumCents(receipt.pagamentos.map((payment) => payment.valor)),
      ]);
      clientTotals.set(receipt.cliente_id, current);
    }

    const rankedClients = [...clientTotals.entries()].sort((first, second) =>
      second[1].paid - first[1].paid ||
      first[1].name.localeCompare(second[1].name, "pt-BR") ||
      first[0] - second[0],
    );
    const includedClients = normalized.limite_clientes === null
      ? rankedClients
      : rankedClients.slice(0, normalized.limite_clientes);
    const includedClientIds = new Set(includedClients.map(([id]) => id));
    const receipts = filteredReceipts.filter((receipt) =>
      includedClientIds.has(receipt.cliente_id),
    );
    if (normalized.limite_clientes !== null) {
      const rank = new Map(includedClients.map(([id], index) => [id, index]));
      receipts.sort((first, second) =>
        (rank.get(first.cliente_id) ?? Number.MAX_SAFE_INTEGER) -
          (rank.get(second.cliente_id) ?? Number.MAX_SAFE_INTEGER) ||
        compareReceiptReference(first, second),
      );
    }

    const annualStatus = new Map<number, Map<number, Map<number, "quitado" | "pendente">>>();
    for (const receipt of grouped.values()) {
      if (!includedClientIds.has(receipt.cliente_id)) continue;
      const year = receipt.parcela_ano;
      const month = receipt.parcela_mes;
      if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
        continue;
      }
      let customerYears = annualStatus.get(receipt.cliente_id);
      if (!customerYears) {
        customerYears = new Map();
        annualStatus.set(receipt.cliente_id, customerYears);
      }
      let months = customerYears.get(year);
      if (!months) {
        months = new Map();
        customerYears.set(year, months);
      }
      const currentStatus = months.get(month);
      months.set(
        month,
        currentStatus === "pendente" || receipt.valor_falta > 0 ? "pendente" : "quitado",
      );
    }

    const calendarYears = this.getCalendarYears();
    const calendars: CustomerReportCalendar[] = includedClients.flatMap(([customerId]) =>
      [normalized.ano_parcela].map((year) => ({
        cliente_id: customerId,
        ano: year,
        meses: Array.from({ length: 12 }, (_, index) =>
          annualStatus.get(customerId)?.get(year)?.get(index + 1) ?? "sem_recibo",
        ),
      })),
    );

    return {
      filtros: normalized,
      recibos: receipts,
      clientes_incluidos: includedClients.length,
      calendario_anos: calendarYears,
      calendarios: calendars,
      valor_total_contratado: sumCents(receipts.map((receipt) => receipt.valor_total)),
      contratado_com_nota_fiscal: sumCents(
        receipts.filter((receipt) => receipt.nota_fiscal_emitida).map((receipt) => receipt.valor_total),
      ),
      contratado_sem_nota_fiscal: sumCents(
        receipts.filter((receipt) => !receipt.nota_fiscal_emitida).map((receipt) => receipt.valor_total),
      ),
      valor_pago_no_periodo: sumCents(
        receipts.flatMap((receipt) => receipt.pagamentos.map((payment) => payment.valor)),
      ),
      pago_com_nota_fiscal: sumCents(
        receipts.filter((receipt) => receipt.nota_fiscal_emitida)
          .flatMap((receipt) => receipt.pagamentos.map((payment) => payment.valor)),
      ),
      pago_sem_nota_fiscal: sumCents(
        receipts.filter((receipt) => !receipt.nota_fiscal_emitida)
          .flatMap((receipt) => receipt.pagamentos.map((payment) => payment.valor)),
      ),
      valor_em_aberto: sumCents(receipts.map((receipt) => receipt.valor_falta)),
      em_aberto_com_nota_fiscal: sumCents(
        receipts.filter((receipt) => receipt.nota_fiscal_emitida).map((receipt) => receipt.valor_falta),
      ),
      em_aberto_sem_nota_fiscal: sumCents(
        receipts.filter((receipt) => !receipt.nota_fiscal_emitida).map((receipt) => receipt.valor_falta),
      ),
    };
  }

  private getCalendarYears(): number[] {
    const rows = this.getDb()
      .prepare(
        `SELECT DISTINCT COALESCE(
           parcela_ano, CAST(substr(criado_em, 1, 4) AS INTEGER)
         ) AS year
         FROM recibos
         WHERE COALESCE(parcela_ano, CAST(substr(criado_em, 1, 4) AS INTEGER))
           BETWEEN 1900 AND 9999
         ORDER BY year DESC`,
      )
      .all() as Array<{ year: number }>;
    return [...new Set([new Date().getFullYear(), ...rows.map((row) => row.year)])]
      .sort((first, second) => second - first);
  }
}

function validateFilters(filters: CustomerReportFilters): CustomerReportFilters {
  if (!filters || typeof filters !== "object") {
    throw new Error("Os filtros do relatório são inválidos.");
  }
  if (!Array.isArray(filters.cliente_ids) || filters.cliente_ids.length > 500) {
    throw new Error("A seleção de clientes é inválida ou excede o limite.");
  }
  if (
    !Number.isSafeInteger(filters.ano_parcela) ||
    filters.ano_parcela < 1900 ||
    filters.ano_parcela > 9999
  ) {
    throw new Error("Selecione um ano de parcela válido.");
  }
  const clienteIds = [...new Set(filters.cliente_ids)];
  if (clienteIds.some((id) => !Number.isSafeInteger(id) || id < 1)) {
    throw new Error("A seleção de clientes contém um item inválido.");
  }
  const limiteClientes = filters.limite_clientes;
  if (
    limiteClientes !== null &&
    (!Number.isSafeInteger(limiteClientes) || limiteClientes < 1 || limiteClientes > 500)
  ) {
    throw new Error("O limite deve ser um número inteiro entre 1 e 500.");
  }
  const dataInicio = validateDateFilter(filters.data_inicio, "inicial");
  const dataFim = validateDateFilter(filters.data_fim, "final");
  if (dataInicio && dataFim && dataInicio > dataFim) {
    throw new Error("A data inicial não pode ser posterior à data final.");
  }
  if (
    filters.forma_pagamento !== "Todas" &&
    !allowedMethods.has(filters.forma_pagamento)
  ) {
    throw new Error("A forma de pagamento selecionada é inválida.");
  }
  if (!["todos", "quitado", "pendente"].includes(filters.situacao)) {
    throw new Error("A situação selecionada é inválida.");
  }
  if (!["todas", "com_nf", "sem_nf"].includes(filters.nota_fiscal)) {
    throw new Error("O filtro de nota fiscal selecionado é inválido.");
  }
  return {
    ano_parcela: filters.ano_parcela,
    cliente_ids: clienteIds,
    limite_clientes: limiteClientes,
    data_inicio: dataInicio,
    data_fim: dataFim,
    forma_pagamento: filters.forma_pagamento,
    situacao: filters.situacao,
    nota_fiscal: filters.nota_fiscal,
  };
}

function validateDateFilter(value: string, label: string): string {
  if (typeof value !== "string") throw new Error(`A data ${label} do relatório é inválida.`);
  if (value === "") return "";
  if (!isValidDate(value)) throw new Error(`A data ${label} do relatório é inválida.`);
  return value;
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function matchesFilters(
  payment: CustomerReportPayment,
  filters: CustomerReportFilters,
): boolean {
  return (
    (!filters.data_inicio || payment.data_pagamento >= filters.data_inicio) &&
    (!filters.data_fim || payment.data_pagamento <= filters.data_fim) &&
    (filters.forma_pagamento === "Todas" ||
      payment.forma_pagamento === filters.forma_pagamento)
  );
}

function parcelReferenceDate(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

function compareReceiptReference(
  first: CustomerReportReceipt,
  second: CustomerReportReceipt,
): number {
  return first.parcela_ano - second.parcela_ano ||
    first.parcela_mes - second.parcela_mes ||
    first.criado_em.slice(0, 10).localeCompare(second.criado_em.slice(0, 10)) ||
    first.id - second.id;
}

function sumCents(values: number[]): number {
  return values.reduce((total, value) => {
    const result = total + value;
    if (!Number.isSafeInteger(result)) {
      throw new Error("O total do relatório excede o limite financeiro permitido.");
    }
    return result;
  }, 0);
}
