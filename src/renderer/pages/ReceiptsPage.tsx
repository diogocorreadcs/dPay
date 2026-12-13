import { useEffect, useMemo, useState } from "react";
import type { ReceiptSummary } from "../../shared/types";
import { formatCurrency } from "../../shared/money";
import { installmentMonths } from "../../shared/transportDescription";

export default function ReceiptsPage({
  onCreate,
  onOpen,
  onEdit,
}: {
  onCreate: () => void;
  onOpen: (id: number) => void;
  onEdit: (id: number) => void;
}) {
  const [receipts, setReceipts] = useState<ReceiptSummary[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"todos" | "QUITADO" | "PENDENTE">("todos");
  const [yearFilter, setYearFilter] = useState("todos");
  const [invoiceFilter, setInvoiceFilter] = useState<"todas" | "com_nf" | "sem_nf">("todas");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void window.dpay.listReceipts()
      .then((result) => {
        if (active) setReceipts(result);
      })
      .catch((cause: unknown) => {
        if (active) setError(errorMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    return receipts.filter((receipt) =>
      (!term ||
        receipt.cliente_nome.toLocaleLowerCase("pt-BR").includes(term) ||
        receipt.descricao.toLocaleLowerCase("pt-BR").includes(term)) &&
      (statusFilter === "todos" || receipt.status_pagamento === statusFilter) &&
      (yearFilter === "todos" || receipt.parcela_ano === Number(yearFilter)) &&
      (invoiceFilter === "todas" ||
        (invoiceFilter === "com_nf" ? receipt.nota_fiscal_emitida : !receipt.nota_fiscal_emitida)),
    );
  }, [receipts, search, statusFilter, yearFilter, invoiceFilter]);
  const years = [...new Set(receipts.map((receipt) => receipt.parcela_ano))]
    .sort((first, second) => second - first);
  const pendingCount = receipts.filter((receipt) => receipt.status_pagamento === "PENDENTE").length;
  const lockedCount = receipts.filter((receipt) =>
    receipt.empresa_assinou || receipt.status_assinatura === "ASSINADO",
  ).length;

  return (
    <section className="receipts-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">DOCUMENTOS</div>
          <h1>Recibos</h1>
          <p>Consulte, edite e exporte os recibos dos seus clientes.</p>
        </div>
        <button className="button primary" onClick={onCreate}>Novo recibo</button>
      </div>
      <div className="receipt-overview" aria-label="Resumo de recibos">
        <div><strong className="tabular">{receipts.length}</strong><span>Recibos no arquivo</span></div>
        <div><strong className="tabular">{pendingCount}</strong><span>Com saldo pendente</span></div>
        <div><strong className="tabular">{lockedCount}</strong><span>Bloqueados por assinatura</span></div>
      </div>
      <div className="list-toolbar">
        <label className="search-field">
          <span className="sr-only">Buscar recibos</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por cliente ou descrição"
          />
        </label>
        <span className="result-count">{filtered.length} {filtered.length === 1 ? "recibo" : "recibos"}</span>
      </div>
      <div className="receipt-quick-filters" aria-label="Filtros rápidos de recibos">
        <label className="field">
          <span>Situação</span>
          <select value={statusFilter} onChange={(event) => {
            const value = event.target.value;
            if (value === "todos" || value === "QUITADO" || value === "PENDENTE") setStatusFilter(value);
          }}>
            <option value="todos">Todos</option>
            <option value="QUITADO">Quitados</option>
            <option value="PENDENTE">Pendentes</option>
          </select>
        </label>
        <label className="field">
          <span>Ano da parcela</span>
          <select value={yearFilter} onChange={(event) => setYearFilter(event.target.value)}>
            <option value="todos">Todos os anos</option>
            {years.map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Nota fiscal</span>
          <select value={invoiceFilter} onChange={(event) => {
            const value = event.target.value;
            if (value === "todas" || value === "com_nf" || value === "sem_nf") setInvoiceFilter(value);
          }}>
            <option value="todas">Todas</option>
            <option value="com_nf">Com NF</option>
            <option value="sem_nf">Sem NF</option>
          </select>
        </label>
      </div>
      {error && <p className="form-message error-message" role="alert">{error}</p>}
      {loading ? (
        <p className="empty-state">Carregando recibos…</p>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <h2>{receipts.length > 0 ? "Nenhum recibo corresponde aos filtros" : "Nenhum recibo emitido"}</h2>
          <p>{receipts.length > 0 ? "Altere a busca ou os filtros selecionados." : "Crie um recibo para começar seu histórico."}</p>
        </div>
      ) : (
        <div className="receipt-list">
          {filtered.map((receipt) => (
            <article
              className={`receipt-row ${
                receipt.empresa_assinou || receipt.status_assinatura === "ASSINADO"
                  ? "locked"
                  : ""
              }`}
              key={receipt.id}
            >
              <button className="receipt-main" onClick={() => onOpen(receipt.id)}>
                <span className="receipt-id">RECIBO {String(receipt.id).padStart(5, "0")}</span>
                <strong>{receipt.cliente_nome}</strong>
                <span className="receipt-description">{receipt.descricao}</span>
                <span className="receipt-parcel-reference">
                  Parcela: {installmentMonths[receipt.parcela_mes - 1]} de {receipt.parcela_ano}
                </span>
                <span className={`receipt-invoice-status ${receipt.nota_fiscal_emitida ? "issued" : ""}`}>
                  {receipt.nota_fiscal_emitida ? "Nota fiscal emitida" : "Sem nota fiscal"}
                </span>
              </button>
              <div className="receipt-meta">
                <strong className="tabular">{formatCurrency(receipt.valor_total)}</strong>
                <span>{formatShortDate(receipt.criado_em)}</span>
                <span className={`receipt-status ${receipt.status_pagamento === "QUITADO" ? "paid" : "pending"}`}>
                  {receipt.status_pagamento === "QUITADO" ? "Quitado" : "Saldo pendente"}
                </span>
                <span className={`receipt-signature-status ${receipt.empresa_assinou ? "signed" : ""}`}>
                  Empresa: {receipt.empresa_assinou ? "assinou" : "pendente"}
                </span>
                <span className={`receipt-signature-status ${receipt.status_assinatura === "ASSINADO" ? "signed" : ""}`}>
                  Cliente: {receipt.status_assinatura === "ASSINADO" ? "assinou" : "pendente"}
                </span>
              </div>
              <div className="receipt-row-actions">
                <button
                  className="button secondary compact"
                  disabled={receipt.status_assinatura === "ASSINADO" || receipt.empresa_assinou}
                  title={
                    receipt.status_assinatura === "ASSINADO" || receipt.empresa_assinou
                      ? "Abra o recibo e desmarque todas as assinaturas registradas para editar."
                      : undefined
                  }
                  onClick={() => onEdit(receipt.id)}
                >
                  Editar
                </button>
                <button className="button secondary compact" onClick={() => onOpen(receipt.id)}>
                  Visualizar
                </button>
                {(receipt.status_assinatura === "ASSINADO" || receipt.empresa_assinou) && (
                  <p className="receipt-lock-hint">
                    Bloqueado por assinatura. Abra o recibo e desmarque todas as assinaturas para editar.
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function formatShortDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Não foi possível carregar os recibos.";
}
