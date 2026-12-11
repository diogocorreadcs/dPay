import type Database from "better-sqlite3";
import type { CompanyInput, CompanyProfile } from "../../shared/types";
import { validateCompanyCnpj } from "../../shared/validation";

export class CompanyRepository {
  constructor(private readonly getDb: () => Database.Database) {}

  get(): CompanyProfile {
    const row = this.getDb()
      .prepare("SELECT * FROM empresa WHERE id = 1")
      .get() as CompanyProfile | undefined;
    if (!row) throw new Error("O perfil da empresa não foi inicializado.");
    return row;
  }

  save(input: CompanyInput): CompanyProfile {
    const name = input.nome_fantasia.trim();
    if (!name) throw new Error("Informe o nome da empresa.");
    validateCompanyCnpj(input.cnpj);

    this.getDb()
      .prepare(
        `UPDATE empresa SET
          nome_fantasia = @nome_fantasia,
          razao_social = @razao_social,
          cnpj = @cnpj,
          telefone = @telefone,
          logo_path = @logo_path,
          assinatura_empresa_path = @assinatura_empresa_path,
          updated_at = datetime('now')
        WHERE id = 1`,
      )
      .run({
        ...input,
        nome_fantasia: name,
        razao_social: input.razao_social.trim(),
        cnpj: input.cnpj.trim(),
        telefone: input.telefone.trim(),
      });

    return this.get();
  }
}
