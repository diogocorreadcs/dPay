const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (module, fileName) => {
  const source = fs.readFileSync(fileName, "utf8");
  const result = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  module._compile(result.outputText, fileName);
};

const { openDatabase } = require("../src/main/database/connection.ts");
const { CustomerRepository } = require("../src/main/repositories/customerRepository.ts");
const { CustomerReportRepository } = require("../src/main/repositories/customerReportRepository.ts");
const { ReceiptRepository } = require("../src/main/repositories/receiptRepository.ts");
const { readLastBackupExport, writeLastBackupExport } = require("../src/main/services/backupMetadata.ts");
const { nextInstallment, updateInstallmentDescription } = require("../src/shared/transportDescription.ts");
const { toWhatsAppPhoneNumber } = require("../src/shared/validation.ts");

function withDatabase(run) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "dpay-regression-"));
  const db = openDatabase(path.join(directory, "dpay.db"));
  try {
    run(db);
  } finally {
    if (db.open) db.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

function addCustomer(db, name = "Família Silva") {
  return new CustomerRepository(() => db).save({
    nome: name,
    cpf: "",
    telefone: "",
    endereco: "",
  });
}

function saveReceipt(repository, clientId, fields) {
  return repository.save({
    cliente_id: clientId,
    descricao: fields.description || "Transporte escolar",
    valor_total: fields.total,
    valor_pago: fields.paid || 0,
    nota_fiscal_emitida: fields.invoice || false,
    parcela_artigo: "do",
    parcela_nome_aluno: "Rafael",
    parcela_mes: fields.month,
    parcela_ano: fields.year,
    pagamentos: fields.payments || [],
  });
}

function reportFilters(year, invoice = "todas") {
  return {
    ano_parcela: year,
    cliente_ids: [],
    limite_clientes: null,
    data_inicio: "",
    data_fim: "",
    forma_pagamento: "Todas",
    situacao: "todos",
    nota_fiscal: invoice,
  };
}

test("customer report strictly filters parcel year, invoice and sorts January through December", () => {
  withDatabase((db) => {
    const customer = addCustomer(db);
    const receipts = new ReceiptRepository(() => db);
    const jan = saveReceipt(receipts, customer.id, { month: 1, year: 2026, total: 10_000 });
    const feb = saveReceipt(receipts, customer.id, {
      month: 2,
      year: 2026,
      total: 20_000,
      paid: 5_000,
      invoice: true,
      payments: [{
        data_pagamento: "2027-01-08",
        valor: 5_000,
        forma_pagamento: "Pix",
      }],
    });
    const dec = saveReceipt(receipts, customer.id, {
      month: 12,
      year: 2026,
      total: 7_000,
      paid: 7_000,
      invoice: true,
      payments: [{
        data_pagamento: "2026-12-10",
        valor: 7_000,
        forma_pagamento: "Dinheiro",
      }],
    });
    const legacy = saveReceipt(receipts, customer.id, { month: 3, year: 2026, total: 3_000 });
    db.prepare(
      "UPDATE recibos SET parcela_mes = NULL, parcela_ano = NULL, criado_em = ? WHERE id = ?",
    ).run("2026-03-05 12:00:00", legacy);
    saveReceipt(receipts, customer.id, { month: 1, year: 2027, total: 50_000, invoice: true });
    saveReceipt(receipts, customer.id, { month: 1, year: 2029, total: 60_000 });

    const repository = new CustomerReportRepository(() => db);
    const report = repository.get(reportFilters(2026));
    assert.deepEqual(report.recibos.map((receipt) => receipt.parcela_mes), [1, 2, 3, 12]);
    assert.deepEqual(report.recibos.map((receipt) => receipt.id), [jan, feb, legacy, dec]);
    assert.deepEqual(report.calendario_anos, [2029, 2027, 2026]);
    assert.deepEqual(report.calendarios.map((calendar) => calendar.ano), [2026]);
    assert.deepEqual(
      report.calendarios[0].meses.filter((status) => status !== "sem_recibo"),
      ["pendente", "pendente", "pendente", "quitado"],
    );
    assert.equal(report.valor_total_contratado, 40_000);
    assert.equal(report.contratado_com_nota_fiscal, 27_000);
    assert.equal(report.contratado_sem_nota_fiscal, 13_000);
    assert.equal(report.valor_pago_no_periodo, 12_000);
    assert.equal(report.pago_com_nota_fiscal, 12_000);
    assert.equal(report.em_aberto_sem_nota_fiscal, 13_000);

    const withoutInvoice = repository.get(reportFilters(2026, "sem_nf"));
    assert.deepEqual(withoutInvoice.recibos.map((receipt) => receipt.id), [jan, legacy]);
    const withInvoice = repository.get(reportFilters(2026, "com_nf"));
    assert.deepEqual(withInvoice.recibos.map((receipt) => receipt.id), [feb, dec]);
  });
});

test("remaining balance can be completed while retaining unitemized paid value", () => {
  withDatabase((db) => {
    const customer = addCustomer(db);
    const receipts = new ReceiptRepository(() => db);
    const id = saveReceipt(receipts, customer.id, {
      month: 6,
      year: 2026,
      total: 10_000,
      paid: 3_000,
    });
    receipts.save({
      id,
      cliente_id: customer.id,
      descricao: "Transporte escolar",
      valor_total: 10_000,
      valor_pago: 10_000,
      nota_fiscal_emitida: false,
      parcela_artigo: "do",
      parcela_nome_aluno: "Rafael",
      parcela_mes: 6,
      parcela_ano: 2026,
      pagamentos: [{
        data_pagamento: "2026-12-12",
        valor: 7_000,
        forma_pagamento: "Pix",
      }],
    });
    assert.equal(receipts.get(id).valor_pago, 10_000);
    assert.equal(receipts.list().find((receipt) => receipt.id === id).status_pagamento, "QUITADO");
    const report = new CustomerReportRepository(() => db).get(reportFilters(2026));
    assert.equal(report.recibos[0].valor_pago, 10_000);
    assert.equal(report.recibos[0].pagamentos.reduce((sum, payment) => sum + payment.valor, 0), 10_000);
  });
});

test("customer list reports pending receipt count and outstanding cents", () => {
  withDatabase((db) => {
    const customer = addCustomer(db);
    const receipts = new ReceiptRepository(() => db);
    saveReceipt(receipts, customer.id, { month: 1, year: 2026, total: 8_000, paid: 3_000 });
    saveReceipt(receipts, customer.id, { month: 2, year: 2026, total: 4_000, paid: 4_000 });
    const listed = new CustomerRepository(() => db).list("").find((entry) => entry.id === customer.id);
    assert.equal(listed.recibos_pendentes_count, 1);
    assert.equal(listed.saldo_em_aberto, 5_000);
  });
});

test("next installment handles December rollover and updates the description reference", () => {
  assert.deepEqual(nextInstallment(12, 2026), { month: 1, year: 2027 });
  assert.equal(
    updateInstallmentDescription(
      "Transporte escolar do aluno Rafael, referente ao mês Dezembro/2026.",
      1,
      2027,
    ),
    "Transporte escolar do aluno Rafael, referente ao mês Janeiro/2027.",
  );
  assert.throws(() => nextInstallment(12, 9999), /ano 9999/);
});

test("last backup timestamp persists and can be read after restart", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "dpay-backup-meta-"));
  const metadataPath = path.join(directory, "backup-metadata.json");
  try {
    assert.equal(readLastBackupExport(metadataPath), null);
    const exportedAt = new Date("2026-12-01T10:15:00.000Z");
    writeLastBackupExport(metadataPath, exportedAt);
    assert.equal(readLastBackupExport(metadataPath), exportedAt.toISOString());
    const updatedAt = new Date("2026-12-12T10:15:00.000Z");
    writeLastBackupExport(metadataPath, updatedAt);
    assert.equal(readLastBackupExport(metadataPath), updatedAt.toISOString());
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("WhatsApp phone is normalized to a Brazilian number with country code", () => {
  assert.equal(toWhatsAppPhoneNumber("(11) 98765-4321"), "5511987654321");
  assert.equal(toWhatsAppPhoneNumber("+55 (11) 98765-4321"), "5511987654321");
  assert.equal(toWhatsAppPhoneNumber("0055 55 9876-5432"), "555598765432");
  assert.equal(toWhatsAppPhoneNumber("telefone indisponível"), null);
});
