import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import type {
  Customer,
  PaymentMethod,
  ReceiptInput,
} from "../../shared/types";
import { paymentMethods } from "../../shared/types";
import { centsToMoneyInput, formatCurrency, moneyToCents } from "../../shared/money";
import {
  createTransportDescription,
  installmentMonths,
  nextInstallment,
  updateInstallmentDescription,
  type TransportArticle,
} from "../../shared/transportDescription";
import { showActionToast } from "../actionToast";

interface PaymentDraft {
  key: string;
  data_pagamento: string;
  valor: string;
  forma_pagamento: PaymentMethod;
}

export default function ReceiptEditorPage({
  receiptId,
  repeatFromReceiptId,
  initialCustomer,
  onSaved,
  onCancel,
}: {
  receiptId: number | null;
  repeatFromReceiptId: number | null;
  initialCustomer: Customer | null;
  onSaved: (id: number) => void;
  onCancel: () => void;
}) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [description, setDescription] = useState("");
  const [transportArticle, setTransportArticle] = useState<TransportArticle>("do");
  const [studentName, setStudentName] = useState("");
  const [installmentMonth, setInstallmentMonth] = useState(new Date().getMonth() + 1);
  const [installmentYear, setInstallmentYear] = useState(String(new Date().getFullYear()));
  const lastGeneratedDescription = useRef("");
  const [totalInput, setTotalInput] = useState("");
  const [paidInput, setPaidInput] = useState("0,00");
  const [invoiceIssued, setInvoiceIssued] = useState(false);
  const [payments, setPayments] = useState<PaymentDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [isSigned, setIsSigned] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [customerList, receipt] = await Promise.all([
          window.dpay.listCustomers(""),
          receiptId || repeatFromReceiptId
            ? window.dpay.getReceipt(receiptId ?? repeatFromReceiptId!)
            : Promise.resolve(null),
        ]);
        if (!active) return;
        setCustomers(customerList);
        if (receipt && receiptId !== null) {
          setCustomerId(String(receipt.cliente_id));
          setDescription(receipt.descricao);
          setTransportArticle(receipt.parcela_artigo);
          setStudentName(receipt.parcela_nome_aluno);
          setInstallmentMonth(receipt.parcela_mes);
          setInstallmentYear(String(receipt.parcela_ano));
          const savedSuggestion = createTransportDescription({
            article: receipt.parcela_artigo,
            studentName: receipt.parcela_nome_aluno,
            month: receipt.parcela_mes,
            year: String(receipt.parcela_ano),
          });
          lastGeneratedDescription.current =
            savedSuggestion === receipt.descricao ? savedSuggestion : "";
          setInvoiceIssued(receipt.nota_fiscal_emitida);
          setTotalInput(centsToMoneyInput(receipt.valor_total));
          const itemizedTotal = receipt.pagamentos.reduce(
            (sum, payment) => sum + payment.valor,
            0,
          );
          setPaidInput(centsToMoneyInput(Math.max(0, receipt.valor_pago - itemizedTotal)));
          setPayments(receipt.pagamentos.map((payment) => ({
            key: crypto.randomUUID(),
            data_pagamento: payment.data_pagamento,
            valor: centsToMoneyInput(payment.valor),
            forma_pagamento: payment.forma_pagamento,
          })));
          if (receipt.status_assinatura === "ASSINADO" || receipt.empresa_assinou) {
            setIsSigned(true);
            setError("Este recibo possui assinatura registrada e não pode ser alterado. Volte à visualização e desmarque todas as assinaturas registradas para editar.");
          }
        } else if (receipt) {
          const nextReference = nextInstallment(receipt.parcela_mes, receipt.parcela_ano);
          setCustomerId(String(receipt.cliente_id));
          setTransportArticle(receipt.parcela_artigo);
          setStudentName(receipt.parcela_nome_aluno);
          setInstallmentMonth(nextReference.month);
          setInstallmentYear(String(nextReference.year));
          const nextDescription = updateInstallmentDescription(
            receipt.descricao,
            nextReference.month,
            nextReference.year,
          );
          setDescription(nextDescription);
          lastGeneratedDescription.current = createTransportDescription({
            article: receipt.parcela_artigo,
            studentName: receipt.parcela_nome_aluno,
            month: nextReference.month,
            year: String(nextReference.year),
          });
          setTotalInput(centsToMoneyInput(receipt.valor_total));
          setPaidInput("0,00");
          setInvoiceIssued(false);
          setPayments([]);
        } else {
          setCustomerId(initialCustomer ? String(initialCustomer.id) : "");
        }
      } catch (cause) {
        if (active) setError(errorMessage(cause));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [receiptId, repeatFromReceiptId, initialCustomer?.id]);

  const totalCents = moneyToCents(totalInput);
  const paymentSum = useMemo(
    () => payments.reduce((sum, payment) => sum + moneyToCents(payment.valor), 0),
    [payments],
  );
  const paidCents = paymentSum + moneyToCents(paidInput);
  const missingCents = Math.max(0, totalCents - paidCents);
  const suggestedDescription = useMemo(
    () => createTransportDescription({
      article: transportArticle,
      studentName,
      month: installmentMonth,
      year: installmentYear,
    }),
    [transportArticle, studentName, installmentMonth, installmentYear],
  );

  function updateTransportDescription(
    article: TransportArticle,
    name: string,
    month: number,
    year: string,
  ) {
    const nextSuggestion = createTransportDescription({
      article,
      studentName: name,
      month,
      year,
    });
    const canReplaceDescription =
      !description.trim() || description === lastGeneratedDescription.current;

    if (canReplaceDescription) {
      setDescription(nextSuggestion);
      lastGeneratedDescription.current = nextSuggestion;
    }
  }

  function applySuggestedDescription() {
    setDescription(suggestedDescription);
    lastGeneratedDescription.current = suggestedDescription;
  }

  function addPayment() {
    setPayments((current) => [...current, {
      key: crypto.randomUUID(),
      data_pagamento: localDate(),
      valor: "",
      forma_pagamento: "Pix",
    }]);
  }

  function settleRemaining() {
    if (missingCents <= 0) return;
    setPayments((current) => [...current, {
      key: crypto.randomUUID(),
      data_pagamento: localDate(),
      valor: centsToMoneyInput(missingCents),
      forma_pagamento: "Pix",
    }]);
  }

  function updatePayment<K extends keyof PaymentDraft>(
    key: string,
    property: K,
    value: PaymentDraft[K],
  ) {
    setPayments((current) => current.map((payment) =>
      payment.key === key ? { ...payment, [property]: value } : payment,
    ));
  }

  function removePayment(key: string) {
    const currentTotal = payments.reduce((sum, payment) => sum + moneyToCents(payment.valor), 0);
    if (payments.length === 1) {
      setPaidInput(centsToMoneyInput(currentTotal + moneyToCents(paidInput)));
    }
    setPayments((current) => current.filter((payment) => payment.key !== key));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!customerId) {
      setError("Selecione um cliente.");
      return;
    }
    const total = moneyToCents(totalInput);
    if (total <= 0) {
      setError("O valor total precisa ser maior que zero.");
      return;
    }
    if (payments.some((payment) => !payment.data_pagamento || moneyToCents(payment.valor) <= 0)) {
      setError("Cada pagamento precisa de data e valor maior que zero.");
      return;
    }

    const input: ReceiptInput = {
      ...(receiptId ? { id: receiptId } : {}),
      cliente_id: Number(customerId),
      descricao: description,
      valor_total: total,
      valor_pago: paidCents,
      nota_fiscal_emitida: invoiceIssued,
      parcela_artigo: transportArticle,
      parcela_nome_aluno: studentName.trim(),
      parcela_mes: installmentMonth,
      parcela_ano: Number(installmentYear),
      pagamentos: payments.map((payment) => ({
        data_pagamento: payment.data_pagamento,
        valor: moneyToCents(payment.valor),
        forma_pagamento: payment.forma_pagamento,
      })),
    };

    setSaving(true);
    setError("");
    try {
      const savedId = await window.dpay.saveReceipt(input);
      showActionToast(receiptId ? "Recibo atualizado." : "Recibo salvo.");
      onSaved(savedId);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="muted">Carregando recibo…</p>;

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">{receiptId ? "EDIÇÃO" : "NOVO DOCUMENTO"}</div>
          <h1>{receiptId ? "Editar recibo" : "Criar recibo"}</h1>
          <p>Valores registrados em reais e armazenados em centavos.</p>
        </div>
        <button className="button secondary" type="button" onClick={onCancel}>Voltar</button>
      </div>

      {error && <p className="form-message error-message" role="alert">{error}</p>}
      {customers.length === 0 ? (
        <div className="empty-state">
          <h2>Cadastre um cliente para continuar</h2>
          <p>O recibo precisa estar vinculado a um cliente.</p>
        </div>
      ) : (
        <form className="receipt-form" onSubmit={(event) => void save(event)}>
          <section className="form-section">
            <h2>Dados do recibo</h2>
            <div className="form-grid">
              <label className="field span-two">
                <span>Cliente <b aria-hidden="true">*</b></span>
                <select required value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
                  <option value="">Selecione um cliente</option>
                  {customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>{customer.nome}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="transport-assistant">
              <div className="section-heading-row">
                <div>
                  <h2>Parcela de transporte escolar</h2>
                  <p>A sugestão aparece na descrição e continua editável.</p>
                </div>
                {suggestedDescription && description !== suggestedDescription && (
                  <button
                    className="text-button"
                    type="button"
                    onClick={applySuggestedDescription}
                  >
                    Usar descrição sugerida
                  </button>
                )}
              </div>
              <div className="form-grid">
                <label className="field">
                  <span>Referência</span>
                  <select
                    value={transportArticle}
                    onChange={(event) => {
                      const article = event.target.value;
                      if (article !== "do" && article !== "da") return;
                      setTransportArticle(article);
                      updateTransportDescription(
                        article,
                        studentName,
                        installmentMonth,
                        installmentYear,
                      );
                    }}
                  >
                    <option value="do">do</option>
                    <option value="da">da</option>
                  </select>
                </label>
                <label className="field">
                  <span>Nome do(a) aluno(a)</span>
                  <input
                    maxLength={200}
                    value={studentName}
                    onChange={(event) => {
                      const name = event.target.value;
                      setStudentName(name);
                      updateTransportDescription(
                        transportArticle,
                        name,
                        installmentMonth,
                        installmentYear,
                      );
                    }}
                  />
                </label>
                <label className="field">
                  <span>Mês da parcela</span>
                  <select
                    value={installmentMonth}
                    onChange={(event) => {
                      const month = Number(event.target.value);
                      setInstallmentMonth(month);
                      updateTransportDescription(
                        transportArticle,
                        studentName,
                        month,
                        installmentYear,
                      );
                    }}
                  >
                    {installmentMonths.map((month, index) => (
                      <option key={month} value={index + 1}>{month}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Ano</span>
                  <input
                    type="number"
                    min={1900}
                    max={9999}
                    step={1}
                    value={installmentYear}
                    onChange={(event) => {
                      const year = event.target.value;
                      setInstallmentYear(year);
                      updateTransportDescription(
                        transportArticle,
                        studentName,
                        installmentMonth,
                        year,
                      );
                    }}
                  />
                </label>
              </div>
            </div>
            <div className="form-grid">
              <label className="field span-two">
                <span>Descrição do serviço <b aria-hidden="true">*</b></span>
                <textarea
                  required
                  maxLength={4000}
                  rows={4}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </label>
              <label className="field">
                <span>Valor total (R$) <b aria-hidden="true">*</b></span>
                <input
                  className="tabular"
                  inputMode="decimal"
                  placeholder="0,00"
                  required
                  value={totalInput}
                  onChange={(event) => setTotalInput(event.target.value)}
                  onBlur={() => setTotalInput(totalInput ? centsToMoneyInput(totalCents) : "")}
                />
              </label>
              {(payments.length === 0 || moneyToCents(paidInput) > 0) && (
                <label className="field">
                  <span>Valor pago sem discriminação (R$)</span>
                  <input
                    className="tabular"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={paidInput}
                    onChange={(event) => setPaidInput(event.target.value)}
                    onBlur={() => setPaidInput(paidInput ? centsToMoneyInput(moneyToCents(paidInput)) : "")}
                  />
                </label>
              )}
              <label className="invoice-toggle span-two">
                <input
                  type="checkbox"
                  checked={invoiceIssued}
                  disabled={isSigned}
                  onChange={(event) => setInvoiceIssued(event.target.checked)}
                />
                <span>Nota fiscal emitida para este recibo</span>
              </label>
            </div>
          </section>

          <section className="form-section">
            <div className="section-heading-row">
              <div>
                <h2>Extrato de pagamentos</h2>
                <p>Adicione cada pagamento para detalhar data, valor e forma.</p>
              </div>
              <div className="receipt-payment-actions">
                {missingCents > 0 && (
                  <button
                    className="button secondary compact"
                    type="button"
                    onClick={settleRemaining}
                  >
                    Quitar restante
                  </button>
                )}
                <button className="button secondary" type="button" onClick={addPayment}>
                  Adicionar pagamento
                </button>
              </div>
            </div>
            {payments.length > 0 && (
              <>
                <div className="payment-editor-head" aria-hidden="true">
                  <span>Data</span><span>Valor (R$)</span><span>Forma de pagamento</span><span />
                </div>
                <div className="payment-editor-list">
                  {payments.map((payment, index) => (
                    <div className="payment-editor-row" key={payment.key}>
                      <label className="field">
                        <span className="sr-only">Data do pagamento {index + 1}</span>
                        <input
                          aria-label={`Data do pagamento ${index + 1}`}
                          type="date"
                          required
                          value={payment.data_pagamento}
                          onChange={(event) => updatePayment(payment.key, "data_pagamento", event.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span className="sr-only">Valor do pagamento {index + 1}</span>
                        <input
                          aria-label={`Valor do pagamento ${index + 1}`}
                          className="tabular"
                          inputMode="decimal"
                          required
                          placeholder="0,00"
                          value={payment.valor}
                          onChange={(event) => updatePayment(payment.key, "valor", event.target.value)}
                          onBlur={() => updatePayment(
                            payment.key,
                            "valor",
                            payment.valor ? centsToMoneyInput(moneyToCents(payment.valor)) : "",
                          )}
                        />
                      </label>
                      <label className="field">
                        <span className="sr-only">Forma de pagamento {index + 1}</span>
                        <select
                          aria-label={`Forma de pagamento ${index + 1}`}
                          value={payment.forma_pagamento}
                          onChange={(event) => {
                            const method = paymentMethods.find((item) => item === event.target.value);
                            if (method) updatePayment(payment.key, "forma_pagamento", method);
                          }}
                        >
                          {paymentMethods.map((method) => <option key={method}>{method}</option>)}
                        </select>
                      </label>
                      <button
                        className="button danger compact payment-remove"
                        type="button"
                        aria-label={`Remover pagamento ${index + 1}`}
                        onClick={() => removePayment(payment.key)}
                      >
                        Remover
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          <section className="receipt-totals" aria-label="Resumo financeiro">
            <div><span>Total</span><strong>{formatCurrency(totalCents)}</strong></div>
            <div><span>Pago</span><strong>{formatCurrency(paidCents)}</strong></div>
            <div className="missing-total"><span>Falta</span><strong>{formatCurrency(missingCents)}</strong></div>
          </section>
          <p className="muted receipt-note">Falta é calculada como o maior valor entre zero e Total menos Pago.</p>

          <div className="form-actions receipt-form-actions">
            <button className="button secondary" type="button" onClick={onCancel}>Cancelar</button>
            <button className="button primary" disabled={saving || isSigned} type="submit">
              {saving ? "Salvando…" : "Salvar recibo"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function localDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Não foi possível carregar o recibo.";
}
