import type Database from "better-sqlite3";
import type {
  ReceiptDetails,
  ReceiptInput,
  ReceiptPaymentInput,
  ReceiptSummary,
} from "../../shared/types";
import { paymentMethods } from "../../shared/types";

const validPaymentMethods = new Set<string>(paymentMethods);

type ReceiptSummaryRow = Omit<ReceiptSummary, "empresa_assinou" | "nota_fiscal_emitida"> & {
  empresa_assinou: number;
  nota_fiscal_emitida: number;
};

export class ReceiptRepository {
  constructor(private readonly getDb: () => Database.Database) {}

  list(): ReceiptSummary[] {
    const rows = this.getDb()
      .prepare(
        `SELECT r.id, r.cliente_id, c.nome AS cliente_nome, r.descricao,
                r.valor_total, r.nota_fiscal_emitida,
                r.parcela_artigo, r.parcela_nome_aluno, r.parcela_mes, r.parcela_ano,
                MAX(r.valor_pago, COALESCE(payment_totals.valor_pago, 0)) AS valor_pago,
                CASE WHEN MAX(r.valor_pago, COALESCE(payment_totals.valor_pago, 0)) >= r.valor_total
                     THEN 'QUITADO' ELSE 'PENDENTE' END AS status_pagamento,
                r.status_assinatura, r.empresa_assinou, r.empresa_assinada_em,
                r.assinatura_cliente_path, r.assinado_em,
                r.criado_em, r.pdf_path,
                COALESCE(payment_totals.pagamentos_count, 0) AS pagamentos_count
         FROM recibos r
         JOIN clientes c ON c.id = r.cliente_id
         LEFT JOIN (
           SELECT recibo_id, SUM(valor) AS valor_pago, COUNT(*) AS pagamentos_count
           FROM recibo_pagamentos
           GROUP BY recibo_id
         ) payment_totals ON payment_totals.recibo_id = r.id
         ORDER BY r.criado_em DESC, r.id DESC`,
      )
      .all() as ReceiptSummaryRow[];
    return rows.map((row) => ({
      ...row,
      empresa_assinou: row.empresa_assinou === 1,
      nota_fiscal_emitida: row.nota_fiscal_emitida === 1,
    }));
  }

  get(id: number): ReceiptDetails {
    const db = this.getDb();
    const row = db
      .prepare(
        `SELECT r.id, r.cliente_id, c.nome AS cliente_nome, c.cpf AS cliente_cpf,
                r.descricao, r.valor_total, r.nota_fiscal_emitida,
                r.parcela_artigo, r.parcela_nome_aluno, r.parcela_mes, r.parcela_ano,
                MAX(
                  r.valor_pago,
                  COALESCE(
                    (SELECT SUM(p.valor) FROM recibo_pagamentos p WHERE p.recibo_id = r.id),
                    0
                  )
                ) AS valor_pago,
                CASE WHEN MAX(
                       r.valor_pago,
                       COALESCE(
                         (SELECT SUM(p.valor) FROM recibo_pagamentos p WHERE p.recibo_id = r.id),
                         0
                       )
                     ) >= r.valor_total
                     THEN 'QUITADO' ELSE 'PENDENTE' END AS status_pagamento,
                r.status_assinatura, r.empresa_assinou, r.empresa_assinada_em,
                r.assinatura_cliente_path, r.assinado_em,
                r.criado_em, r.pdf_path,
                c.telefone AS cliente_telefone, c.endereco AS cliente_endereco
         FROM recibos r
         JOIN clientes c ON c.id = r.cliente_id
         WHERE r.id = ?`,
      )
      .get(id) as (
        Omit<ReceiptDetails, "empresa_assinou" | "nota_fiscal_emitida"> & {
          empresa_assinou: number;
          nota_fiscal_emitida: number;
        }
      ) | undefined;
    if (!row) throw new Error("Este recibo não foi encontrado.");
    const receipt: ReceiptDetails = {
      ...row,
      empresa_assinou: row.empresa_assinou === 1,
      nota_fiscal_emitida: row.nota_fiscal_emitida === 1,
      pagamentos: [],
    };
    receipt.pagamentos = db
      .prepare(
        `SELECT id, recibo_id, data_pagamento, valor, forma_pagamento
         FROM recibo_pagamentos
         WHERE recibo_id = ?
         ORDER BY data_pagamento, id`,
      )
      .all(id) as ReceiptDetails["pagamentos"];
    return receipt;
  }

