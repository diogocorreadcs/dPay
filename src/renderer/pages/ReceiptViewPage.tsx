import { useEffect, useState } from "react";
import type { CompanyProfile, ReceiptDetails } from "../../shared/types";
import { formatCurrency } from "../../shared/money";
import { formatCpf } from "../../shared/validation";
import { installmentMonths } from "../../shared/transportDescription";
import dpayLogo from "../../../assets/dpay-logo.png";
import { showActionToast } from "../actionToast";

export default function ReceiptViewPage({
  receiptId,
  onBack,
  onEdit,
  onRepeat,
}: {
  receiptId: number;
  onBack: () => void;
  onEdit: (id: number) => void;
  onRepeat: (id: number) => void;
}) {
  const [receipt, setReceipt] = useState<ReceiptDetails | null>(null);
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
  const [companySignature, setCompanySignature] = useState<string | null>(null);
  const [customerSignature, setCustomerSignature] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
    try {
      const filePath = await window.dpay.exportReceiptPdf(receiptId);
      showActionToast("Recibo exportado em PDF.", filePath);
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

  async function setSignatureStatus(party: "empresa" | "cliente", signed: boolean) {
    setBusy(true);
    setError("");
    try {
      const updated = await window.dpay.setReceiptSignatureStatus(receiptId, party, signed);
      setReceipt(updated);
      const partyName = party === "empresa" ? "da empresa" : "do cliente";
      showActionToast(`Assinatura ${partyName} ${signed ? "registrada" : "desmarcada"}.`);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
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

  const isLocked = receipt.empresa_assinou || receipt.status_assinatura === "ASSINADO";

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
          <button
            className="button secondary"
            disabled={busy || isLocked}
            title={isLocked ? "Desmarque todas as assinaturas registradas para liberar a edição." : undefined}
            onClick={() => onEdit(receipt.id)}
          >
            {isLocked ? "Bloqueado por assinatura" : "Editar recibo"}
          </button>
          <button
            className="button secondary"
            disabled={busy}
            onClick={() => onRepeat(receipt.id)}
          >
            Repetir próximo mês
          </button>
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

      <section className="receipt-signature-controls" aria-label="Registrar assinaturas" aria-busy={busy}>
        <h2>Assinaturas deste recibo</h2>
        <p className={`signature-edit-notice ${isLocked ? "locked" : "unlocked"}`} role="status">
          {isLocked
            ? "Edição bloqueada para preservar a integridade do recibo. Desmarque todas as assinaturas registradas abaixo para liberar a edição."
            : "Nenhuma assinatura registrada: a edição está liberada. Ao marcar a assinatura da empresa ou do cliente, o recibo ficará bloqueado até desmarcar todas."}
        </p>
        <div className="receipt-signature-options">
          <SignatureToggle
            label="Empresa assinou"
            checked={receipt.empresa_assinou}
            date={receipt.empresa_assinada_em}
            disabled={busy}
            onChange={(checked) => void setSignatureStatus("empresa", checked)}
          />
          <SignatureToggle
            label="Cliente assinou"
            checked={receipt.status_assinatura === "ASSINADO"}
            date={receipt.assinado_em}
            disabled={busy}
            onChange={(checked) => void setSignatureStatus("cliente", checked)}
          />
        </div>
      </section>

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
        <p className={`receipt-invoice-status ${receipt.nota_fiscal_emitida ? "issued" : ""}`}>
          Nota fiscal: {receipt.nota_fiscal_emitida ? "Emitida" : "Não emitida"}
        </p>
        <p className="receipt-parcel-reference">
          Parcela: {installmentMonths[receipt.parcela_mes - 1]} de {receipt.parcela_ano}
        </p>
        <p className="receipt-created">Criado em {formatLongDate(receipt.criado_em)}</p>

        <section className="receipt-paper-section">
          <h3>Extrato de pagamentos</h3>
          {receipt.pagamentos.length || unitemizedPaid(receipt) > 0 ? (
            <ol className="receipt-payment-list">
              {receipt.pagamentos.map((payment, index) => (
                <li key={payment.id}>
                  <span className="receipt-payment-number">{index + 1}</span>
                  <span>Pago em: {formatDate(payment.data_pagamento)}</span>
                  <strong className="tabular">{formatCurrency(payment.valor)}</strong>
                  <span>{payment.forma_pagamento}</span>
                </li>
              ))}
              {unitemizedPaid(receipt) > 0 && (
                <li className="receipt-unitemized-payment">
                  <span className="receipt-payment-number">—</span>
                  <span>Valor pago informado sem detalhamento</span>
                  <strong className="tabular">{formatCurrency(unitemizedPaid(receipt))}</strong>
                  <span>Sem extrato</span>
                </li>
              )}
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
            image={receipt.empresa_assinou ? companySignature : null}
            name={company.nome_fantasia || company.razao_social || "Empresa"}
            status={receipt.empresa_assinou ? "Assinada" : "Pendente"}
            date={receipt.empresa_assinada_em}
          />
          <SignatureBlock
            image={receipt.status_assinatura === "ASSINADO" ? customerSignature : null}
            name={receipt.cliente_nome}
            status={receipt.status_assinatura === "ASSINADO" ? "Assinada" : "Pendente"}
            date={receipt.assinado_em}
          />
        </section>
      </article>
    </section>
  );
}

function unitemizedPaid(receipt: ReceiptDetails): number {
  const detailed = receipt.pagamentos.reduce((sum, payment) => sum + payment.valor, 0);
  return Math.max(0, receipt.valor_pago - detailed);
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

function SignatureToggle({
  label,
  checked,
  date,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  date: string | null;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="receipt-signature-toggle">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="receipt-signature-toggle-copy">
        <strong>{label}</strong>
        <small>{checked ? `Assinatura registrada${date ? ` em ${formatDate(date)}` : ""}` : "Pendente"}</small>
      </span>
    </label>
  );
}

function SignatureBlock({
  image,
  name,
  status,
  date,
}: {
  image: string | null;
  name: string;
  status: string;
  date: string | null;
}) {
  return (
    <div className="receipt-signature-block">
      {image && <img src={image} alt={`Assinatura: ${name}`} />}
      <div className="receipt-signature-rule" />
      <strong>{name}</strong>
      <span>Assinatura {status.toLocaleLowerCase("pt-BR")}</span>
      {date && <small>Registrada em {formatDate(date)}</small>}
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
