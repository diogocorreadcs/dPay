import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { parseTransportDescription } from "../../shared/transportDescription";

export interface AppPaths {
  root: string;
  database: string;
  media: string;
  pdfs: string;
  backups: string;
}

const schema = `
  CREATE TABLE IF NOT EXISTS empresa (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    nome_fantasia TEXT NOT NULL DEFAULT '',
    razao_social TEXT NOT NULL DEFAULT '',
    cnpj TEXT NOT NULL DEFAULT '',
    telefone TEXT NOT NULL DEFAULT '',
    logo_path TEXT,
    assinatura_empresa_path TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS clientes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL CHECK (length(trim(nome)) > 0),
    cpf TEXT NOT NULL DEFAULT '',
    telefone TEXT NOT NULL DEFAULT '',
    endereco TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS recibos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
    descricao TEXT NOT NULL,
    valor_total INTEGER NOT NULL CHECK (valor_total > 0),
    valor_pago INTEGER NOT NULL DEFAULT 0 CHECK (valor_pago >= 0),
    nota_fiscal_emitida INTEGER NOT NULL DEFAULT 0 CHECK (nota_fiscal_emitida IN (0, 1)),
    parcela_artigo TEXT CHECK (parcela_artigo IN ('do', 'da')),
    parcela_nome_aluno TEXT,
    parcela_mes INTEGER CHECK (parcela_mes BETWEEN 1 AND 12),
    parcela_ano INTEGER CHECK (parcela_ano BETWEEN 1900 AND 9999),
    status_assinatura TEXT NOT NULL DEFAULT 'PENDENTE'
      CHECK (status_assinatura IN ('PENDENTE', 'ASSINADO')),
    empresa_assinou INTEGER NOT NULL DEFAULT 0 CHECK (empresa_assinou IN (0, 1)),
    empresa_assinada_em TEXT,
    assinatura_cliente_path TEXT,
    assinado_em TEXT,
    criado_em TEXT NOT NULL,
    pdf_path TEXT
  );

  CREATE TABLE IF NOT EXISTS recibo_pagamentos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    recibo_id INTEGER NOT NULL REFERENCES recibos(id) ON DELETE CASCADE,
    data_pagamento TEXT NOT NULL,
    valor INTEGER NOT NULL CHECK (valor > 0),
    forma_pagamento TEXT NOT NULL
  );

  INSERT OR IGNORE INTO empresa
    (id, nome_fantasia, razao_social, cnpj, telefone, updated_at)
  VALUES (1, '', '', '', '', datetime('now'));
`;

export function createAppPaths(appDataPath: string): AppPaths {
  const root = path.join(appDataPath, "dPay");
  return {
    root,
    database: path.join(root, "dpay.db"),
    media: path.join(root, "media"),
    pdfs: path.join(root, "pdfs"),
    backups: path.join(root, "backups"),
  };
}

export function openDatabase(filePath: string): Database.Database {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const db = new Database(filePath);
  db.pragma("foreign_keys = ON");
  db.pragma("journal_mode = WAL");
  db.exec(schema);
  const receiptColumns = db.pragma("table_info(recibos)") as Array<{ name: string }>;
  if (!receiptColumns.some((column) => column.name === "pdf_path")) {
    db.exec("ALTER TABLE recibos ADD COLUMN pdf_path TEXT");
  }
  const customerColumns = db.pragma("table_info(clientes)") as Array<{ name: string }>;
  if (!customerColumns.some((column) => column.name === "cpf")) {
    db.exec("ALTER TABLE clientes ADD COLUMN cpf TEXT NOT NULL DEFAULT ''");
  }
  ensureReceiptInvoiceColumn(db);
  ensureReceiptInstallmentColumns(db);
  if (receiptColumns.some((column) => column.name === "token_assinatura")) {
    removeOnlineSignatureToken(db);
  }
  ensureReceiptSignatureColumns(db);
  reconcileReceiptPayments(db);
  return db;
}

