---
name: sqlite-backup
description: Padroniza o banco de dados local SQLite no Windows, operações CRUD de empresa/clientes/recibos e rotinas de backup e restauração do dPay.
---

# Banco de Dados Local (SQLite) e Backup — dPay (Windows)

Use esta skill sempre que criar ou alterar tabelas, consultas, repositórios de dados, exportação de backup ou persistência local no Windows.

## Regras de Arquitetura e Dados
- Armazene o banco SQLite e os arquivos locais (logo da empresa, assinatura da empresa e PDFs gerados) no diretório padrão de dados do usuário no Windows (`%APPDATA%/dPay` ou pasta configurada pelo usuário), nunca dentro da pasta de instalação do executável.
- Use sempre **queries parametrizadas** (prepared statements) para evitar SQL injection e erros de escape.
- Habilite `PRAGMA foreign_keys = ON;` e `PRAGMA journal_mode = WAL;` na inicialização do banco.
- O aplicativo funciona **100% offline/local** no Windows, sem depender de servidores externos ou assinatura via QR Code.

## Modelagem Mínima Obrigatória
1. **`empresa`**: `id`, `nome_fantasia`, `razao_social`, `cnpj`, `telefone`, `logo_path`, `assinatura_empresa_path`, `updated_at`.
2. **`clientes`**: `id`, `nome` (obrigatório), `telefone` (opcional), `endereco` (opcional), `created_at`, `updated_at`.
3. **`recibos`**: `id`, `cliente_id`, `descricao`, `valor_total` (em centavos, INTEGER), `valor_pago` (em centavos, INTEGER), `pdf_path`, `criado_em`.
4. **`recibo_pagamentos`**: `id`, `recibo_id`, `data_pagamento`, `valor` (em centavos, INTEGER), `forma_pagamento` (`Pix` | `Dinheiro` | `Cheque` | `Cartão de Débito` | `Cartão de Crédito`).

## Precisão Financeira
- Armazene todos os valores monetários como **números inteiros em centavos** (`INTEGER`) no SQLite para evitar erros de ponto flutuante (ex.: `R$ 330,00` = `33000`).
- Calcule `valor_falta = Math.max(0, valor_total - valor_pago)` de forma determinística.

## Backup e Restauração no Windows
- Implemente uma função de **Exportar Backup** que gere um arquivo `.zip` contendo o arquivo `.db` (usando backup seguro do SQLite) e a pasta de imagens/assinaturas/PDFs, permitindo escolher o destino pelo seletor nativo do Windows.
- Implemente **Restaurar Backup** com validação de integridade antes de substituir o banco atual e criação automática de um ponto de restauração de segurança antes da sobrescrita.