  setSignatureStatus(id: number, party: "empresa" | "cliente", signed: boolean): ReceiptDetails {
    if (!Number.isSafeInteger(id) || id < 1) throw new Error("Recibo inválido.");
    if ((party !== "empresa" && party !== "cliente") || typeof signed !== "boolean") {
      throw new Error("O estado da assinatura é inválido.");
    }

    const db = this.getDb();
    const value = signed ? 1 : 0;
    const updateAndRead = db.transaction(() => {
      const result = party === "empresa"
        ? db.prepare(
            `UPDATE recibos
             SET empresa_assinou = ?,
                 empresa_assinada_em = CASE
                   WHEN ? = 1 THEN COALESCE(empresa_assinada_em, datetime('now', 'localtime'))
                   ELSE NULL
                 END,
                 pdf_path = NULL
             WHERE id = ?`,
          ).run(value, value, id)
        : db.prepare(
            `UPDATE recibos
             SET status_assinatura = CASE WHEN ? = 1 THEN 'ASSINADO' ELSE 'PENDENTE' END,
                 assinado_em = CASE
                   WHEN ? = 1 THEN COALESCE(assinado_em, datetime('now', 'localtime'))
                   ELSE NULL
                 END,
                 pdf_path = NULL
             WHERE id = ?`,
          ).run(value, value, id);
      if (result.changes === 0) throw new Error("Este recibo não foi encontrado.");
      return this.get(id);
    });
    return updateAndRead();
  }

