import { useEffect, useRef, useState } from "react";
import type { Customer } from "../shared/types";
import type { UpdateState } from "../shared/types";
import dpayLogo from "../../assets/dpay-logo.png";
import CompanyPage from "./pages/CompanyPage";
import ClientsPage from "./pages/ClientsPage";
import ReceiptEditorPage from "./pages/ReceiptEditorPage";
import ReceiptViewPage from "./pages/ReceiptViewPage";
import ReceiptsPage from "./pages/ReceiptsPage";
import CustomerReportPage from "./pages/CustomerReportPage";
import IncomeTaxPage from "./pages/IncomeTaxPage";
import WhatsAppPanel from "./components/WhatsAppPanel";
import {
  subscribeToActionToasts,
  type ActionToastDetail,
} from "./actionToast";

type Section = "clients" | "receipts" | "reports" | "income-tax" | "company";
type ReceiptPage = "list" | "edit" | "view";
type ManualUpdateFeedback = {
  kind: "checking" | "success" | "notice" | "error";
  message: string;
} | null;
type ActionToastState = ActionToastDetail & { id: number };
type WhatsAppChatRequest = { phone: string; sequence: number };

export default function App() {
  const [section, setSection] = useState<Section>("clients");
  const [receiptPage, setReceiptPage] = useState<ReceiptPage>("list");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [selectedReceiptId, setSelectedReceiptId] = useState<number | null>(null);
  const [repeatReceiptId, setRepeatReceiptId] = useState<number | null>(null);
  const [reportCustomerId, setReportCustomerId] = useState<number | null>(null);
  const [customerCount, setCustomerCount] = useState(0);
  const [receiptCount, setReceiptCount] = useState(0);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [appVersion, setAppVersion] = useState("…");
  const [manualChecking, setManualChecking] = useState(false);
  const [manualUpdateFeedback, setManualUpdateFeedback] = useState<ManualUpdateFeedback>(null);
  const [actionToast, setActionToast] = useState<ActionToastState | null>(null);
  const [whatsAppChatRequest, setWhatsAppChatRequest] = useState<WhatsAppChatRequest | null>(null);
  const [pdfActionBusy, setPdfActionBusy] = useState(false);
  const manualCheckingRef = useRef(false);
  const toastSequence = useRef(0);
  const whatsAppRequestSequence = useRef(0);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    void window.dpay.listCustomers("").then((customers) => setCustomerCount(customers.length));
    void window.dpay.listReceipts().then((receipts) => setReceiptCount(receipts.length));
    void window.dpay.getAppVersion()
      .then(setAppVersion)
      .catch((cause: unknown) => setManualUpdateFeedback({
        kind: "error",
        message: cause instanceof Error ? cause.message : "Não foi possível consultar a versão do aplicativo.",
      }));
    const unsubscribeUpdates = window.dpay.onUpdateState((state) => {
      setUpdateState(state.status === "checking" || state.status === "disabled" ? null : state);
      if (manualCheckingRef.current && state.status !== "checking") {
        manualCheckingRef.current = false;
        setManualChecking(false);
        setManualUpdateFeedback(feedbackForUpdateState(state));
      }
    });
    const unsubscribeToasts = subscribeToActionToasts((detail) => {
      setActionToast({ ...detail, id: ++toastSequence.current });
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(
        () => setActionToast(null),
        detail.pdfPath ? 12000 : 4800,
      );
    });
    return () => {
      unsubscribeUpdates();
      unsubscribeToasts();
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    };
  }, []);

  async function runPdfAction(action: "open" | "show") {
    if (!actionToast?.pdfPath || pdfActionBusy) return;
    setPdfActionBusy(true);
    try {
      if (action === "open") await window.dpay.openGeneratedPdf(actionToast.pdfPath);
      else await window.dpay.showGeneratedPdf(actionToast.pdfPath);
    } catch (cause) {
      setActionToast({
        message: cause instanceof Error ? cause.message : "Não foi possível acessar o PDF.",
        tone: "error",
        id: ++toastSequence.current,
      });
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setActionToast(null), 6500);
    } finally {
      setPdfActionBusy(false);
    }
  }

  async function checkForUpdates() {
    manualCheckingRef.current = true;
    setManualChecking(true);
    setManualUpdateFeedback({ kind: "checking", message: "Verificando atualizações…" });
    try {
      const state = await window.dpay.checkForUpdates();
      if (state.status !== "checking") {
        manualCheckingRef.current = false;
        setManualChecking(false);
        setManualUpdateFeedback(feedbackForUpdateState(state));
      }
    } catch (cause) {
      manualCheckingRef.current = false;
      setManualChecking(false);
      setManualUpdateFeedback({
        kind: "error",
        message: cause instanceof Error
          ? cause.message
          : "Não foi possível verificar atualizações. Confira a conexão e tente novamente.",
      });
    }
  }

  function startReceipt(customer: Customer | null = null) {
    setSelectedCustomer(customer);
    setSelectedReceiptId(null);
    setRepeatReceiptId(null);
    setReceiptPage("edit");
    setSection("receipts");
  }

  function editReceipt(id: number) {
    setSelectedReceiptId(id);
    setRepeatReceiptId(null);
    setSelectedCustomer(null);
    setReceiptPage("edit");
  }

  function viewReceipt(id: number) {
    setSelectedReceiptId(id);
    setRepeatReceiptId(null);
    setReceiptPage("view");
    setSection("receipts");
  }

  function repeatReceipt(id: number) {
    setSelectedCustomer(null);
    setSelectedReceiptId(null);
    setRepeatReceiptId(id);
    setReceiptPage("edit");
    setSection("receipts");
  }

  function returnToReceiptList() {
    setSelectedReceiptId(null);
    setSelectedCustomer(null);
    setRepeatReceiptId(null);
    setReceiptPage("list");
  }

  function openCustomerReport(customerId: number | null = null) {
    setReportCustomerId(customerId);
    setSection("reports");
  }

  const sectionName = section === "income-tax"
    ? "Demonstrativo IRPF"
    : section === "reports"
      ? "Relatórios"
      : section === "company"
        ? "Empresa"
        : section === "receipts"
          ? receiptPage === "list"
            ? "Recibos"
            : receiptPage === "edit"
              ? "Editar recibo"
              : "Visualizar recibo"
          : "Clientes";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand"
          href="#clientes"
          onClick={(event) => {
            event.preventDefault();
            setSection("clients");
          }}
          aria-label="dPay, início"
        >
          <img className="brand-logo" src={dpayLogo} alt="" draggable={false} />
        </a>
        <div className="sidebar-label">GESTÃO</div>
        <nav className="primary-nav" aria-label="Navegação principal">
          <button
            className={section === "clients" ? "nav-item active" : "nav-item"}
            aria-current={section === "clients" ? "page" : undefined}
            onClick={() => setSection("clients")}
          >
            Clientes <span className="nav-count">{customerCount}</span>
          </button>
          <button
            className={section === "receipts" ? "nav-item active" : "nav-item"}
            aria-current={section === "receipts" ? "page" : undefined}
            onClick={() => {
              setSection("receipts");
              setReceiptPage("list");
              setSelectedCustomer(null);
              setSelectedReceiptId(null);
              setRepeatReceiptId(null);
            }}
          >
            Recibos <span className="nav-count">{receiptCount}</span>
          </button>
          <button
            className={section === "reports" ? "nav-item active" : "nav-item"}
            aria-current={section === "reports" ? "page" : undefined}
            onClick={() => openCustomerReport()}
          >
            Relatórios
          </button>
          <button
            className={section === "income-tax" ? "nav-item active" : "nav-item"}
            aria-current={section === "income-tax" ? "page" : undefined}
            onClick={() => setSection("income-tax")}
          >
            Demonstrativo IRPF
          </button>
          <button
            className={section === "company" ? "nav-item active" : "nav-item"}
            aria-current={section === "company" ? "page" : undefined}
            onClick={() => setSection("company")}
          >
            Empresa
          </button>
        </nav>
        <div className="sidebar-bottom">
          <span>Dados armazenados neste computador</span>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <span className="topbar-context">{sectionName}</span>
          <div className="topbar-actions">
            <span className="app-version">v{appVersion}</span>
            <button
              className="button secondary compact update-check-button"
              type="button"
              disabled={manualChecking}
              onClick={() => void checkForUpdates()}
            >
              {manualChecking ? "Verificando…" : "Buscar atualizações"}
            </button>
            <span className="local-status"><i aria-hidden="true" /> Operação local</span>
          </div>
        </header>
        <div className="page-content">
          {section === "clients" && (
            <ClientsPage
              onCreateReceipt={startReceipt}
              onOpenWhatsApp={(phone) => setWhatsAppChatRequest({
                phone,
                sequence: ++whatsAppRequestSequence.current,
              })}
              onOpenReport={(customer) => openCustomerReport(customer.id)}
              onCountChange={setCustomerCount}
            />
          )}
          {section === "reports" && (
            <CustomerReportPage
              key={reportCustomerId ?? "all"}
              initialCustomerId={reportCustomerId}
              onOpenReceipt={viewReceipt}
            />
          )}
          {section === "income-tax" && <IncomeTaxPage />}
          {section === "company" && <CompanyPage />}
          {section === "receipts" && receiptPage === "list" && (
            <ReceiptsPage
              onCreate={() => startReceipt()}
              onOpen={viewReceipt}
              onEdit={editReceipt}
            />
          )}
          {section === "receipts" && receiptPage === "edit" && (
            <ReceiptEditorPage
              key={selectedReceiptId ?? repeatReceiptId ?? selectedCustomer?.id ?? "new"}
              receiptId={selectedReceiptId}
              repeatFromReceiptId={repeatReceiptId}
              initialCustomer={selectedCustomer}
              onCancel={returnToReceiptList}
              onSaved={(id) => {
                setSelectedReceiptId(id);
                setSelectedCustomer(null);
                setRepeatReceiptId(null);
                setReceiptCount((count) => selectedReceiptId === null ? count + 1 : count);
                setReceiptPage("view");
              }}
            />
          )}
          {section === "receipts" && receiptPage === "view" && selectedReceiptId !== null && (
            <ReceiptViewPage
              key={selectedReceiptId}
              receiptId={selectedReceiptId}
              onBack={returnToReceiptList}
              onEdit={editReceipt}
              onRepeat={repeatReceipt}
            />
          )}
        </div>
      </main>
      {actionToast && (
        <aside
          className={`action-toast ${actionToast.tone === "error" ? "error" : ""}`}
          role={actionToast.tone === "error" ? "alert" : "status"}
          aria-live="polite"
          key={actionToast.id}
        >
          <div className="action-toast-copy">{actionToast.message}</div>
          <div className="action-toast-actions">
            {actionToast.pdfPath && (
              <>
                <button
                  className="button primary compact"
                  type="button"
                  disabled={pdfActionBusy}
                  onClick={() => void runPdfAction("open")}
                >
                  {pdfActionBusy ? "Abrindo…" : "Abrir PDF"}
                </button>
                <button
                  className="button secondary compact"
                  type="button"
                  disabled={pdfActionBusy}
                  onClick={() => void runPdfAction("show")}
                >
                  Abrir pasta
                </button>
              </>
            )}
            <button
              className="toast-close"
              type="button"
              onClick={() => setActionToast(null)}
              aria-label="Fechar notificação"
            >
              Fechar
            </button>
          </div>
        </aside>
      )}
      {manualUpdateFeedback && (
        <div
          className={`manual-update-feedback ${manualUpdateFeedback.kind}`}
          role={manualUpdateFeedback.kind === "error" ? "alert" : "status"}
          aria-live="polite"
        >
          <span>{manualUpdateFeedback.message}</span>
          {manualUpdateFeedback.kind !== "checking" && (
            <button
              className="text-button"
              type="button"
              onClick={() => setManualUpdateFeedback(null)}
              aria-label="Fechar mensagem de atualização"
            >
              Fechar
            </button>
          )}
        </div>
      )}
      {updateState && (
        <UpdateToast
          state={updateState}
          onDismiss={() => setUpdateState(null)}
          onDownload={() => {
            void window.dpay.downloadUpdate().catch((cause: unknown) => {
              setUpdateState({
                status: "error",
                message: cause instanceof Error ? cause.message : "Não foi possível baixar a atualização.",
              });
            });
          }}
          onInstall={() => {
            void window.dpay.installUpdate().catch((cause: unknown) => {
              setUpdateState({
                status: "error",
                message: cause instanceof Error ? cause.message : "Não foi possível instalar a atualização.",
              });
            });
          }}
        />
      )}
      <WhatsAppPanel chatRequest={whatsAppChatRequest} />
    </div>
  );
}