function ensureReceiptSignatureColumns(db: Database.Database): void {
  const columns = db.pragma("table_info(recibos)") as Array<{ name: string }>;
  const names = new Set(columns.map((column) => column.name));
  if (names.has("empresa_assinou") && names.has("empresa_assinada_em")) return;

  db.transaction(() => {
    if (!names.has("empresa_assinou")) {
      db.exec(
        "ALTER TABLE recibos ADD COLUMN empresa_assinou INTEGER NOT NULL DEFAULT 0 CHECK (empresa_assinou IN (0, 1))",
      );
    }
    if (!names.has("empresa_assinada_em")) {
      db.exec("ALTER TABLE recibos ADD COLUMN empresa_assinada_em TEXT");
    }
    db.prepare(
      `UPDATE recibos
       SET status_assinatura = 'ASSINADO'
       WHERE status_assinatura = 'PENDENTE'
         AND assinatura_cliente_path IS NOT NULL`,
    ).run();
  })();
}

function ensureReceiptInvoiceColumn(db: Database.Database): void {
  const columns = db.pragma("table_info(recibos)") as Array<{ name: string }>;
  if (columns.some((column) => column.name === "nota_fiscal_emitida")) return;
  db.transaction(() => {
    db.exec(
      "ALTER TABLE recibos ADD COLUMN nota_fiscal_emitida INTEGER NOT NULL DEFAULT 0 CHECK (nota_fiscal_emitida IN (0, 1))",
    );
    db.exec("UPDATE recibos SET pdf_path = NULL WHERE pdf_path IS NOT NULL");
  })();
}

function ensureReceiptInstallmentColumns(db: Database.Database): void {
  const columns = db.pragma("table_info(recibos)") as Array<{ name: string }>;
  const names = new Set(columns.map((column) => column.name));
  const missingColumns = [
    ["parcela_artigo", "TEXT CHECK (parcela_artigo IN ('do', 'da'))"],
    ["parcela_nome_aluno", "TEXT"],
    ["parcela_mes", "INTEGER CHECK (parcela_mes BETWEEN 1 AND 12)"],
    ["parcela_ano", "INTEGER CHECK (parcela_ano BETWEEN 1900 AND 9999)"],
  ] as const;
  const shouldInvalidatePdfs = missingColumns.some(([name]) => !names.has(name));
  const missingDefinition = missingColumns
    .filter(([name]) => !names.has(name))
    .map(([name, definition]) => `ALTER TABLE recibos ADD COLUMN ${name} ${definition};`)
    .join("\n");

  db.transaction(() => {
    if (missingDefinition) db.exec(missingDefinition);
    if (shouldInvalidatePdfs) {
      db.exec("UPDATE recibos SET pdf_path = NULL WHERE pdf_path IS NOT NULL");
    }

    const receipts = db.prepare(
      `SELECT id, descricao, criado_em, parcela_artigo, parcela_nome_aluno,
              parcela_mes, parcela_ano
       FROM recibos`,
    ).all() as Array<{
      id: number;
      descricao: string;
      criado_em: string;
      parcela_artigo: string | null;
      parcela_nome_aluno: string | null;
      parcela_mes: number | null;
      parcela_ano: number | null;
    }>;
    const update = db.prepare(
      `UPDATE recibos
       SET parcela_artigo = ?, parcela_nome_aluno = ?, parcela_mes = ?, parcela_ano = ?
       WHERE id = ?`,
    );
    for (const receipt of receipts) {
      const parsed = parseTransportDescription(receipt.descricao);
      const createdDate = /^(\d{4})-(\d{2})-\d{2}/.exec(receipt.criado_em);
      const inferredYear = Number(createdDate?.[1]);
      const inferredMonth = Number(createdDate?.[2]);
      const article = receipt.parcela_artigo === "da" || receipt.parcela_artigo === "do"
        ? receipt.parcela_artigo
        : parsed?.article ?? "do";
      const studentName = receipt.parcela_nome_aluno ?? parsed?.studentName ?? "";
      const month = receipt.parcela_mes && receipt.parcela_mes >= 1 && receipt.parcela_mes <= 12
        ? receipt.parcela_mes
        : parsed?.month ?? inferredMonth;
      const year = receipt.parcela_ano && receipt.parcela_ano >= 1900 && receipt.parcela_ano <= 9999
        ? receipt.parcela_ano
        : parsed?.year ?? inferredYear;
      if (!Number.isInteger(month) || month < 1 || month > 12 ||
          !Number.isInteger(year) || year < 1900 || year > 9999) {
        throw new Error(`Não foi possível determinar a referência da parcela do recibo ${receipt.id}.`);
      }
      if (
        receipt.parcela_artigo !== article ||
        receipt.parcela_nome_aluno !== studentName ||
        receipt.parcela_mes !== month ||
        receipt.parcela_ano !== year
      ) {
        update.run(article, studentName, month, year, receipt.id);
      }
    }
  })();
}

