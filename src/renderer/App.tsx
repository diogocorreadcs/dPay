import { useEffect, useState } from "react";
import type { Customer } from "../shared/types";
import type { UpdateState } from "../shared/types";
import dpayLogo from "../../assets/dpay-logo.png";
import CompanyPage from "./pages/CompanyPage";
import ClientsPage from "./pages/ClientsPage";
import ReceiptEditorPage from "./pages/ReceiptEditorPage";
import ReceiptViewPage from "./pages/ReceiptViewPage";
import ReceiptsPage from "./pages/ReceiptsPage";
import CustomerReportPage from "./pages/CustomerReportPage";

type Section = "clients" | "receipts" | "reports" | "company";
type ReceiptPage = "list" | "edit" | "view";

export default function App() {
  const [section, setSection] = useState<Section>("clients");
  const [receiptPage, setReceiptPage] = useState<ReceiptPage>("list");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [selectedReceiptId, setSelectedReceiptId] = useState<number | null>(null);
  const [reportCustomerId, setReportCustomerId] = useState<number | null>(null);
  const [customerCount, setCustomerCount] = useState(0);
  const [receiptCount, setReceiptCount] = useState(0);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);

  useEffect(() => {
    void window.dpay.listCustomers("").then((customers) => setCustomerCount(customers.length));
    void window.dpay.listReceipts().then((receipts) => setReceiptCount(receipts.length));
    return window.dpay.onUpdateState((state) => {
      setUpdateState(state.status === "checking" || state.status === "disabled" ? null : state);
    });
  }, []);

  function startReceipt(customer: Customer | null = null) {
    setSelectedCustomer(customer);
    setSelectedReceiptId(null);
    setReceiptPage("edit");
    setSection("receipts");
  }

  function editReceipt(id: number) {
    setSelectedReceiptId(id);
    setSelectedCustomer(null);
    setReceiptPage("edit");
  }

  function viewReceipt(id: number) {
    setSelectedReceiptId(id);
    setReceiptPage("view");
  }

  function returnToReceiptList() {
    setSelectedReceiptId(null);
    setSelectedCustomer(null);
    setReceiptPage("list");
  }

  function openCustomerReport(customerId: number | null = null) {
    setReportCustomerId(customerId);
    setSection("reports");
  }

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
            onClick={() => setSection("clients")}
          >
            Clientes <span className="nav-count">{customerCount}</span>
          </button>
          <button
            className={section === "receipts" ? "nav-item active" : "nav-item"}
            onClick={() => {
              setSection("receipts");
              setReceiptPage("list");
              setSelectedCustomer(null);
              setSelectedReceiptId(null);
            }}
          >
            Recibos <span className="nav-count">{receiptCount}</span>
          </button>
          <button
            className={section === "reports" ? "nav-item active" : "nav-item"}
            onClick={() => openCustomerReport()}
          >
            Relatórios
          </button>
          <button
            className={section === "company" ? "nav-item active" : "nav-item"}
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
          <span>Área do proprietário</span>
          <span className="local-status"><i aria-hidden="true" /> Operação local</span>
        </header>
        <div className="page-content">
          {section === "clients" && (
            <ClientsPage
              onCreateReceipt={startReceipt}
              onOpenReport={(customer) => openCustomerReport(customer.id)}
              onCountChange={setCustomerCount}
            />
          )}
          {section === "reports" && (
            <CustomerReportPage
              key={reportCustomerId ?? "all"}
              initialCustomerId={reportCustomerId}
            />
          )}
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
              key={selectedReceiptId ?? selectedCustomer?.id ?? "new"}
              receiptId={selectedReceiptId}
              initialCustomer={selectedCustomer}
              onCancel={returnToReceiptList}
              onSaved={(id) => {
                setSelectedReceiptId(id);
                setSelectedCustomer(null);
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
            />
          )}
        </div>
      </main>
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
    </div>
  );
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