  save(input: ReceiptInput): number {
    if (!input || !Number.isSafeInteger(input.cliente_id) || input.cliente_id < 1) {
      throw new Error("Selecione um cliente cadastrado.");
    }
    const descricao = typeof input.descricao === "string" ? input.descricao.trim() : "";
    if (!descricao) throw new Error("A descrição do serviço é obrigatória.");
    if (descricao.length > 4000) throw new Error("A descrição deve ter até 4.000 caracteres.");
    if (!isPositiveInteger(input.valor_total)) {
      throw new Error("O valor total precisa ser maior que zero.");
    }
    if (typeof input.nota_fiscal_emitida !== "boolean") {
      throw new Error("Informe se foi emitida nota fiscal para este recibo.");
    }
    if (
      (input.parcela_artigo !== "do" && input.parcela_artigo !== "da") ||
      typeof input.parcela_nome_aluno !== "string" ||
      input.parcela_nome_aluno.trim().length > 200 ||
      !Number.isSafeInteger(input.parcela_mes) ||
      input.parcela_mes < 1 ||
      input.parcela_mes > 12 ||
      !Number.isSafeInteger(input.parcela_ano) ||
      input.parcela_ano < 1900 ||
      input.parcela_ano > 9999
    ) {
      throw new Error("Confira a referência da parcela, incluindo mês e ano.");
    }
    if (!Array.isArray(input.pagamentos)) {
      throw new Error("O extrato de pagamentos é inválido.");
    }

    const payments = input.pagamentos.map(validatePayment);
    const paymentSum = payments.reduce((sum, payment) => sum + payment.valor, 0);
    if (!Number.isSafeInteger(paymentSum)) {
      throw new Error("A soma dos pagamentos excede o limite permitido.");
    }
    const paid = input.valor_pago;
    if (!Number.isSafeInteger(paid) || paid < 0) {
      throw new Error("Informe um valor pago válido.");
    }
    if (paid < paymentSum) {
      throw new Error("O valor pago informado não pode ser menor que a soma do extrato.");
    }

    const db = this.getDb();
    const saveTransaction = db.transaction(() => {
      const customer = db
        .prepare("SELECT id FROM clientes WHERE id = ?")
        .get(input.cliente_id);
      if (!customer) throw new Error("O cliente selecionado não foi encontrado.");

      let receiptId: number;
      if (input.id !== undefined) {
        if (!Number.isSafeInteger(input.id) || input.id < 1) {
          throw new Error("O recibo selecionado é inválido.");
        }
        const existing = db
          .prepare("SELECT status_assinatura, empresa_assinou FROM recibos WHERE id = ?")
          .get(input.id) as
          | { status_assinatura: "PENDENTE" | "ASSINADO"; empresa_assinou: number }
          | undefined;
        if (!existing) throw new Error("Este recibo não foi encontrado.");
        if (existing.status_assinatura === "ASSINADO" || existing.empresa_assinou === 1) {
          throw new Error("Desmarque as assinaturas antes de alterar este recibo.");
        }
        db.prepare(
          `UPDATE recibos
           SET cliente_id = ?, descricao = ?, valor_total = ?, valor_pago = ?,
               nota_fiscal_emitida = ?, parcela_artigo = ?, parcela_nome_aluno = ?,
               parcela_mes = ?, parcela_ano = ?,
               pdf_path = NULL
           WHERE id = ?`,
        ).run(
          input.cliente_id,
          descricao,
          input.valor_total,
          paid,
          input.nota_fiscal_emitida ? 1 : 0,
          input.parcela_artigo,
          input.parcela_nome_aluno.trim(),
          input.parcela_mes,
          input.parcela_ano,
          input.id,
        );
        db.prepare("DELETE FROM recibo_pagamentos WHERE recibo_id = ?").run(input.id);
        receiptId = input.id;
      } else {
        const result = db.prepare(
          `INSERT INTO recibos
            (cliente_id, descricao, valor_total, valor_pago, nota_fiscal_emitida,
             parcela_artigo, parcela_nome_aluno, parcela_mes, parcela_ano,
             status_assinatura, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDENTE', datetime('now'))`,
        ).run(
          input.cliente_id,
          descricao,
          input.valor_total,
          paid,
          input.nota_fiscal_emitida ? 1 : 0,
          input.parcela_artigo,
          input.parcela_nome_aluno.trim(),
          input.parcela_mes,
          input.parcela_ano,
        );
        receiptId = Number(result.lastInsertRowid);
      }

      const insertPayment = db.prepare(
        `INSERT INTO recibo_pagamentos
          (recibo_id, data_pagamento, valor, forma_pagamento)
         VALUES (?, ?, ?, ?)`,
      );
      for (const payment of payments) {
        insertPayment.run(
          receiptId,
          payment.data_pagamento,
          payment.valor,
          payment.forma_pagamento,
        );
      }
      return receiptId;
    });

    return saveTransaction();
  }

  setPdfPath(id: number, fileName: string): void {
    const result = this.getDb()
      .prepare("UPDATE recibos SET pdf_path = ? WHERE id = ?")
      .run(fileName, id);
    if (result.changes === 0) throw new Error("Este recibo não foi encontrado.");
  }

}

function isPositiveInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function validatePayment(payment: ReceiptPaymentInput): ReceiptPaymentInput {
  if (
    !payment ||
    !isValidPaymentDate(payment.data_pagamento) ||
    !isPositiveInteger(payment.valor) ||
    !validPaymentMethods.has(payment.forma_pagamento)
  ) {
    throw new Error("Confira a data, o valor e a forma de cada pagamento.");
  }
  return payment;
}

function isValidPaymentDate(value: string): boolean {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

