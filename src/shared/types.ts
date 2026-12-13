import type { TransportArticle } from "./transportDescription";

export interface CompanyProfile {
  id: number;
  nome_fantasia: string;
  razao_social: string;
  cnpj: string;
  telefone: string;
  logo_path: string | null;
  assinatura_empresa_path: string | null;
  updated_at: string;
}

export interface Customer {
  id: number;
  nome: string;
  cpf: string;
  telefone: string;
  endereco: string;
  created_at: string;
  updated_at: string;
  recibos_count: number;
  recibos_pendentes_count: number;
  saldo_em_aberto: number;
}

export interface CustomerInput {
  id?: number;
  nome: string;
  cpf: string;
  telefone: string;
  endereco: string;
}

export interface CompanyInput {
  nome_fantasia: string;
  razao_social: string;
  cnpj: string;
  telefone: string;
  logo_path: string | null;
  assinatura_empresa_path: string | null;
}

export type MediaKind = "logo" | "company-signature";
export const paymentMethods = [
  "Pix",
  "Dinheiro",
  "Cheque",
  "Cartão de Débito",
  "Cartão de Crédito",
] as const;
export type PaymentMethod = (typeof paymentMethods)[number];

export interface ReceiptPayment {
  id: number;
  recibo_id: number;
  data_pagamento: string;
  valor: number;
  forma_pagamento: PaymentMethod;
}

export interface ReceiptPaymentInput {
  data_pagamento: string;
  valor: number;
  forma_pagamento: PaymentMethod;
}

export interface ReceiptSummary {
  id: number;
  cliente_id: number;
  cliente_nome: string;
  descricao: string;
  valor_total: number;
  valor_pago: number;
  nota_fiscal_emitida: boolean;
  parcela_artigo: TransportArticle;
  parcela_nome_aluno: string;
  parcela_mes: number;
  parcela_ano: number;
  status_pagamento: "QUITADO" | "PENDENTE";
  status_assinatura: "PENDENTE" | "ASSINADO";
  empresa_assinou: boolean;
  empresa_assinada_em: string | null;
  assinatura_cliente_path: string | null;
  assinado_em: string | null;
  criado_em: string;
  pdf_path: string | null;
  pagamentos_count?: number;
}

export interface ReceiptDetails extends ReceiptSummary {
  cliente_telefone: string;
  cliente_endereco: string;
  cliente_cpf: string;
  pagamentos: ReceiptPayment[];
}

export interface ReceiptInput {
  id?: number;
  cliente_id: number;
  descricao: string;
  valor_total: number;
  valor_pago: number;
  nota_fiscal_emitida: boolean;
  parcela_artigo: TransportArticle;
  parcela_nome_aluno: string;
  parcela_mes: number;
  parcela_ano: number;
  pagamentos: ReceiptPaymentInput[];
}

export type ReceiptSignatureParty = "empresa" | "cliente";

export type ReportStatusFilter = "todos" | "quitado" | "pendente";
export type ReportPaymentMethodFilter = PaymentMethod | "Todas";
export type ReportInvoiceFilter = "todas" | "com_nf" | "sem_nf";

export interface CustomerReportFilters {
  ano_parcela: number;
  cliente_ids: number[];
  limite_clientes: number | null;
  data_inicio: string;
  data_fim: string;
  forma_pagamento: ReportPaymentMethodFilter;
  situacao: ReportStatusFilter;
  nota_fiscal: ReportInvoiceFilter;
}

export interface CustomerReportPayment {
  data_pagamento: string;
  valor: number;
  forma_pagamento: PaymentMethod | null;
  sem_extrato?: boolean;
}

export interface CustomerReportReceipt {
  id: number;
  cliente_id: number;
  cliente_nome: string;
  cliente_cpf: string;
  descricao: string;
  criado_em: string;
  valor_total: number;
  valor_pago: number;
  valor_falta: number;
  nota_fiscal_emitida: boolean;
  parcela_artigo: TransportArticle;
  parcela_nome_aluno: string;
  parcela_mes: number;
  parcela_ano: number;
  pagamentos: CustomerReportPayment[];
}

