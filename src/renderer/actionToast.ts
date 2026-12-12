export interface ActionToastDetail {
  message: string;
  tone?: "success" | "error";
  pdfPath?: string;
}

const actionToastEvent = "dpay:action-toast";

export function showActionToast(message: string, pdfPath?: string): void {
  const detail: ActionToastDetail = {
    message,
    tone: "success",
    ...(pdfPath ? { pdfPath } : {}),
  };
  window.dispatchEvent(new CustomEvent<ActionToastDetail>(actionToastEvent, { detail }));
}

export function subscribeToActionToasts(
  listener: (detail: ActionToastDetail) => void,
): () => void {
  const handler = (event: Event) => {
    if (!(event instanceof CustomEvent)) return;
    const detail: unknown = event.detail;
    if (!isActionToastDetail(detail)) return;
    listener(detail);
  };
  window.addEventListener(actionToastEvent, handler);
  return () => window.removeEventListener(actionToastEvent, handler);
}

function isActionToastDetail(value: unknown): value is ActionToastDetail {
  if (!value || typeof value !== "object") return false;
  const detail = value as Record<string, unknown>;
  return (
    typeof detail.message === "string" &&
    (detail.tone === undefined || detail.tone === "success" || detail.tone === "error") &&
    (detail.pdfPath === undefined || typeof detail.pdfPath === "string")
  );
}
