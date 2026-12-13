import { useEffect, useState } from "react";
import type { AnnualTaxReport } from "../../shared/types";
import { formatCurrency } from "../../shared/money";
import { formatCpf } from "../../shared/validation";
import { showActionToast } from "../actionToast";

const monthNames = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
const shortMonthNames = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

export default function IncomeTaxPage() {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [availableYears, setAvailableYears] = useState<number[]>([new Date().getFullYear()]);
  const [report, setReport] = useState<AnnualTaxReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void window.dpay.getAnnualTaxReport(year)
      .then((result) => {
        if (!active) return;
        setReport(result);
        setAvailableYears(result.anos_disponiveis);
      })
      .catch((cause: unknown) => {
        if (active) setError(errorMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [year]);

  async function copySummary() {
    if (!report) return;
    setBusy(true);
    setError("");
    try {
      await window.dpay.copyText(buildSummaryText(report));
      showActionToast("Resumo copiado para a área de transferência.");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function savePdf() {
    if (!report) return;
    setBusy(true);
    setError("");
    try {
      const filePath = await window.dpay.exportAnnualTaxPdf(report.ano_calendario);
      showActionToast("Demonstrativo anual exportado em PDF.", filePath);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const activeReport = report?.ano_calendario === year ? report : null;

  return (
    <section className="income-tax-page">
      <div className="page-heading income-tax-heading">
        <div>
          <div className="eyebrow">ORGANIZAÇÃO ANUAL</div>
          <h1>Declaração de Imposto de Renda</h1>
          <p>Contratado e saldo usam o ano da parcela; recebimentos usam a data do pagamento. Sem extrato detalhado, o valor pago é atribuído ao mês da parcela.</p>
        </div>
        <div className="income-tax-actions">
          <label className="field income-tax-year">
            <span>Ano-calendário</span>
            <select
              value={year}
              onChange={(event) => setYear(Number(event.target.value))}
            >
              {[...new Set([year, ...availableYears])]
                .sort((first, second) => second - first)
                .map((optionYear) => (
                  <option key={optionYear} value={optionYear}>{optionYear}</option>
                ))}
            </select>
          </label>
          <button
            className="button secondary"
            type="button"
            disabled={!activeReport || busy || loading}
            onClick={() => void copySummary()}
          >
            Copiar resumo
          </button>
          <button
            className="button primary"
            type="button"
            disabled={!activeReport || busy || loading}
            onClick={() => void savePdf()}
          >
            {busy ? "Preparando…" : "Salvar em PDF"}
          </button>
        </div>
      </div>

      {error && <p className="form-message error-message" role="alert">{error}</p>}

      {loading || !activeReport ? (
        <p className="empty-state">{loading ? "Carregando demonstrativo…" : "Não foi possível carregar o demonstrativo."}</p>
      ) : (
        <div className="income-tax-report">
          <section className="income-tax-summary" aria-label="Resumo anual">
            <TaxSummary
              label="Total contratado no ano"
              value={activeReport.resumo.valor_contratado}
              withInvoice={activeReport.resumo.contratado_com_nota_fiscal}
              withoutInvoice={activeReport.resumo.contratado_sem_nota_fiscal}
            />
            <TaxSummary
              label="Total recebido no ano"
              value={activeReport.resumo.valor_recebido}
              withInvoice={activeReport.resumo.recebido_com_nota_fiscal}
              withoutInvoice={activeReport.resumo.recebido_sem_nota_fiscal}
            />
            <TaxSummary
              label="Saldo pendente atual"
              value={activeReport.resumo.saldo_pendente}
              withInvoice={activeReport.resumo.pendente_com_nota_fiscal}
              withoutInvoice={activeReport.resumo.pendente_sem_nota_fiscal}
              pending
            />
            <div className="income-tax-total">
              <span>Clientes / recibos no período</span>
              <strong>{activeReport.resumo.clientes_count} / {activeReport.resumo.recibos_count}</strong>
            </div>
          </section>

          <section className="income-tax-section">
            <div className="section-heading-row">
              <div>
                <h2>Recebimentos por mês</h2>
                <p>Valores separados conforme a nota fiscal vinculada ao recibo; agrupamento pela data do pagamento.</p>
              </div>
            </div>
            <div className="table-scroll">
              <table className="income-tax-table monthly-table">
                <thead>
                  <tr>
                    <th>Mês</th>
                    <th>Recebido com NF</th>
                    <th>Recebido sem NF</th>
                    <th>Total recebido</th>
                    <th>Pagamentos</th>
                  </tr>
                </thead>
                <tbody>
                  {activeReport.meses.map((month) => (
                    <tr key={month.mes}>
                      <th scope="row">{monthNames[month.mes - 1]}</th>
                      <td className="tabular">{formatCurrency(month.recebido_com_nota_fiscal)}</td>
                      <td className="tabular">{formatCurrency(month.recebido_sem_nota_fiscal)}</td>
                      <td className="tabular">{formatCurrency(month.valor_recebido)}</td>
                      <td className="tabular">{month.pagamentos_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="income-tax-section">
            <div className="section-heading-row">
              <div>
                <h2>Detalhamento por cliente / pagador</h2>
                <p>Contratado e saldo usam o ano da parcela; recebido segue a data dos pagamentos. Valores sem extrato usam a referência da parcela.</p>
              </div>
            </div>
            <div className="table-scroll">
              <table className="income-tax-table customer-tax-table">
                <thead>
                  <tr>
                    <th>Cliente / pagador</th>
                    <th>CPF</th>
                    <th>Recebido com NF</th>
                    <th>Recebido sem NF</th>
                    <th>Contratado com NF</th>
                    <th>Contratado sem NF</th>
                    <th>Recibos</th>
                    <th>Pagamentos</th>
                  </tr>
                </thead>
                <tbody>
                  {activeReport.clientes.length === 0 ? (
                    <tr><td className="empty-cell" colSpan={8}>Nenhum lançamento neste ano-calendário.</td></tr>
                  ) : activeReport.clientes.map((customer) => (
                    <tr key={customer.cliente_id}>
                      <th scope="row">{customer.nome}</th>
                      <td className="tabular">{customer.cpf ? formatCpf(customer.cpf) : "Não informado"}</td>
                      <td className="tabular">{formatCurrency(customer.recebido_com_nota_fiscal)}</td>
                      <td className="tabular">{formatCurrency(customer.recebido_sem_nota_fiscal)}</td>
                      <td className="tabular">{formatCurrency(customer.contratado_com_nota_fiscal)}</td>
                      <td className="tabular">{formatCurrency(customer.contratado_sem_nota_fiscal)}</td>
                      <td className="tabular">{customer.recibos_count}</td>
                      <td className="tabular">{customer.pagamentos_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

        </div>
      )}
    </section>
  );
}

function TaxSummary({
  label,
  value,
  withInvoice,
  withoutInvoice,
  pending = false,
}: {
  label: string;
  value: number;
  withInvoice: number;
  withoutInvoice: number;
  pending?: boolean;
}) {
  return (
    <div className={pending ? "income-tax-total pending" : "income-tax-total"}>
      <span>{label}</span>
      <strong className="tabular">{formatCurrency(value)}</strong>
      <small>Com nota fiscal <b className="tabular">{formatCurrency(withInvoice)}</b></small>
      <small>Sem nota fiscal <b className="tabular">{formatCurrency(withoutInvoice)}</b></small>
    </div>
  );
}

function buildSummaryText(report: AnnualTaxReport): string {
  const lines = [
    `dPay — Demonstrativo anual para conferência do IRPF`,
    `Ano-calendário: ${report.ano_calendario}`,
    "Contratado e saldo agrupados pela referência da parcela (legados pela emissão); recebimentos pela data do pagamento; valores sem extrato pela referência da parcela.",
    `Total contratado no ano: ${formatCurrency(report.resumo.valor_contratado)}`,
    `Contratado com nota fiscal: ${formatCurrency(report.resumo.contratado_com_nota_fiscal)}`,
    `Contratado sem nota fiscal: ${formatCurrency(report.resumo.contratado_sem_nota_fiscal)}`,
    `Total recebido no ano: ${formatCurrency(report.resumo.valor_recebido)}`,
    `Recebido com nota fiscal: ${formatCurrency(report.resumo.recebido_com_nota_fiscal)}`,
    `Recebido sem nota fiscal: ${formatCurrency(report.resumo.recebido_sem_nota_fiscal)}`,
    `Saldo pendente atual dos recibos do ano: ${formatCurrency(report.resumo.saldo_pendente)}`,
    `Pendente com nota fiscal: ${formatCurrency(report.resumo.pendente_com_nota_fiscal)}`,
    `Pendente sem nota fiscal: ${formatCurrency(report.resumo.pendente_sem_nota_fiscal)}`,
    `Clientes: ${report.resumo.clientes_count} | Recibos: ${report.resumo.recibos_count}`,
    "",
    "Recebimentos por mês:",
    ...report.meses.map((month) =>
      `${shortMonthNames[month.mes - 1]} — com NF ${formatCurrency(month.recebido_com_nota_fiscal)} | sem NF ${formatCurrency(month.recebido_sem_nota_fiscal)} | total ${formatCurrency(month.valor_recebido)} (${month.pagamentos_count} pagamentos)`,
    ),
    "",
    "Detalhamento por cliente/pagador:",
    ...report.clientes.map((customer) =>
      `${customer.nome} — CPF ${customer.cpf ? formatCpf(customer.cpf) : "não informado"} | Recebido com NF ${formatCurrency(customer.recebido_com_nota_fiscal)} / sem NF ${formatCurrency(customer.recebido_sem_nota_fiscal)} | Contratado com NF ${formatCurrency(customer.contratado_com_nota_fiscal)} / sem NF ${formatCurrency(customer.contratado_sem_nota_fiscal)} | ${customer.recibos_count} recibos | ${customer.pagamentos_count} pagamentos`,
    ),
    "",
  ];
  return lines.join("\n");
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Não foi possível concluir a operação.";
}
