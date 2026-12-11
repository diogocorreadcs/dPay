import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type {
  Customer,
  CustomerReport,
  CustomerReportFilters,
  ReportPaymentMethodFilter,
  ReportStatusFilter,
} from "../../shared/types";
import { paymentMethods } from "../../shared/types";
import { formatCurrency } from "../../shared/money";
import { formatCpf } from "../../shared/validation";

const initialFilters: CustomerReportFilters = {
  cliente_id: null,
  data_inicio: "",
  data_fim: "",
  forma_pagamento: "Todas",
  situacao: "todos",
};

export default function CustomerReportPage({
  initialCustomerId,
}: {
  initialCustomerId: number | null;
}) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [filters, setFilters] = useState<CustomerReportFilters>(() => ({
    ...initialFilters,
    cliente_id: initialCustomerId,
  }));
  const [report, setReport] = useState<CustomerReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadInitialReport() {
      try {
        const [customerList, customerReport] = await Promise.all([
          window.dpay.listCustomers(""),
          window.dpay.getCustomerReport({
            ...initialFilters,
            cliente_id: initialCustomerId,
          }),
        ]);
        if (!active) return;
        setCustomers(customerList);
        setReport(customerReport);
      } catch (cause) {
        if (active) setError(errorMessage(cause));
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadInitialReport();
    return () => { active = false; };
  }, [initialCustomerId]);

  function update<K extends keyof CustomerReportFilters>(
    key: K,
    value: CustomerReportFilters[K],
  ) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  async function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      setReport(await window.dpay.getCustomerReport(filters));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  function changeMethod(value: string) {
    if (value === "Todas" || paymentMethods.some((method) => method === value)) {
      update("forma_pagamento", value as ReportPaymentMethodFilter);
    }
  }

  function changeStatus(value: string) {
    if (value === "todos" || value === "quitado" || value === "pendente") {
      update("situacao", value as ReportStatusFilter);
    }
  }

  return (
    <section className="customer-report-page">
      <div className="page-heading report-heading">
        <div>
          <div className="eyebrow">ANÁLISE</div>
          <h1>Relatório por cliente</h1>
          <p>Consulte pagamentos, contratos e saldos por período.</p>
        </div>
        <button
          className="button secondary report-print-button"
          type="button"
          disabled={!report || report.recibos.length === 0}
          onClick={() => window.print()}
        >
          Imprimir / Salvar em PDF
        </button>
      </div>

      <form className="report-filters" onSubmit={(event) => void applyFilters(event)}>
        <label className="field">
          <span>Cliente</span>
          <select
            value={filters.cliente_id ?? ""}
            onChange={(event) => update(
              "cliente_id",
              event.target.value ? Number(event.target.value) : null,
            )}
          >
            <option value="">Todos os clientes</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>{customer.nome}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Pagamento a partir de</span>
          <input
            type="date"
            value={filters.data_inicio}
            onChange={(event) => update("data_inicio", event.target.value)}
          />
        </label>
        <label className="field">
          <span>Pagamento até</span>
          <input
            type="date"
            value={filters.data_fim}
            onChange={(event) => update("data_fim", event.target.value)}
          />
        </label>
        <label className="field">
          <span>Forma de pagamento</span>
          <select
            value={filters.forma_pagamento}
            onChange={(event) => changeMethod(event.target.value)}
          >
            <option>Todas</option>
            {paymentMethods.map((method) => <option key={method}>{method}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Situação do recibo</span>
          <select
            value={filters.situacao}
            onChange={(event) => changeStatus(event.target.value)}
          >
            <option value="todos">Todas</option>
            <option value="quitado">Quitados</option>
            <option value="pendente">Com saldo pendente</option>
          </select>
        </label>
        <button className="button primary report-apply-button" type="submit" disabled={loading}>
          {loading ? "Consultando…" : "Aplicar filtros"}
        </button>
      </form>

      {error && <p className="form-message error-message" role="alert">{error}</p>}

      {report && (
        <div className="report-print-area">
          <div className="report-print-title">
            <h2>Relatório de pagamentos</h2>
            <p>
              {report.filtros.data_inicio || report.filtros.data_fim
                ? `Período: ${formatDate(report.filtros.data_inicio)} a ${formatDate(report.filtros.data_fim)}`
                : "Período: todo o histórico"}
            </p>
          </div>
          <section className="report-totals" aria-label="Resumo do relatório">
            <ReportTotal label="Total contratado" value={report.valor_total_contratado} />
            <ReportTotal label="Pago no período" value={report.valor_pago_no_periodo} />
            <ReportTotal label="Em aberto" value={report.valor_em_aberto} missing />
          </section>

          {loading ? (
            <p className="empty-state">Atualizando relatório…</p>
          ) : report.recibos.length === 0 ? (
            <div className="empty-state">
              <h2>Nenhum recibo corresponde aos filtros</h2>
              <p>Altere o período, a forma de pagamento ou a situação.</p>
            </div>
          ) : (
            <div className="report-receipt-list">
              {report.recibos.map((receipt) => (
                <article className="report-receipt" key={receipt.id}>
                  <header className="report-receipt-heading">
                    <div>
                      <h3>{receipt.cliente_nome}</h3>
                      {receipt.cliente_cpf && (
                        <span className="tabular">CPF {formatCpf(receipt.cliente_cpf)}</span>
                      )}
                      <p>{receipt.descricao}</p>
                    </div>
                    <span className={receipt.valor_falta === 0 ? "report-status paid" : "report-status pending"}>
                      {receipt.valor_falta === 0 ? "Quitado" : "Saldo pendente"}
                    </span>
                  </header>
                  <div className="report-contract-totals">
                    <span>Contratado <strong className="tabular">{formatCurrency(receipt.valor_total)}</strong></span>
                    <span>Pago <strong className="tabular">{formatCurrency(receipt.valor_pago)}</strong></span>
                    <span>Falta <strong className="tabular">{formatCurrency(receipt.valor_falta)}</strong></span>
                  </div>
                  <div className="report-payment-list">
                    {receipt.pagamentos.length ? receipt.pagamentos.map((payment, index) => (
                      <div className="report-payment-row" key={`${receipt.id}-${payment.data_pagamento}-${index}`}>
                        <time className="tabular">{formatDate(payment.data_pagamento)}</time>
                        <span>{payment.sem_extrato ? "Valor informado sem extrato" : payment.forma_pagamento}</span>
                        <strong className="tabular">{formatCurrency(payment.valor)}</strong>
                      </div>
                    )) : (
                      <p className="report-no-payments">Sem pagamentos registrados no período.</p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function ReportTotal({
  label,
  value,
  missing = false,
}: {
  label: string;
  value: number;
  missing?: boolean;
}) {
  return (
    <div className={missing ? "report-total missing" : "report-total"}>
      <span>{label}</span>
      <strong className="tabular">{formatCurrency(value)}</strong>
    </div>
  );
}

function formatDate(value: string): string {
  if (!value) return "—";
  const [year, month, day] = value.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Não foi possível carregar o relatório.";
}
