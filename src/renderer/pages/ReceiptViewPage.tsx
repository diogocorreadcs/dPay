import { useEffect, useState } from "react";
import type { CompanyProfile, ReceiptDetails } from "../../shared/types";
import { formatCurrency } from "../../shared/money";
import { formatCpf } from "../../shared/validation";
import dpayLogo from "../../../assets/dpay-logo.png";

export default function ReceiptViewPage({
  receiptId,
  onBack,
  onEdit,
}: {
  receiptId: number;
  onBack: () => void;
  onEdit: (id: number) => void;
}) {
  const [receipt, setReceipt] = useState<ReceiptDetails | null>(null);
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
  const [companySignature, setCompanySignature] = useState<string | null>(null);
  const [customerSignature, setCustomerSignature] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const [details, profile] = await Promise.all([
      window.dpay.getReceipt(receiptId),
      window.dpay.getCompany(),
    ]);
    const [logoData, companySignatureData, customerSignatureData] = await Promise.all([
      window.dpay.readMedia(profile.logo_path),
      window.dpay.readMedia(profile.assinatura_empresa_path),
      window.dpay.readMedia(details.assinatura_cliente_path),
    ]);
    setReceipt(details);
    setCompany(profile);
    setLogo(logoData ?? dpayLogo);
    setCompanySignature(companySignatureData);
    setCustomerSignature(customerSignatureData);
  }

  useEffect(() => {
    let active = true;
    void load().catch((cause: unknown) => {
      if (active) setError(errorMessage(cause));
    });
    return () => { active = false; };
  }, [receiptId]);

  async function exportPdf() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const filePath = await window.dpay.exportReceiptPdf(receiptId);
      setMessage(`PDF salvo em ${filePath}`);
      await load();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function openPdf() {
    setError("");
    try {
      await window.dpay.openReceiptPdf(receiptId);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  async function openFolder() {
    setError("");
    try {
      await window.dpay.openReceiptFolder(receiptId);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  if (!receipt || !company) {
    return (
      <section>
        <div className="page-heading">
          <div><div className="eyebrow">RECIBO</div><h1>Visualização</h1></div>
          <button className="button secondary" onClick={onBack}>Voltar aos recibos</button>
        </div>
        {error ? <p className="form-message error-message" role="alert">{error}</p> : <p className="muted">Carregando recibo…</p>}
      </section>
    );
  }

  return (
    <section>
      <div className="page-heading receipt-view-heading">
        <div>
          <div className="eyebrow">VISUALIZAÇÃO</div>
          <h1>Recibo {String(receipt.id).padStart(5, "0")}</h1>
          <p>Prévia do documento que será exportado em PDF.</p>
        </div>
        <div className="receipt-view-actions">
          <button className="button secondary" onClick={onBack}>Voltar</button>
          {receipt.status_assinatura !== "ASSINADO" && (
            <button className="button secondary" onClick={() => onEdit(receipt.id)}>Editar recibo</button>
          )}
          {receipt.pdf_path && (
            <>
              <button className="button secondary" onClick={() => void openPdf()}>Abrir PDF</button>
              <button className="button secondary" onClick={() => void openFolder()}>Abrir pasta no Explorer</button>
            </>
          )}
          <button className="button primary" disabled={busy} onClick={() => void exportPdf()}>
            {busy ? "Gerando PDF…" : receipt.pdf_path ? "Exportar nova cópia" : "Exportar PDF"}
          </button>
        </div>
      </div>

      {error && <p className="form-message error-message" role="alert">{error}</p>}
      {message && <p className="form-message success-message" role="status">{message}</p>}

      <article className="receipt-paper">
        <header className="receipt-paper-header">
          <div className="receipt-client">
            <span className="receipt-section-kicker">RECIBO PARA</span>
            <h2>{receipt.cliente_nome}</h2>
            {receipt.cliente_cpf && <p className="tabular">CPF: {formatCpf(receipt.cliente_cpf)}</p>}
            {receipt.cliente_telefone && <p>{receipt.cliente_telefone}</p>}
            {receipt.cliente_endereco && <p>{receipt.cliente_endereco}</p>}
          </div>
          <div className="receipt-company">
            {logo && <img className="receipt-logo" src={logo} alt="Logo da empresa" />}
            <h3>{company.nome_fantasia || company.razao_social || "Empresa"}</h3>
            {company.razao_social && company.nome_fantasia && <p>{company.razao_social}</p>}
            {company.cnpj && <p className="tabular">CNPJ: {company.cnpj}</p>}
            {company.telefone && <p className="tabular">{company.telefone}</p>}
          </div>
        </header>

        <section className="receipt-paper-financial" aria-label="Resumo financeiro">
          <FinancialValue label="Total" value={receipt.valor_total} />
          <FinancialValue label="Pago" value={receipt.valor_pago} />
          <FinancialValue
            label="Falta"
            value={Math.max(0, receipt.valor_total - receipt.valor_pago)}
            missing
          />
        </section>
        <p className={`receipt-payment-status ${receipt.status_pagamento === "QUITADO" ? "paid" : "pending"}`}>
          Situação financeira: {receipt.status_pagamento === "QUITADO" ? "Quitado" : "Saldo pendente"}
        </p>
        <p className="receipt-created">Criado em {formatLongDate(receipt.criado_em)}</p>

        <section className="receipt-paper-section">
          <h3>Extrato de pagamentos</h3>
          {receipt.pagamentos.length ? (
            <ol className="receipt-payment-list">
              {receipt.pagamentos.map((payment, index) => (
                <li key={payment.id}>
                  <span className="receipt-payment-number">{index + 1}</span>
                  <span>Pago em: {formatDate(payment.data_pagamento)}</span>
                  <strong className="tabular">{formatCurrency(payment.valor)}</strong>
                  <span>{payment.forma_pagamento}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="receipt-no-payments">Nenhum pagamento discriminado.</p>
          )}
        </section>

        <section className="receipt-paper-section">
          <h3>Descrição</h3>
          <p className="receipt-description-text">{receipt.descricao}</p>
        </section>

        <section className="receipt-paper-signatures" aria-label="Assinaturas">
          <SignatureBlock
            image={companySignature}
            name={company.nome_fantasia || company.razao_social || "Empresa"}
            label="Empresa"
          />
          <SignatureBlock
            image={customerSignature}
            name={receipt.cliente_nome}
            label="Cliente"
          />
        </section>
      </article>
    </section>
  );
}

function FinancialValue({
  label,
  value,
  missing = false,
}: {
  label: string;
  value: number;
  missing?: boolean;
}) {
  return (
    <div className={missing ? "receipt-financial-value missing" : "receipt-financial-value"}>
      <span>{label}</span>
      <strong className="tabular">{formatCurrency(value)}</strong>
    </div>
  );
}

function SignatureBlock({ image, name, label }: { image: string | null; name: string; label: string }) {
  return (
    <div className="receipt-signature-block">
      {image && <img src={image} alt={`Assinatura: ${name}`} />}
      <div className="receipt-signature-rule" />
      <strong>{name}</strong>
      <span>{label}</span>
    </div>
  );
}

function formatDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

function formatLongDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long" })
    .format(new Date(year, month - 1, day));
  return `${String(day).padStart(2, "0")} de ${monthName} de ${year}`;
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Não foi possível concluir a operação.";
}
