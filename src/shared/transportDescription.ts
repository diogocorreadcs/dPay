export type TransportArticle = "do" | "da";

export interface TransportDescriptionInput {
  article: TransportArticle;
  studentName: string;
  month: number;
  year: string;
}

export interface TransportDescriptionReference {
  article: TransportArticle;
  studentName: string;
  month: number;
  year: number;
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

export function parseTransportDescription(
  description: string,
): TransportDescriptionReference | null {
  const match = /^Transporte escolar (do|da) (aluno|aluna) (.+), referente ao mês ([^/]+)\/(\d{4})\.$/i
    .exec(description.trim());
  if (!match) return null;

  const article = match[1].toLocaleLowerCase("pt-BR");
  const noun = match[2].toLocaleLowerCase("pt-BR");
  if ((article !== "do" && article !== "da") ||
      (article === "do" && noun !== "aluno") ||
      (article === "da" && noun !== "aluna")) {
    return null;
  }
  const studentName = match[3].trim();
  const normalizedMonth = normalize(match[4]);
  const month = installmentMonths.findIndex((name) => normalize(name) === normalizedMonth) + 1;
  const year = Number(match[5]);
  if (
    !studentName ||
    studentName.length > 200 ||
    month < 1 ||
    year < 1900 ||
    year > 9999
  ) {
    return null;
  }

  return { article, studentName, month, year };
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
}
