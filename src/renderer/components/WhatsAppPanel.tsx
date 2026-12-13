import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

type PanelMode = "floating" | "split";
type PanelBox = { x: number; y: number; width: number; height: number };
type ResizeDirection = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
type PointerAction =
  | { kind: "move"; pointerX: number; pointerY: number; box: PanelBox }
  | {
      kind: "resize";
      direction: ResizeDirection;
      split: boolean;
      pointerX: number;
      pointerY: number;
      box: PanelBox;
    };

const minimumWidth = 300;
const minimumHeight = 250;
const maximumWidth = 760;
const maximumHeight = 900;
const defaultFloatingWidth = 428;
const defaultFloatingHeight = 560;
const maxFloatingHeight = 680;
const headerHeight = 58;
const resizeDirections: ResizeDirection[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

function createDefaultFloatingBox(): PanelBox {
  const width = Math.min(maximumWidth, Math.max(minimumWidth, defaultFloatingWidth));
  const height = Math.min(maximumHeight, Math.max(minimumHeight, defaultFloatingHeight));
  return clampBox({
    x: Math.max(12, window.innerWidth - width - 24),
    y: Math.max(headerHeight + 8, window.innerHeight - height - 24),
    width,
    height,
  });
}

export default function WhatsAppPanel({
  chatRequest,
}: {
  chatRequest: { phone: string; sequence: number } | null;
}) {
  const [visible, setVisible] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mode, setMode] = useState<PanelMode>("floating");
  const [floatingBox, setFloatingBox] = useState<PanelBox>(() => createDefaultFloatingBox());
  const [splitBox, setSplitBox] = useState<PanelBox>(() => ({
    x: Math.max(0, window.innerWidth - defaultFloatingWidth),
    y: headerHeight,
    width: defaultFloatingWidth,
    height: Math.max(minimumHeight, window.innerHeight - headerHeight),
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
        x: Math.round(bounds.x),
        y: Math.round(bounds.y),
        width: Math.max(0, Math.round(bounds.width)),
        height: Math.max(0, Math.round(bounds.height)),
      }).catch((cause: unknown) => setError(errorMessage(cause)));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [visible, collapsed, mode, floatingBox, splitBox, error]);

  useEffect(() => {
    // A view nativa cobre o DOM: toasts do canto direito são deslocados para fora do painel lateral.
    const splitOpen = visible && mode === "split";
    document.body.classList.toggle("whatsapp-split-open", splitOpen);
    document.body.style.setProperty("--whatsapp-split-width", `${splitBox.width}px`);
    return () => document.body.classList.remove("whatsapp-split-open");
  }, [visible, mode, splitBox.width]);

  useEffect(() => {
    const unsubscribe = window.dpay.onWhatsAppError(setError);
    function resizeWindow() {
      setFloatingBox((current) => clampFloatingBox(current));
      setSplitBox((current) => ({
        ...clampBox(current),
        y: headerHeight,
        height: Math.max(minimumHeight, window.innerHeight - headerHeight),
      }));
    }
    window.addEventListener("resize", resizeWindow);
    return () => {
      window.removeEventListener("resize", resizeWindow);
      void window.dpay.setWhatsAppPanelBounds(null).catch(() => undefined);
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    function movePointer(event: PointerEvent) {
      const action = pointerAction.current;
      if (!action) return;
      const dx = event.clientX - action.pointerX;
      const dy = event.clientY - action.pointerY;

      if (action.kind === "move") {
        const nextFloating = clampFloatingBox({
          ...action.box,
          x: action.box.x + dx,
          y: action.box.y + dy,
        });
        setFloatingBox(nextFloating);
        return;
      }

      const nextBox = resizePanelBox(action.box, action.direction, dx, dy, action.split);
      if (action.split) {
        setSplitBox({
          ...nextBox,
          y: headerHeight,
          height: Math.max(minimumHeight, window.innerHeight - headerHeight),
        });
      } else {
        setFloatingBox(nextBox);
      }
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

  useEffect(() => {
    if (!chatRequest) return;
    setVisible(true);
    setCollapsed(false);
    setError("");
    void window.dpay.openWhatsAppChat(chatRequest.phone)
      .catch((cause: unknown) => setError(errorMessage(cause)));
  }, [chatRequest]);

  function startMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (mode !== "floating" || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    pointerAction.current = {
      kind: "move",
      pointerX: event.clientX,
      pointerY: event.clientY,
      box: floatingBox,
    };
  }

  function startResize(
    event: ReactPointerEvent<HTMLButtonElement>,
    direction: ResizeDirection,
  ) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    pointerAction.current = {
      kind: "resize",
      direction,
      split: mode === "split",
      pointerX: event.clientX,
      pointerY: event.clientY,
      box: mode === "split" ? splitBox : floatingBox,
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

  async function retry() {
    setError("");
    try {
      await window.dpay.reloadWhatsApp();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  function toggleMode() {
    if (mode === "floating") {
      const savedFloatingBox = clampFloatingBox(floatingBox);
      setFloatingBox(savedFloatingBox);
      setSplitBox({
        ...savedFloatingBox,
        x: Math.max(0, window.innerWidth - savedFloatingBox.width),
        y: headerHeight,
        height: Math.max(minimumHeight, window.innerHeight - headerHeight),
      });
      setMode("split");
    } else {
      const restoredBox = clampFloatingBox({
        ...floatingBox,
        width: floatingBox.width || defaultFloatingWidth,
        height: floatingBox.height || defaultFloatingHeight,
      });
      setFloatingBox(restoredBox);
      setCollapsed(false);
      setMode("floating");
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

  const activeBox = mode === "split" ? splitBox : floatingBox;
  const panelStyle = mode === "split"
    ? {
        left: "auto",
        right: 0,
        top: headerHeight,
        width: activeBox.width,
        height: collapsed ? 88 : Math.max(minimumHeight, window.innerHeight - headerHeight),
      }
    : {
        left: activeBox.x,
        right: "auto",
        top: activeBox.y,
        width: activeBox.width,
        height: collapsed ? 52 : activeBox.height,
      };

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
          <button type="button" onClick={toggleMode}>
            {mode === "floating" ? "Lateral" : "Flutuar"}
          </button>
          <button type="button" onClick={() => void openExternal()} aria-label="Abrir no navegador externo">
            Abrir
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((current) => !current)}
            aria-label={collapsed ? "Expandir painel" : "Recolher painel"}
          >
            {collapsed ? "Expandir" : "Recolher"}
          </button>
          <button
            className="whatsapp-panel-close"
            type="button"
            onClick={() => setVisible(false)}
            aria-label="Fechar painel"
          >
            Fechar
          </button>
        </div>
      </div>
      {error && (
        <div className="whatsapp-panel-error" role="alert">
          <p>{error}</p>
          <div className="whatsapp-panel-error-actions">
            <button type="button" onClick={() => void retry()}>Tentar novamente</button>
            <button type="button" onClick={() => void openExternal()}>Abrir no navegador</button>
          </div>
        </div>
      )}
      {!collapsed && <div className="whatsapp-web-content" ref={contentRef} />}
      {!collapsed && resizeDirections.map((direction) => (
        <button
          key={direction}
          className={`whatsapp-resize-handle ${direction}`}
          type="button"
          onPointerDown={(event) => startResize(event, direction)}
          aria-label={`Redimensionar painel do WhatsApp pela borda ${direction}`}
        />
      ))}
    </aside>
  );
}

function clampBox(box: PanelBox): PanelBox {
  const y = Math.max(0, Math.min(box.y, window.innerHeight - minimumHeight));
  const height = Math.min(
    maximumHeight,
    Math.max(minimumHeight, box.height),
    window.innerHeight - y,
  );
  const width = Math.min(maximumWidth, Math.max(minimumWidth, box.width), window.innerWidth);
  return {
    x: Math.max(0, Math.min(box.x, window.innerWidth - width)),
    y,
    width,
    height,
  };
}

function clampFloatingBox(box: PanelBox): PanelBox {
  const width = Math.min(maximumWidth, Math.max(minimumWidth, box.width), window.innerWidth);
  const height = Math.min(
    maxFloatingHeight,
    Math.max(minimumHeight, box.height),
    Math.max(minimumHeight, window.innerHeight - headerHeight - 12),
  );
  const y = Math.max(headerHeight, Math.min(box.y, window.innerHeight - height - 8));
  return {
    x: Math.max(0, Math.min(box.x, window.innerWidth - width)),
    y,
    width,
    height,
  };
}

function resizePanelBox(
  origin: PanelBox,
  direction: ResizeDirection,
  dx: number,
  dy: number,
  split: boolean,
): PanelBox {
  let { x, y, width, height } = origin;
  const right = split ? window.innerWidth : x + width;
  const bottom = y + height;

  if (direction.includes("w")) {
    if (split) width = right - (x + dx);
    else {
      x += dx;
      width -= dx;
    }
  }
  if (direction.includes("e")) width += dx;
  if (direction.includes("n")) {
    y += dy;
    height -= dy;
  }
  if (direction.includes("s")) height += dy;

  width = Math.min(maximumWidth, Math.max(minimumWidth, width));
  height = Math.min(maximumHeight, Math.max(minimumHeight, height));

  if (direction.includes("w") && !split) x = origin.x + origin.width - width;
  if (direction.includes("n")) y = bottom - height;
  if (split) x = window.innerWidth - width;
  if (split) return clampBox({ x, y, width, height });

  const clamped = clampFloatingBox({ x, y, width, height });
  if (!direction.includes("n")) return clamped;
  // Pela borda superior, a borda de baixo fica fixa: o limite (680px ou cabeçalho do app) só segura o topo.
  const anchoredHeight = Math.min(clamped.height, bottom - headerHeight);
  return { ...clamped, y: bottom - anchoredHeight, height: anchoredHeight };
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Não foi possível abrir o WhatsApp Web.";
}