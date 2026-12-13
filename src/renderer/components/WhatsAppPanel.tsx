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
const headerHeight = 58;
const resizeDirections: ResizeDirection[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

export default function WhatsAppPanel({
  chatRequest,
}: {
  chatRequest: { phone: string; sequence: number } | null;
}) {
  const [visible, setVisible] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mode, setMode] = useState<PanelMode>("floating");
  const [box, setBox] = useState<PanelBox>(() => ({
    x: Math.max(12, window.innerWidth - 452),
    y: Math.max(12, window.innerHeight - 592),
    width: 428,
    height: 560,
  }));
  const [floatingBox, setFloatingBox] = useState(box);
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
  }, [visible, collapsed, mode, box, floatingBox]);

  useEffect(() => {
    const unsubscribe = window.dpay.onWhatsAppError(setError);
    function resizePanel() {
      setFloatingBox((current) => clampBox(current));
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
      const nextBox = action.kind === "move"
        ? clampBox({ ...action.box, x: action.box.x + dx, y: action.box.y + dy })
        : resizePanelBox(action.box, action.direction, dx, dy, action.split);
      setBox(nextBox);
      if (action.kind === "move" || !action.split) setFloatingBox(nextBox);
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
      box: mode === "split" ? box : floatingBox,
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

  function toggleMode() {
    if (mode === "floating") {
      const savedFloatingBox = clampBox(floatingBox);
      setFloatingBox(savedFloatingBox);
      setBox(clampBox({
        ...savedFloatingBox,
        x: window.innerWidth - savedFloatingBox.width,
        y: headerHeight,
        height: Math.max(minimumHeight, window.innerHeight - headerHeight),
      }));
      setMode("split");
    } else {
      const restoredBox = clampBox(floatingBox);
      setFloatingBox(restoredBox);
      setBox(restoredBox);
      setCollapsed(false);
      setMode("floating");
    }
  }

  const displayedBox = mode === "split" ? box : floatingBox;
  const panelStyle = mode === "split"
    ? { right: 0, top: displayedBox.y, width: displayedBox.width, height: collapsed ? 88 : displayedBox.height }
    : { left: displayedBox.x, top: displayedBox.y, width: displayedBox.width, height: collapsed ? 52 : displayedBox.height };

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
          <button type="button" onClick={() => setVisible(false)} aria-label="Fechar painel">
            Fechar
          </button>
        </div>
      </div>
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
      {error && <p className="whatsapp-panel-error" role="alert">{error}</p>}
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
  return clampBox({ x, y, width, height });
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Não foi possível abrir o WhatsApp Web.";
}