function reconcileReceiptPayments(db: Database.Database): void {
  db.transaction(() => {
    db.prepare(
      `UPDATE recibos
       SET valor_pago = (
             SELECT SUM(p.valor)
             FROM recibo_pagamentos p
             WHERE p.recibo_id = recibos.id
           ),
           pdf_path = NULL
       WHERE EXISTS (
         SELECT 1 FROM recibo_pagamentos p WHERE p.recibo_id = recibos.id
       )
       AND valor_pago <> (
         SELECT SUM(p.valor)
         FROM recibo_pagamentos p
         WHERE p.recibo_id = recibos.id
       )`,
    ).run();
  })();
}

function removeOnlineSignatureToken(db: Database.Database): void {
  const previousColumns = db.pragma("table_info(recibos)") as Array<{ name: string }>;
  const previousNames = new Set(previousColumns.map((column) => column.name));
  const hadInvoiceColumn = previousNames.has("nota_fiscal_emitida");
  const invoiceValue = hadInvoiceColumn ? "nota_fiscal_emitida" : "0";
  const companySignedValue = previousNames.has("empresa_assinou") ? "empresa_assinou" : "0";
  const companySignedAtValue = previousNames.has("empresa_assinada_em")
    ? "empresa_assinada_em"
    : "NULL";
  const installmentValues = [
    "parcela_artigo",
    "parcela_nome_aluno",
    "parcela_mes",
    "parcela_ano",
  ].map((column) => previousNames.has(column) ? column : "NULL");
  db.pragma("foreign_keys = OFF");
  try {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE recibos_local_only (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
          descricao TEXT NOT NULL,
          valor_total INTEGER NOT NULL CHECK (valor_total > 0),
          valor_pago INTEGER NOT NULL DEFAULT 0 CHECK (valor_pago >= 0),
          nota_fiscal_emitida INTEGER NOT NULL DEFAULT 0 CHECK (nota_fiscal_emitida IN (0, 1)),
          parcela_artigo TEXT CHECK (parcela_artigo IN ('do', 'da')),
          parcela_nome_aluno TEXT,
          parcela_mes INTEGER CHECK (parcela_mes BETWEEN 1 AND 12),
          parcela_ano INTEGER CHECK (parcela_ano BETWEEN 1900 AND 9999),
          status_assinatura TEXT NOT NULL DEFAULT 'PENDENTE'
            CHECK (status_assinatura IN ('PENDENTE', 'ASSINADO')),
          empresa_assinou INTEGER NOT NULL DEFAULT 0 CHECK (empresa_assinou IN (0, 1)),
          empresa_assinada_em TEXT,
          assinatura_cliente_path TEXT,
          assinado_em TEXT,
          criado_em TEXT NOT NULL,
          pdf_path TEXT
        );
        INSERT INTO recibos_local_only (
          id, cliente_id, descricao, valor_total, valor_pago, nota_fiscal_emitida,
          parcela_artigo, parcela_nome_aluno, parcela_mes, parcela_ano, status_assinatura,
          empresa_assinou, empresa_assinada_em, assinatura_cliente_path, assinado_em,
          criado_em, pdf_path
        )
        SELECT id, cliente_id, descricao, valor_total, valor_pago, ${invoiceValue},
               ${installmentValues.join(", ")}, status_assinatura,
               ${companySignedValue}, ${companySignedAtValue},
               assinatura_cliente_path, assinado_em, criado_em, pdf_path
        FROM recibos;
        DROP TABLE recibos;
        ALTER TABLE recibos_local_only RENAME TO recibos;
      `);
    })();
  } finally {
    db.pragma("foreign_keys = ON");
  }
  const violations = db.pragma("foreign_key_check") as Array<Record<string, unknown>>;
  if (violations.length > 0) {
    throw new Error("A migração local de recibos encontrou referências inválidas.");
  }
}
