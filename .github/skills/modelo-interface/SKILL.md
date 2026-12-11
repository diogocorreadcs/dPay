---
name: modelo-interface
description: Guia de identidade visual do dPay (tons de verde, neutros tintados, tipografia legível) e checklist rigoroso contra AI slop baseado nos princípios do Impeccable.
---

# Modelo de Interface e Direção Visual — dPay

Use esta skill para toda criação ou revisão de telas, componentes, formulários, tabelas e modais do **dPay**. O público principal é o proprietário da empresa usando o app diariamente no Windows: a interface deve transmitir **confiança financeira, clareza imediata e acabamento artesanal**, sem aparência genérica de template gerado por IA.

## Paleta de Cores — Identidade Verde dPay
Use uma paleta orgânica puxada para o **verde esmeralda/floresta**, evitando verdes neon ou fundos branco/preto puros:
- **Fundo Principal (Canvas):** `#F6F9F7` (off-white levemente tintado de verde)
- **Superfícies Elevadas (Painéis / Formulários):** `#FFFFFF` com borda sutil `#DCE5DF`
- **Verde Primário (Ações principais, destaque de marca):** `#156F4B` (hover: `#10573A`)
- **Verde Secundário / Destaque Suave (Badges, seleção ativa):** `#E3F2EB` com texto `#0F4C33`
- **Acento de Confirmação / Pago:** `#1E8E5A`
- **Alerta / Falta Pagar:** `#B45309` em fundo `#FEF3C7`
- **Erro / Exclusão:** `#B91C1C` em fundo `#FEE2E2`
- **Texto Principal:** `#13221B` (verde-carvão profundo, nunca `#000000`)
- **Texto Secundário:** `#4B6156` (nunca cinza neutro puro sobre fundo colorido)

## Regras Anti-AI Slop (Inspirado no Impeccable)
Evite explicitamente os vícios visuais comuns de interfaces geradas por IA:
1. **Sem "Card dentro de Card":** Não envolva tudo em caixas com sombra pesada. Use superfícies planas, bordas finas (`1px solid #DCE5DF`), espaçamento generoso e divisores limpos.
2. **Sem Ícones Decorativos Repetitivos:** Não coloque um quadrado arredondado colorido com ícone acima de cada título ou item de lista. Use ícones apenas onde aceleram a ação (ex.: botão `Criar recibo`, `Editar`, `Excluir`, `Baixar PDF`).
3. **Sem Tipografia Genérica:** Evite usar `Inter`, `Roboto` ou `Arial` como padrão sem personalidade. Prefira combinações limpas e legíveis no Windows como **`Plus Jakarta Sans`** ou **`DM Sans`** para títulos/UI e **`JetBrains Mono`** ou números tabulares (`font-variant-numeric: tabular-nums`) para CNPJ, datas e valores em `R$`.
4. **Sem Gradientes Roxo/Azul ou Neon:** Mantenha a sobriedade financeira da identidade verde do dPay; use gradientes apenas de forma quase imperceptível se necessário.
5. **Alinhamento Intencional:** Alinhe textos, tabelas e formulários à esquerda para leitura rápida; não centralize blocos inteiros de texto ou formulários.
6. **Microinterações Sobrias:** Use transições rápidas (`150ms–200ms ease-out`) apenas em `opacity`, `background-color` ou `transform` leve; nunca use animações elásticas (*bounce*).

## Ergonomia para o Uso Diário no Windows
- **Ação Principal Imediata:** Na lista de clientes, o botão **`Criar recibo`** deve ficar visível ao lado de cada cliente em destaque verde (`#156F4B`), enquanto `Editar` e `Excluir` ficam secundários e claros.
- **Alvos de Clique Confortáveis:** Botões e campos de formulário com altura mínima de `40px` a `44px`, rótulos (`<label>`) sempre visíveis acima dos inputs (nunca depender apenas de `placeholder`) e foco visível para navegação por teclado (`Tab` / `Enter`).
- **Hierarquia Clara:** Mostre os indicadores essenciais no topo (ex.: clientes cadastrados, recibos emitidos, pendentes de assinatura) sem poluir a tela com gráficos desnecessários.