import type Database from "better-sqlite3";
import type { Customer, CustomerInput } from "../../shared/types";
import { digitsOnly, validateOptionalCpf } from "../../shared/validation";

const customerSelect = `
  SELECT c.*,
         COALESCE(receipt_totals.recibos_count, 0) AS recibos_count,
         COALESCE(receipt_totals.recibos_pendentes_count, 0) AS recibos_pendentes_count,
         COALESCE(receipt_totals.saldo_em_aberto, 0) AS saldo_em_aberto
  FROM clientes c
  LEFT JOIN (
    SELECT r.cliente_id,
           COUNT(*) AS recibos_count,
           SUM(CASE WHEN MAX(r.valor_pago, COALESCE(payment_totals.valor_pago, 0)) < r.valor_total
                    THEN 1 ELSE 0 END)
             AS recibos_pendentes_count,
           SUM(MAX(0, r.valor_total -
             MAX(r.valor_pago, COALESCE(payment_totals.valor_pago, 0)))) AS saldo_em_aberto
    FROM recibos r
    LEFT JOIN (
      SELECT recibo_id, SUM(valor) AS valor_pago
      FROM recibo_pagamentos
      GROUP BY recibo_id
    ) payment_totals ON payment_totals.recibo_id = r.id
    GROUP BY r.cliente_id
  ) receipt_totals ON receipt_totals.cliente_id = c.id`;

export class CustomerRepository {
  constructor(private readonly getDb: () => Database.Database) {}

  list(search: string): Customer[] {
    const term = `%${search.trim()}%`;
    const cpfTerm = `%${digitsOnly(search)}%`;
    return this.getDb()
      .prepare(
        `${customerSelect}
         WHERE c.nome LIKE @term OR (@cpfSearch <> '' AND c.cpf LIKE @cpfTerm)
            OR c.telefone LIKE @term OR c.endereco LIKE @term
         ORDER BY c.nome COLLATE NOCASE`,
      )
      .all({ term, cpfSearch: digitsOnly(search), cpfTerm }) as Customer[];
  }

  save(input: CustomerInput): Customer {
    if (!input || typeof input !== "object") {
      throw new Error("Os dados do cliente são inválidos.");
    }
    const nome = typeof input.nome === "string" ? input.nome.trim() : "";
    if (!nome) throw new Error("O nome do cliente é obrigatório.");
    if (typeof input.cpf !== "string") throw new Error("Informe um CPF válido.");
    if (
      typeof input.telefone !== "string" ||
      typeof input.endereco !== "string" ||
      (input.id !== undefined && (!Number.isSafeInteger(input.id) || input.id < 1))
    ) {
      throw new Error("Os dados do cliente são inválidos.");
    }
    const cpf = validateOptionalCpf(input.cpf);
    const db = this.getDb();
    const values = {
      nome,
      cpf,
      telefone: input.telefone.trim(),
      endereco: input.endereco.trim(),
    };

    if (input.id !== undefined) {
      const result = db
        .prepare(
          `UPDATE clientes
           SET nome = @nome, cpf = @cpf, telefone = @telefone, endereco = @endereco,
               updated_at = datetime('now')
           WHERE id = @id`,
        )
        .run({ ...values, id: input.id });
      if (result.changes === 0) throw new Error("Este cliente não foi encontrado.");
      return this.get(input.id);
    }

    const result = db
      .prepare(
        `INSERT INTO clientes (nome, cpf, telefone, endereco, created_at, updated_at)
         VALUES (@nome, @cpf, @telefone, @endereco, datetime('now'), datetime('now'))`,
      )
      .run(values);
    return this.get(Number(result.lastInsertRowid));
  }

  delete(id: number): void {
    const db = this.getDb();
    const linkedReceipts = db
      .prepare("SELECT COUNT(*) AS count FROM recibos WHERE cliente_id = ?")
      .get(id) as { count: number };
    if (linkedReceipts.count > 0) {
      throw new Error(
        "Este cliente tem recibos vinculados. O histórico será preservado e o cliente não pode ser excluído.",
      );
    }
    const result = db.prepare("DELETE FROM clientes WHERE id = ?").run(id);
    if (result.changes === 0) throw new Error("Este cliente não foi encontrado.");
  }

  private get(id: number): Customer {
    const customer = this.getDb()
      .prepare(
        `${customerSelect}
         WHERE c.id = @id`,
      )
      .get({ id }) as Customer | undefined;
    if (!customer) throw new Error("Este cliente não foi encontrado.");
    return customer;
  }
}
