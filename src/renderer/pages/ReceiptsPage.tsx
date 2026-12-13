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
    if (!term) return receipts;
    return receipts.filter((receipt) =>
      receipt.cliente_nome.toLocaleLowerCase("pt-BR").includes(term) ||
      receipt.descricao.toLocaleLowerCase("pt-BR").includes(term),
    );
  }, [receipts, search]);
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
      {error && <p className="form-message error-message" role="alert">{error}</p>}
      {loading ? (
        <p className="empty-state">Carregando recibos…</p>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <h2>{search ? "Nenhum recibo encontrado" : "Nenhum recibo emitido"}</h2>
          <p>{search ? "Tente buscar por outro cliente ou descrição." : "Crie um recibo para começar seu histórico."}</p>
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
