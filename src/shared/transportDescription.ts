export type TransportArticle = "do" | "da";

export interface TransportDescriptionInput {
  article: TransportArticle;
  studentName: string;
  month: number;
  year: string;
}

export const installmentMonths = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
] as const;

export function createTransportDescription(input: TransportDescriptionInput): string {
  const studentName = input.studentName.trim();
  const numericYear = Number(input.year);
  if (
    (input.article !== "do" && input.article !== "da") ||
    !studentName ||
    !Number.isInteger(input.month) ||
    input.month < 1 ||
    input.month > installmentMonths.length ||
    !/^\d{4}$/.test(input.year) ||
    numericYear < 1900 ||
    numericYear > 9999
  ) {
    return "";
  }

  const noun = input.article === "do" ? "aluno" : "aluna";
  const month = installmentMonths[input.month - 1];
  return `Transporte escolar ${input.article} ${noun} ${studentName}, referente ao mês ${month}/${input.year}.`;
}