export interface CustomerReport {
  filtros: CustomerReportFilters;
  recibos: CustomerReportReceipt[];
  clientes_incluidos: number;
  calendario_anos: number[];
  calendarios: CustomerReportCalendar[];
  valor_total_contratado: number;
  contratado_com_nota_fiscal: number;
  contratado_sem_nota_fiscal: number;
  valor_pago_no_periodo: number;
  pago_com_nota_fiscal: number;
  pago_sem_nota_fiscal: number;
  valor_em_aberto: number;
  em_aberto_com_nota_fiscal: number;
  em_aberto_sem_nota_fiscal: number;
}

export type MonthlyReceiptStatus = "quitado" | "pendente" | "sem_recibo";

export interface CustomerReportCalendar {
  cliente_id: number;
  ano: number;
  meses: MonthlyReceiptStatus[];
}

export interface AnnualTaxReport {
  ano_calendario: number;
  anos_disponiveis: number[];
  resumo: {
    valor_contratado: number;
    contratado_com_nota_fiscal: number;
    contratado_sem_nota_fiscal: number;
    valor_recebido: number;
    recebido_com_nota_fiscal: number;
    recebido_sem_nota_fiscal: number;
    saldo_pendente: number;
    pendente_com_nota_fiscal: number;
    pendente_sem_nota_fiscal: number;
    clientes_count: number;
    recibos_count: number;
  };
  meses: Array<{
    mes: number;
    valor_recebido: number;
    recebido_com_nota_fiscal: number;
    recebido_sem_nota_fiscal: number;
    pagamentos_count: number;
  }>;
  clientes: Array<{
    cliente_id: number;
    nome: string;
    cpf: string;
    valor_recebido: number;
    recebido_com_nota_fiscal: number;
    recebido_sem_nota_fiscal: number;
    valor_contratado: number;
    contratado_com_nota_fiscal: number;
    contratado_sem_nota_fiscal: number;
    saldo_pendente: number;
    pendente_com_nota_fiscal: number;
    pendente_sem_nota_fiscal: number;
    recibos_count: number;
    pagamentos_count: number;
  }>;
}

export type UpdateState =
  | { status: "disabled"; message: string }
  | { status: "checking"; message: string }
  | { status: "available"; version: string; message: string }
  | { status: "downloading"; version: string; percent: number; message: string }
  | { status: "downloaded"; version: string; message: string }
  | { status: "error"; message: string };

export interface DpayApi {
  getAppVersion(): Promise<string>;
  getCompany(): Promise<CompanyProfile>;
  saveCompany(input: CompanyInput): Promise<CompanyProfile>;
  importMedia(kind: MediaKind): Promise<string | null>;
  saveSignature(dataUrl: string): Promise<string>;
  readMedia(filePath: string | null): Promise<string | null>;
  listCustomers(search: string): Promise<Customer[]>;
  saveCustomer(input: CustomerInput): Promise<Customer>;
  deleteCustomer(id: number): Promise<void>;
  getCustomerReport(filters: CustomerReportFilters): Promise<CustomerReport>;
  exportCustomerReportPdf(filters: CustomerReportFilters, calendarYear: number): Promise<string>;
  getAnnualTaxReport(year: number): Promise<AnnualTaxReport>;
  exportAnnualTaxPdf(year: number): Promise<string>;
  copyText(text: string): Promise<void>;
  openGeneratedPdf(filePath: string): Promise<void>;
  showGeneratedPdf(filePath: string): Promise<void>;
  listReceipts(): Promise<ReceiptSummary[]>;
  getReceipt(id: number): Promise<ReceiptDetails>;
  setReceiptSignatureStatus(
    id: number,
    party: ReceiptSignatureParty,
    signed: boolean,
  ): Promise<ReceiptDetails>;
  saveReceipt(input: ReceiptInput): Promise<number>;
  exportReceiptPdf(id: number): Promise<string>;
  openReceiptPdf(id: number): Promise<void>;
  openReceiptFolder(id: number): Promise<void>;
  exportBackup(): Promise<string | null>;
  getLastBackup(): Promise<string | null>;
  restoreBackup(): Promise<boolean>;
  setWhatsAppPanelBounds(bounds: { x: number; y: number; width: number; height: number } | null): Promise<void>;
  openWhatsAppChat(phone: string): Promise<void>;
  openWhatsAppExternal(): Promise<void>;
  reloadWhatsApp(): Promise<void>;
  onWhatsAppError(listener: (message: string) => void): () => void;
  checkForUpdates(): Promise<UpdateState>;
  downloadUpdate(): Promise<void>;
  installUpdate(): Promise<void>;
  onUpdateState(listener: (state: UpdateState) => void): () => void;
}
