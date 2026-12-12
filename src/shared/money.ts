export function moneyToCents(value: string): number {
  const normalized = value.trim().replace(/[^\d,.]/g, "");
  if (!/\d/.test(normalized)) return 0;
  if (value.includes("-")) return 0;

  const comma = normalized.lastIndexOf(",");
  const dot = normalized.lastIndexOf(".");
  const separator = Math.max(comma, dot);
  let wholeDigits: string;
  let fractionDigits = "";

  if (comma >= 0 && dot >= 0) {
    const fraction = normalized.slice(separator + 1);
    const whole = normalized.slice(0, separator);
    if (fraction.length < 1 || fraction.length > 2 || !validGroupedInteger(whole)) return 0;
    wholeDigits = whole.replace(/\D/g, "");
    fractionDigits = fraction.padEnd(2, "0");
  } else if (separator >= 0) {
    const whole = normalized.slice(0, separator);
    const fraction = normalized.slice(separator + 1);
    const separatorCount = [...normalized].filter((character) => character === normalized[separator]).length;
    if (separatorCount > 1) {
      if (!validGroupedInteger(normalized)) return 0;
      wholeDigits = normalized.replace(/\D/g, "");
    } else if (fraction.length === 0) {
      wholeDigits = whole.replace(/\D/g, "");
    } else if (fraction.length <= 2) {
      wholeDigits = whole.replace(/\D/g, "");
      fractionDigits = fraction.padEnd(2, "0");
    } else if (fraction.length === 3 && /^\d{1,3}$/.test(whole)) {
      wholeDigits = normalized.replace(/\D/g, "");
    } else {
      return 0;
    }
  } else {
    wholeDigits = normalized.replace(/\D/g, "");
  }

  const cents = Number(wholeDigits || "0") * 100 + Number(fractionDigits || "0");
  return Number.isSafeInteger(cents) ? cents : 0;
}

function validGroupedInteger(value: string): boolean {
  const groups = value.split(/[,.]/);
  return /^\d{1,3}$/.test(groups[0]) && groups.slice(1).every((group) => /^\d{3}$/.test(group));
}

export function centsToMoneyInput(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatCurrency(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

export function getMissingCents(totalCents: number, paidCents: number): number {
  return Math.max(0, totalCents - paidCents);
}

export function getReceiptPaymentStatus(
  totalCents: number,
  paidCents: number,
): "QUITADO" | "PENDENTE" {
  return getMissingCents(totalCents, paidCents) === 0 ? "QUITADO" : "PENDENTE";
}
