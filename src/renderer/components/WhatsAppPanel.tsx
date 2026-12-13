import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

type PanelMode = "floating" | "split";
type PanelBox = { x: number; y: number; width: number; height: number };
type PointerAction =
  | { kind: "move"; pointerX: number; pointerY: number; box: PanelBox }
  | { kind: "resize"; pointerX: number; pointerY: number; box: PanelBox };

const minimumWidth = 300;
const minimumHeight = 250;
const maximumWidth = 760;
const maximumHeight = 900;

export default function WhatsAppPanel() {
  const [visible, setVisible] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mode, setMode] = useState<PanelMode>("floating");
  const [box, setBox] = useState<PanelBox>(() => ({
    x: Math.max(12, window.innerWidth - 452),
    y: Math.max(12, window.innerHeight - 592),
    width: 428,
    height: 560,
  }));
  const [error, setError] = useState("");
  const contentRef = useRef<HTMLDivElement>(null);
  const pointerAction = useRef<PointerAction | null>(null);

  useLayoutEffect(() => {
    if (!visible || collapsed || !contentRef.current) {
      void window.dpay.setWhatsAppPanelBounds(null)
        .catch((cause: unknown) => setError(errorMessage(cause)));
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      const bounds = contentRef.current?.getBoundingClientRect();
      if (!bounds) return;
      void window.dpay.setWhatsAppPanelBounds({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      }).catch((cause: unknown) => setError(errorMessage(cause)));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [visible, collapsed, mode, box]);

  useEffect(() => {
    const unsubscribe = window.dpay.onWhatsAppError(setError);
    function resizePanel() {
      setBox((current) => clampBox(current));
    }
    window.addEventListener("resize", resizePanel);
    return () => {
      window.removeEventListener("resize", resizePanel);
      void window.dpay.setWhatsAppPanelBounds(null);
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    function movePointer(event: PointerEvent) {
      const action = pointerAction.current;
      if (!action) return;
      const dx = event.clientX - action.pointerX;
      const dy = event.clientY - action.pointerY;
      setBox(action.kind === "move"
        ? clampBox({ ...action.box, x: action.box.x + dx, y: action.box.y + dy })
        : clampBox({
            ...action.box,
            width: action.box.width + dx,
            height: action.box.height + dy,
          }));
    }
    function endPointer() {
      pointerAction.current = null;
    }
    window.addEventListener("pointermove", movePointer);
    window.addEventListener("pointerup", endPointer);
    window.addEventListener("pointercancel", endPointer);
    return () => {
      window.removeEventListener("pointermove", movePointer);
      window.removeEventListener("pointerup", endPointer);
      window.removeEventListener("pointercancel", endPointer);
    };
  }, []);

  function startMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (mode !== "floating" || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    pointerAction.current = {
      kind: "move",
      pointerX: event.clientX,
      pointerY: event.clientY,
      box,
    };
  }

  function startResize(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    pointerAction.current = {
      kind: "resize",
      pointerX: event.clientX,
      pointerY: event.clientY,
      box,
    };
  }

  async function openExternal() {
    setError("");
    try {
      await window.dpay.openWhatsAppExternal();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  if (!visible) {
    return (
      <button
        className="whatsapp-launcher"
        type="button"
        onClick={() => {
          setVisible(true);
          setCollapsed(false);
          setError("");
        }}
        aria-label="Abrir painel do WhatsApp Web"
        title="WhatsApp Web · requer conexão com a internet"
      >
        WhatsApp
      </button>
    );
  }

  const panelStyle = mode === "split"
    ? { right: 0, top: 58, width: 380, height: "calc(100vh - 58px)" }
    : { left: box.x, top: box.y, width: box.width, height: collapsed ? 52 : box.height };

  return (
    <aside
      className={`whatsapp-panel ${mode === "split" ? "split" : "floating"}${collapsed ? " collapsed" : ""}`}
      style={panelStyle}
      aria-label="Painel do WhatsApp Web"
    >
      <div className="whatsapp-panel-header" onPointerDown={startMove}>
        <div className="whatsapp-panel-brand">
          <strong>WhatsApp Web</strong>
          <small>Serviço externo · requer internet</small>
        </div>
        <div className="whatsapp-panel-actions">
          <button type="button" onClick={() => setMode(mode === "floating" ? "split" : "floating")}>
            {mode === "floating" ? "Guia lateral" : "Janela flutuante"}
          </button>
          <button type="button" onClick={() => void openExternal()} aria-label="Abrir no navegador externo">
            Navegador
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((current) => !current)}
            aria-label={collapsed ? "Expandir painel" : "Recolher painel"}
          >
            {collapsed ? "Expandir" : "Recolher"}
          </button>
          <button type="button" onClick={() => setVisible(false)} aria-label="Fechar painel">
            Fechar
          </button>
        </div>
      </div>
      {!collapsed && <div className="whatsapp-web-content" ref={contentRef} />}
      {mode === "floating" && !collapsed && (
        <button
          className="whatsapp-resize-handle"
          type="button"
          onPointerDown={startResize}
          aria-label="Redimensionar painel do WhatsApp"
        />
      )}
      {error && <p className="whatsapp-panel-error" role="alert">{error}</p>}
    </aside>
  );
}

function clampBox(box: PanelBox): PanelBox {
  const width = Math.min(maximumWidth, Math.max(minimumWidth, box.width), window.innerWidth - 12);
  const height = Math.min(maximumHeight, Math.max(minimumHeight, box.height), window.innerHeight - 12);
  return {
    x: Math.max(0, Math.min(box.x, window.innerWidth - width)),
    y: Math.max(0, Math.min(box.y, window.innerHeight - height)),
    width,
    height,
  };
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Não foi possível abrir o WhatsApp Web.";
}
