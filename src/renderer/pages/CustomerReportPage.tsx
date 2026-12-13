import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type {
  Customer,
  CustomerReport,
  CustomerReportFilters,
  CustomerReportReceipt,
  MonthlyReceiptStatus,
  ReportInvoiceFilter,
  ReportPaymentMethodFilter,
  ReportStatusFilter,
} from "../../shared/types";
import { paymentMethods } from "../../shared/types";
import { formatCurrency } from "../../shared/money";
import { formatCpf } from "../../shared/validation";
import { installmentMonths } from "../../shared/transportDescription";
import { showActionToast } from "../actionToast";

function initialFilters(customerId: number | null): CustomerReportFilters {
  return {
    ano_parcela: new Date().getFullYear(),
    cliente_ids: customerId === null ? [] : [customerId],
    limite_clientes: null,
    data_inicio: "",
    data_fim: "",
    forma_pagamento: "Todas",
    situacao: "todos",
    nota_fiscal: "todas",
  };
}

const emptyFilters: CustomerReportFilters = initialFilters(null);

export default function CustomerReportPage({
  initialCustomerId,
  onOpenReceipt,
}: {
  initialCustomerId: number | null;
  onOpenReceipt: (id: number) => void;
}) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [filters, setFilters] = useState<CustomerReportFilters>(() =>
    initialFilters(initialCustomerId),
  );
  const [customerSearch, setCustomerSearch] = useState("");
  const [report, setReport] = useState<CustomerReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exportingPdf, setExportingPdf] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadInitialReport() {
      try {
        const [customerList, customerReport] = await Promise.all([
          window.dpay.listCustomers(""),
          window.dpay.getCustomerReport(initialFilters(initialCustomerId)),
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
    await loadReport(filters);
  }

  async function loadReport(nextFilters: CustomerReportFilters) {
    setLoading(true);
    setError("");
    try {
      setReport(await window.dpay.getCustomerReport(nextFilters));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  async function exportPdf() {
    if (!report || exportingPdf) return;
    setExportingPdf(true);
    setError("");
    try {
      const filePath = await window.dpay.exportCustomerReportPdf(
        report.filtros,
        report.filtros.ano_parcela,
      );
      showActionToast("Relatório exportado em PDF.", filePath);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setExportingPdf(false);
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

  function changeInvoice(value: string) {
    if (value === "todas" || value === "com_nf" || value === "sem_nf") {
      update("nota_fiscal", value as ReportInvoiceFilter);
    }
  }

  function changeYear(value: string) {
    const year = Number(value);
    if (!Number.isSafeInteger(year) || year < 1900 || year > 9999) return;
    const nextFilters = { ...filters, ano_parcela: year };
    setFilters(nextFilters);
    void loadReport(nextFilters);
  }

  function clearFilters() {
    const nextFilters = { ...emptyFilters };
    setFilters(nextFilters);
    setCustomerSearch("");
    void loadReport(nextFilters);
  }

  const visibleCustomers = customers.filter((customer) => {
    const term = customerSearch.trim().toLocaleLowerCase("pt-BR");
    const digits = term.replace(/\D/g, "");
    return !term ||
      customer.nome.toLocaleLowerCase("pt-BR").includes(term) ||
      (digits.length > 0 && (customer.cpf ?? "").includes(digits));
  });
  const reportGroups = useMemo(() => {
    const groups = new Map<number, {
      cliente_id: number;
      cliente_nome: string;
      cliente_cpf: string;
      recibos: CustomerReportReceipt[];
    }>();
    for (const receipt of report?.recibos ?? []) {
      const group = groups.get(receipt.cliente_id) ?? {
        cliente_id: receipt.cliente_id,
        cliente_nome: receipt.cliente_nome,
        cliente_cpf: receipt.cliente_cpf,
        recibos: [],
      };
      group.recibos.push(receipt);
      groups.set(receipt.cliente_id, group);
    }
    return [...groups.values()];
  }, [report]);
  const calendarYears = [...new Set([
    ...(report?.calendario_anos ?? []),
    filters.ano_parcela,
  ])].sort((first, second) => second - first);
  const hasActiveFilters = filters.ano_parcela !== new Date().getFullYear() ||
    filters.cliente_ids.length > 0 ||
    filters.limite_clientes !== null ||
    filters.data_inicio !== "" ||
    filters.data_fim !== "" ||
    filters.forma_pagamento !== "Todas" ||
    filters.situacao !== "todos" ||
    filters.nota_fiscal !== "todas";

  function toggleCustomer(customerId: number, checked: boolean) {
    const next = new Set(filters.cliente_ids);
    if (checked) next.add(customerId);
    else next.delete(customerId);
    update("cliente_ids", [...next]);
  }

  function selectVisibleCustomers() {
    const next = new Set(filters.cliente_ids);
    visibleCustomers.forEach((customer) => next.add(customer.id));
    update("cliente_ids", [...next]);
  }

  return (
    <section className="customer-report-page">
      <div className="page-heading report-heading">
        <div>
          <div className="eyebrow">ANÁLISE</div>
          <h1>Relatório por cliente</h1>
          <p>Pagamentos, contratos e saldos por cliente e período.</p>
        </div>
        <div className="report-heading-actions">
          <button
            className="button secondary report-print-button"
            type="button"
            disabled={!report || loading || exportingPdf}
            onClick={() => void exportPdf()}
          >
            {exportingPdf ? "Salvando…" : "Salvar relatório em PDF"}
          </button>
          <button
            className="button secondary report-print-button"
            type="button"
            disabled={!report || loading || exportingPdf}
            onClick={() => window.print()}
          >
            Imprimir
          </button>
        </div>
      </div>

      <form className="report-filters" onSubmit={(event) => void applyFilters(event)}>
        <details className="report-customer-picker">
          <summary className="report-picker-summary">
            <span>Clientes</span>
            <strong className="report-picker-count">
              {filters.cliente_ids.length === 0
                ? "Todos os clientes"
                : `${filters.cliente_ids.length} selecionados`}
            </strong>
          </summary>
          <div className="report-picker-controls">
            <input
              id="report-customer-search"
              type="search"
              value={customerSearch}
              onChange={(event) => setCustomerSearch(event.target.value)}
              placeholder="Buscar por nome ou CPF"
              aria-label="Buscar clientes para o relatório"
            />
            <button
              className="text-button"
              type="button"
              disabled={visibleCustomers.length === 0}
              onClick={selectVisibleCustomers}
            >
              Selecionar visíveis
            </button>
            <button
              className="text-button"
              type="button"
              disabled={filters.cliente_ids.length === 0}
              onClick={() => update("cliente_ids", [])}
            >
              Limpar seleção
            </button>
          </div>
          <div className="report-customer-options" role="group" aria-label="Clientes incluídos">
            {visibleCustomers.length === 0 ? (
              <span className="report-customer-empty">Nenhum cliente encontrado.</span>
            ) : visibleCustomers.map((customer) => (
              <label className="report-customer-option" key={customer.id}>
                <input
                  type="checkbox"
                  checked={filters.cliente_ids.includes(customer.id)}
                  onChange={(event) => toggleCustomer(customer.id, event.target.checked)}
                />
                <span>{customer.nome}</span>
              </label>
            ))}
          </div>
        </details>
        <div className="report-filter-controls">
          <label className="field">
            <span>Ano da parcela</span>
            <select value={filters.ano_parcela} onChange={(event) => changeYear(event.target.value)}>
              {calendarYears.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          </label>
          <div className="report-date-range">
            <label className="field">
              <span>Pagamento desde</span>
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
          </div>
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
            <span>Situação</span>
            <select
              value={filters.situacao}
              onChange={(event) => changeStatus(event.target.value)}
            >
              <option value="todos">Todas</option>
              <option value="quitado">Quitados</option>
              <option value="pendente">Com saldo pendente</option>
            </select>
          </label>
          <label className="field report-limit-field">
            <span>Limite X clientes</span>
            <input
              type="number"
              min={1}
              max={500}
              step={1}
              value={filters.limite_clientes ?? ""}
              onChange={(event) => update(
                "limite_clientes",
                event.target.value ? Number(event.target.value) : null,
              )}
            />
          </label>
          <label className="field">
            <span>Nota fiscal</span>
            <select value={filters.nota_fiscal} onChange={(event) => changeInvoice(event.target.value)}>
              <option value="todas">Todas</option>
              <option value="com_nf">Com nota fiscal</option>
              <option value="sem_nf">Sem nota fiscal</option>
            </select>
          </label>
          <button className="button primary report-apply-button" type="submit" disabled={loading}>
            {loading ? "Consultando…" : "Aplicar"}
          </button>
          {hasActiveFilters && (
            <button
              className="text-button report-clear-button"
              type="button"
              disabled={loading}
              onClick={clearFilters}
            >
              Limpar filtros
            </button>
          )}
        </div>
      </form>

      {error && <p className="form-message error-message" role="alert">{error}</p>}

      {report && (
        <div className="report-print-area">
          <div className="report-print-title">
            <h2>Relatório de pagamentos</h2>
            <p>
              {report.filtros.data_inicio || report.filtros.data_fim
                ? `Pagamentos: ${formatDate(report.filtros.data_inicio)} a ${formatDate(report.filtros.data_fim)}`
                : "Pagamentos: todo o histórico"}
            </p>
            <p>
              {`Ano da parcela: ${report.filtros.ano_parcela} · `}
              {report.filtros.cliente_ids.length
                ? `${report.filtros.cliente_ids.length} cliente(s) selecionado(s)`
                : "Todos os clientes"}
              {report.filtros.limite_clientes !== null
                ? ` · Top ${report.filtros.limite_clientes} por valor pago`
                : ""}
              {` · Forma: ${report.filtros.forma_pagamento} · Situação: ${report.filtros.situacao} · Nota fiscal: ${invoiceFilterLabel(report.filtros.nota_fiscal)}`}
            </p>
          </div>
          <section className="report-totals" aria-label="Resumo do relatório">
            <ReportTotal
              label="Total contratado"
              value={report.valor_total_contratado}
              withInvoice={report.contratado_com_nota_fiscal}
              withoutInvoice={report.contratado_sem_nota_fiscal}
            />
            <ReportTotal
              label="Pago no período"
              value={report.valor_pago_no_periodo}
              withInvoice={report.pago_com_nota_fiscal}
              withoutInvoice={report.pago_sem_nota_fiscal}
            />
            <ReportTotal
              label="Em aberto"
              value={report.valor_em_aberto}
              withInvoice={report.em_aberto_com_nota_fiscal}
              withoutInvoice={report.em_aberto_sem_nota_fiscal}
              missing
            />
          </section>
          <p className="report-result-count">
            {report.clientes_incluidos} {report.clientes_incluidos === 1 ? "cliente incluído" : "clientes incluídos"}
          </p>
          {reportGroups.length > 0 && (
            <div className="calendar-toolbar">
              <strong className="calendar-year-label">
                Calendário {report.filtros.ano_parcela}
              </strong>
              <p className="calendar-definition">
                Lista e calendário usam o mês/ano da parcela; recibos legados usam a data de emissão. O período filtra a data do pagamento.
              </p>
              <div className="calendar-legend" aria-label="Legenda do calendário">
                <span><i className="paid" />Quitado</span>
                <span><i className="pending" />Pendente</span>
                <span><i className="empty" />Sem recibo</span>
              </div>
            </div>
          )}

          {loading ? (
            <p className="empty-state">Atualizando relatório…</p>
          ) : report.recibos.length === 0 ? (
            <div className="empty-state">
              <h2>Nenhum recibo corresponde aos filtros</h2>
              <p>Altere o período, a forma de pagamento ou a situação.</p>
            </div>
          ) : (
            <div className="report-client-list">
              {reportGroups.map((group) => {
                const calendar = report.calendarios.find((item) =>
                  item.cliente_id === group.cliente_id &&
                  item.ano === report.filtros.ano_parcela,
                );
                const months = calendar?.meses ?? Array<MonthlyReceiptStatus>(12).fill("sem_recibo");
                return (
                  <section className="report-client-group" key={group.cliente_id}>
                    <header className="report-client-group-heading">
                      <div>
                        <h3>{group.cliente_nome}</h3>
                        {group.cliente_cpf && (
                          <span className="tabular">CPF {formatCpf(group.cliente_cpf)}</span>
                        )}
                      </div>
                      <AnnualCalendar
                        clientName={group.cliente_nome}
                        year={report.filtros.ano_parcela}
                        months={months}
                      />
                    </header>
                    <div className="report-receipt-list">
                      {group.recibos.map((receipt) => (
                        <article className="report-receipt" key={receipt.id}>
                          <header className="report-receipt-heading">
                            <h4>{receipt.descricao}</h4>
                            <span className={receipt.valor_falta === 0 ? "report-status paid" : "report-status pending"}>
                              {receipt.valor_falta === 0 ? "Quitado" : "Saldo pendente"}
                            </span>
                          </header>
                          <p className="report-receipt-reference">
                            Parcela: {installmentMonths[receipt.parcela_mes - 1]} de {receipt.parcela_ano}
                            {" · "}Emitido em {formatDate(receipt.criado_em)}
                          </p>
                          <span className={`receipt-invoice-status ${receipt.nota_fiscal_emitida ? "issued" : ""}`}>
                            {receipt.nota_fiscal_emitida ? "Nota fiscal emitida" : "Sem nota fiscal"}
                          </span>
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
                          <button
                            className="button secondary compact report-open-receipt"
                            type="button"
                            onClick={() => onOpenReceipt(receipt.id)}
                          >
                            Visualizar recibo
                          </button>
                        </article>
                      ))}
                    </div>
                  </section>
                );
              })}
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
  withInvoice,
  withoutInvoice,
  missing = false,
}: {
  label: string;
  value: number;
  withInvoice: number;
  withoutInvoice: number;
  missing?: boolean;
}) {
  return (
    <div className={missing ? "report-total missing" : "report-total"}>
      <span>{label}</span>
      <strong className="tabular">{formatCurrency(value)}</strong>
      <small>
        <span>Com NF <b className="tabular">{formatCurrency(withInvoice)}</b></span>
        <span>Sem NF <b className="tabular">{formatCurrency(withoutInvoice)}</b></span>
      </small>
    </div>
  );
}

function AnnualCalendar({
  clientName,
  year,
  months,
}: {
  clientName: string;
  year: number;
  months: MonthlyReceiptStatus[];
}) {
  const monthNames = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const statusLabels: Record<MonthlyReceiptStatus, string> = {
    quitado: "Quitado",
    pendente: "Pendente",
    sem_recibo: "Sem recibo",
  };
  const statusClasses: Record<MonthlyReceiptStatus, string> = {
    quitado: "paid",
    pendente: "pending",
    sem_recibo: "empty",
  };

  return (
    <ol className="annual-calendar" aria-label={`Calendário de recibos de ${clientName} em ${year}`}>
      {monthNames.map((month, index) => {
        const status = months[index] ?? "sem_recibo";
        const fullMonth = new Intl.DateTimeFormat("pt-BR", { month: "long" })
          .format(new Date(year, index, 1));
        return (
          <li
            className={`calendar-month ${statusClasses[status]}`}
            aria-label={`${fullMonth}: ${statusLabels[status]}`}
            key={month}
          >
            <strong>{month}</strong>
            <span>{statusLabels[status]}</span>
          </li>
        );
      })}
    </ol>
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

function invoiceFilterLabel(filter: ReportInvoiceFilter): string {
  if (filter === "com_nf") return "Com nota fiscal";
  if (filter === "sem_nf") return "Sem nota fiscal";
  return "Todas";
}