function feedbackForUpdateState(state: UpdateState): NonNullable<ManualUpdateFeedback> {
  if (state.status === "available") {
    return { kind: "success", message: `Atualização ${state.version} disponível para baixar.` };
  }
  if (state.status === "disabled") {
    return state.message.toLocaleLowerCase("pt-BR").includes("atualizado")
      ? { kind: "success", message: "O dPay já está na versão mais recente." }
      : { kind: "notice", message: "A busca está disponível nas versões instaladas com um canal de atualização publicado." };
  }
  if (state.status === "error") return { kind: "error", message: state.message };
  return { kind: "notice", message: state.message };
}

function UpdateToast({
  state,
  onDismiss,
  onDownload,
  onInstall,
}: {
  state: UpdateState;
  onDismiss: () => void;
  onDownload: () => void;
  onInstall: () => void;
}) {
  return (
    <aside className="update-toast" role={state.status === "error" ? "alert" : "status"} aria-live="polite">
      <div className="update-toast-copy">
        <strong>
          {state.status === "available" ? "Atualização disponível" :
            state.status === "downloading" ? "Baixando atualização" :
              state.status === "downloaded" ? "Atualização pronta" : "Atualização"}
        </strong>
        <span>{state.message}</span>
        {state.status === "downloading" && (
          <progress max={100} value={state.percent} aria-label={`Download ${state.percent}%`} />
        )}
      </div>
      <div className="update-toast-actions">
        {state.status === "available" && (
          <button className="button primary compact" type="button" onClick={onDownload}>Baixar</button>
        )}
        {state.status === "downloaded" && (
          <button className="button primary compact" type="button" onClick={onInstall}>Reiniciar</button>
        )}
        {(state.status === "error" || state.status === "available" || state.status === "downloaded") && (
          <button className="text-button" type="button" onClick={onDismiss}>Fechar</button>
        )}
      </div>
    </aside>
  );
}
