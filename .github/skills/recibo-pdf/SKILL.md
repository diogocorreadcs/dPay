---
name: recibo-pdf
description: Define o layout, geração, visualização, assistente de descrição de transporte escolar e exportação em PDF dos recibos do dPay no Windows.
---

# Geração de Recibos e Exportação PDF — dPay

Use esta skill sempre que criar, editar ou renderizar a visualização de recibo ou gerar o arquivo PDF final.

## Assistente de Descrição (Transporte Escolar)
- Na tela de criação/edição de recibo, disponibilize um preenchimento rápido para parcelas de transporte escolar:
  - Seletor entre **`do`** e **`da`** (ex.: `do` para aluno / `da` para aluna).
  - Campo editável para o **nome do(a) aluno(a)**.
  - Seletor do **mês da parcela** (`Janeiro` a `Dezembro`) e **ano** preenchido automaticamente com o ano atual do sistema Windows (permitindo edição manual se necessário).
- Monte a frase automaticamente no campo de descrição seguindo o padrão:
  - `Transporte escolar do aluno [Nome], referente ao mês [Mês]/[Ano].` (quando selecionado `do`)
  - `Transporte escolar da aluna [Nome], referente ao mês [Mês]/[Ano].` (quando selecionado `da`)
- Mantenha o campo de texto da descrição editável para eventuais ajustes livres antes de salvar.

## Estrutura Visual Obrigatória do Recibo
O layout deve ser limpo, bem alinhado para impressão A4/meia-página, **sem QR Code e sem bloco de assinatura online**, contendo estas seções:
1. **Cabeçalho da Empresa (Superior Direito / Topo):**
   - Logo da empresa (se cadastrada).
   - Nome fantasia / Razão social, CNPJ formatado (`00.000.000/0000-00`) e telefone.
2. **Identificação do Cliente (Superior Esquerdo / Destaque):**
   - Nome completo do cliente.
   - Telefone (se cadastrado) e endereço (se cadastrado).
3. **Resumo Financeiro:**
   - **Total** (ex.: `R$ 330,00`)
   - **Pago** (ex.: `R$ 330,00`)
   - **Falta** (ex.: `R$ 0,00`)
   - Data de emissão por extenso (ex.: `Criado em 06 de Dezembro de 2026`).
4. **Extrato de Pagamentos:**
   - Lista numerada com data do pagamento, valor e forma de pagamento (`Pix`, `Dinheiro`, `Cheque`, `Cartão de Débito` ou `Cartão de Crédito`).
5. **Descrição do Serviço:**
   - Título `Descrição` seguido do texto detalhado do serviço prestado.
6. **Bloco de Assinaturas:**
   - Linha/campo com imagem da assinatura da empresa (se cadastrada) e nome da empresa abaixo.
   - Linha/campo para assinatura física/manual do cliente e nome do cliente abaixo.

## Regras de Implementação
- Formate todos os valores em Real brasileiro (`pt-BR`, `BRL`).
- Ao gerar o PDF, salve com nome padronizado (ex.: `recibo_<cliente>_<YYYYMMDDHHmmss>.pdf`) em `%APPDATA%\dPay\pdfs` e ofereça botões diretos para **Abrir PDF** e **Abrir pasta no Explorer** no Windows.