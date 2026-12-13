import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Customer, CustomerInput } from "../../shared/types";
import { formatCurrency } from "../../shared/money";
import {
  formatCpf,
  maskCpf,
  maskPhone,
  toWhatsAppPhoneNumber,
} from "../../shared/validation";
import { showActionToast } from "../actionToast";

const emptyCustomer: CustomerInput = { nome: "", cpf: "", telefone: "", endereco: "" };

export default function ClientsPage({
  onCreateReceipt,
  onOpenWhatsApp,
  onOpenReport,
  onCountChange,
}: {
  onCreateReceipt: (customer: Customer) => void;
  onOpenWhatsApp: (phone: string) => void;
  onOpenReport: (customer: Customer) => void;
  onCountChange: (count: number) => void;
}) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<CustomerInput | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const customersWithReceipts = customers.filter((customer) => customer.recibos_count > 0).length;
  const linkedReceiptCount = customers.reduce((sum, customer) => sum + customer.recibos_count, 0);

  async function loadCustomers(term = search) {
    setLoading(true);
    try {
      const result = await window.dpay.listCustomers(term);
      setCustomers(result);
      if (!term) onCountChange(result.length);
      setError("");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timeout = window.setTimeout(() => void loadCustomers(search), 160);
    return () => window.clearTimeout(timeout);
  }, [search]);

  function update<K extends keyof CustomerInput>(key: K, value: CustomerInput[K]) {
    setForm((current) => current ? { ...current, [key]: value } : current);
  }

  async function saveCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    setSaving(true);
    setError("");
    try {
      const updating = form.id !== undefined;
      await window.dpay.saveCustomer(form);
      setForm(null);
      await loadCustomers();
      showActionToast(updating ? "Cliente atualizado." : "Cliente cadastrado.");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function deleteCustomer(customer: Customer) {
    const confirmation = window.confirm(
      `Excluir ${customer.nome}?\n\nO histórico de recibos vinculado será preservado. Clientes com recibos não poderão ser excluídos.`,
    );
    if (!confirmation) return;
    setError("");
    try {
      await window.dpay.deleteCustomer(customer.id);
      await loadCustomers();
      showActionToast("Cliente excluído.");
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  return (
    <section className="clients-page">
      <div className="page-heading clients-heading">
        <div>
          <div className="eyebrow">RELACIONAMENTO</div>
          <h1>Clientes</h1>
          <p>Contatos, recibos e histórico de cada família.</p>
        </div>
        <button className="button primary" onClick={() => setForm({ ...emptyCustomer })}>
          Novo cliente
        </button>
      </div>

      <div className="client-overview" aria-label="Resumo dos clientes na lista">
        <span><strong className="tabular">{customersWithReceipts}</strong> com recibos</span>
        <span><strong className="tabular">{linkedReceiptCount}</strong> recibos vinculados</span>
      </div>

      <div className="list-toolbar">
        <label className="search-field">
          <span className="sr-only">Buscar clientes</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por nome, CPF, telefone ou endereço"
          />
        </label>
        <span className="result-count">{customers.length} {customers.length === 1 ? "cliente" : "clientes"}</span>
      </div>

      {error && <p className="form-message error-message" role="alert">{error}</p>}

      {form && (
        <form className="customer-form" onSubmit={(event) => void saveCustomer(event)}>
          <div className="customer-form-heading">
            <h2>{form.id ? "Editar cliente" : "Novo cliente"}</h2>
            <button type="button" className="text-button" onClick={() => setForm(null)}>Cancelar</button>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>Nome <b aria-hidden="true">*</b></span>
              <input
                autoFocus
                required
                maxLength={120}
                value={form.nome}
                onChange={(event) => update("nome", event.target.value)}
              />
            </label>
            <label className="field">
              <span>CPF</span>
              <input
                className="tabular"
                inputMode="numeric"
                autoComplete="off"
                maxLength={14}
                placeholder="000.000.000-00"
                value={maskCpf(form.cpf)}
                onChange={(event) => update("cpf", maskCpf(event.target.value))}
              />
            </label>
            <label className="field">
              <span>Telefone</span>
              <input
                className="tabular"
                inputMode="tel"
                maxLength={16}
                placeholder="(00) 00000-0000"
                value={form.telefone}
                onChange={(event) => update("telefone", maskPhone(event.target.value))}
              />
            </label>
            <label className="field span-two">
              <span>Endereço</span>
              <input
                maxLength={240}
                value={form.endereco}
                onChange={(event) => update("endereco", event.target.value)}
              />
            </label>
          </div>
          <div className="form-actions">
            <button className="button primary" disabled={saving} type="submit">
              {saving ? "Salvando…" : "Salvar cliente"}
            </button>
          </div>
        </form>
      )}

      <div className="customer-list" aria-live="polite">
        {loading ? (
          <p className="empty-state">Carregando clientes…</p>
        ) : customers.length === 0 ? (
          <div className="empty-state">
            <h2>{search ? "Nenhum resultado" : "Sua lista começa aqui"}</h2>
            <p>{search ? "Tente outro nome, telefone ou endereço." : "Cadastre o primeiro cliente para começar."}</p>
          </div>
        ) : customers.map((customer) => {
          const whatsappPhone = toWhatsAppPhoneNumber(customer.telefone);
          return (
            <article className="customer-row" key={customer.id}>
            <div className="customer-details">
              <h2>{customer.nome}</h2>
              <p>
                {[customer.cpf && `CPF ${formatCpf(customer.cpf)}`, customer.telefone, customer.endereco]
                  .filter(Boolean).join(" · ") || "Sem CPF, telefone ou endereço"}
              </p>
              {customer.recibos_count > 0 && (
                <span className="receipt-count">
                  {customer.recibos_count} {customer.recibos_count === 1 ? "recibo vinculado" : "recibos vinculados"}
                </span>
              )}
              <span className={`customer-receivables ${customer.recibos_pendentes_count > 0 ? "pending" : ""}`}>
                {customer.recibos_pendentes_count > 0
                  ? `${customer.recibos_pendentes_count} pendentes · ${formatCurrency(customer.saldo_em_aberto)} em aberto`
                  : "Sem recibos pendentes"}
              </span>
            </div>
            <div className="customer-actions">
              <button className="button primary receipt-button" onClick={() => onCreateReceipt(customer)}>
                Criar recibo
              </button>
              <button
                className="button secondary compact"
                type="button"
                disabled={!whatsappPhone}
                title={whatsappPhone ? "Abrir conversa no WhatsApp Web" : "Cadastre um telefone válido para o Brasil"}
                onClick={() => whatsappPhone && onOpenWhatsApp(whatsappPhone)}
              >
                WhatsApp
              </button>
              <button className="button secondary compact" onClick={() => onOpenReport(customer)}>
                Relatório
              </button>
              <button
                className="button secondary compact"
                onClick={() => setForm({
                  id: customer.id,
                  nome: customer.nome,
                  cpf: customer.cpf,
                  telefone: customer.telefone,
                  endereco: customer.endereco,
                })}
              >
                Editar
              </button>
              <button className="button danger compact" onClick={() => void deleteCustomer(customer)}>
                Excluir
              </button>
            </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Não foi possível concluir a operação.";
}
