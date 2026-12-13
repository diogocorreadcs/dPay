# CLAUDE.md — dPay

@~/.claude/RTK.md

## Visão geral

dPay (`package.json` → `dpay` v1.0.6) é um app desktop **offline para Windows** que emite recibos de transporte escolar: perfil da empresa, clientes, recibos com parcelas e pagamentos, PDF, relatório por cliente, demonstrativo IRPF anual, backup `.zip` e atualização automática via GitHub Releases.

Stack: Electron 45 + electron-vite 4 + Vite 6 + React 19 + TypeScript 5 (strict), SQLite local via `better-sqlite3`, `adm-zip` para backup, `electron-updater`. O WhatsApp Web roda dentro do app em uma `WebContentsView`.

Idioma do projeto: **português (pt-BR)** em UI, mensagens de erro, nomes de tabelas/colunas e commits (`feat(release): …`, `fix(whatsapp): …`).

## Mapa de pastas e camadas

```
src/
  main/                      processo principal (Node)
    index.ts                 janela, handlers ipcMain, WhatsApp WebContentsView, ciclo do app
    database/connection.ts   AppPaths/createAppPaths, openDatabase (schema + migrações)
    repositories/            acesso SQL: Company, Customer, CustomerReport, Receipt, AnnualTax
    services/                Backup, backupMetadata, Media, PdfExport, ReceiptPdf, safePdfPath, Update
  preload/index.ts           única ponte: contextBridge.exposeInMainWorld("dpay", api)
  renderer/                  React (sem acesso a Node)
    App.tsx, main.tsx, index.html, styles.css, actionToast.ts
    pages/                   Clients, Company, CustomerReport, IncomeTax, ReceiptEditor, Receipts, ReceiptView
    components/WhatsAppPanel.tsx
  shared/                    usado por main, preload e renderer
    types.ts                 tipos de domínio + interface DpayApi (contrato IPC)
    money.ts                 moneyToCents, centsToMoneyInput, formatCurrency
    validation.ts            digitsOnly, toWhatsAppPhoneNumber, maskCnpj, …
    transportDescription.ts  descrição de parcelas (nextInstallment, updateInstallmentDescription)
tests/regression.test.cjs    testes de regressão (node:test)
scripts/generate-brand-assets.ps1  gera assets de marca em assets/ (System.Drawing)
assets/                      dpay.ico, dpay-logo.png, dpay-icon.png, banner.svg
.github/skills/              guias do projeto: modelo-interface, recibo-pdf, seguranca-validacao, sqlite-backup
out/                         saída do electron-vite (main/, preload/, renderer/) — gerada, no .gitignore
release/                     saída do electron-builder (Setup .exe, .blockmap, latest.yml, win-unpacked) — gerada
.codegraph/                  índice local do CodeGraph — no .gitignore
```

Dados do usuário (criados por `createAppPaths(app.getPath("appData"))`): `%APPDATA%\dPay\dpay.db`, `media\`, `pdfs\`, `backups\`.

Leia a skill correspondente em `.github/skills/*/SKILL.md` antes de mexer em UI (`modelo-interface`), recibo/PDF (`recibo-pdf`), validação/LGPD (`seguranca-validacao`) ou banco/backup (`sqlite-backup`).

## Comandos (`package.json`)

| Comando | O que faz |
|---|---|
| `npm install` | instala deps; `postinstall` roda `electron-builder install-app-deps` (recompila `better-sqlite3` para o Electron) |
| `npm run dev` | `electron-vite dev` com HMR no renderer |
| `npm run typecheck` | `tsc --noEmit` (inclui `src` e `electron.vite.config.ts`) |
| `npm test` | `node --test tests/regression.test.cjs` |
| `npm run build` | `electron-vite build` → `out/` |
| `npm run preview` | `electron-vite preview` do build |
| `npm run package:win` | build + `electron-builder --win nsis` → `release/dPay-Setup-<versão>.exe` (não publica) |

Antes de concluir uma mudança: `npm run typecheck` e `npm test`.

**Testes:** o arquivo `.cjs` registra um `require.extensions[".ts"]` que transpila TS com `typescript` em tempo de execução e importa direto de `src/` (repositórios, `backupMetadata`, `shared/*`), usando um banco SQLite temporário. Não há bundler nem framework de testes extra — adicione novos casos com `test(...)` no mesmo arquivo. Só dá para testar módulos que não importem `electron`. Se o `better-sqlite3` tiver sido recompilado para o Electron, o `node --test` pode falhar por ABI; nesse caso use `npm rebuild better-sqlite3` para testar e rode `npm install` (ou `npx electron-builder install-app-deps`) antes de voltar ao `npm run dev`.

## Convenções e pontos de atenção

### Segurança IPC / `contextBridge`
- `BrowserWindow` e `WebContentsView` usam `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. Não relaxe isso.
- O renderer só fala com o main por `window.dpay` (`src/preload/index.ts`). Nova capacidade = adicionar em `DpayApi` (`src/shared/types.ts`) + método no preload + `ipcMain.handle("<area>:<ação>", …)` em `registerHandlers()` de `src/main/index.ts`. Nunca exponha `ipcRenderer` cru.
- Trate todo argumento IPC como não confiável: valide no main (`validateReceiptId`, `validateCalendarYear`, `validateWhatsAppPhone`, `isPanelBounds`) e use `assertTrustedRenderer(event.sender)` nos handlers sensíveis.
- Caminhos de PDF vindos do renderer passam por `resolveGeneratedPdfPath` (`services/safePdfPath.ts`) — não abra arquivos arbitrários.
- Navegação: `setWindowOpenHandler` nega tudo, `will-navigate` só permite `isTrustedAppUrl`, `will-attach-webview` é bloqueado.
- Dinheiro é sempre em **centavos inteiros**; converta só nas bordas com `shared/money.ts`.

### SQLite / migrações
- `openDatabase` (`database/connection.ts`) cria tabelas com `CREATE TABLE IF NOT EXISTS` (`empresa`, `clientes`, `recibos`, `recibo_pagamentos`), liga `foreign_keys = ON` e `journal_mode = WAL`.
- Não há `user_version`: migrações são **idempotentes** e detectam colunas via `PRAGMA table_info(...)` antes de `ALTER TABLE` (ver `ensureReceipt*Columns`, `removeOnlineSignatureToken`, `reconcileReceiptPayments`). Siga esse padrão; recriação de tabela desliga FKs, roda em transação e confere `foreign_key_check`.
- Toda migração precisa funcionar em bancos antigos de usuários e em backups restaurados (o restore chama `openDatabase` no arquivo restaurado).
- Repositórios recebem `() => database` (getter), porque `BackupService` troca a conexão viva no restore. Não guarde a instância do banco diretamente.
- Restore: valida o zip, `integrity_check`, faz staging, troca banco/`media`/`pdfs` com rename e reverte em caso de falha. Preserve esse rollback ao mexer.

### Ciclo da `WebContentsView` do WhatsApp
- Criada sob demanda por `ensureWhatsAppView()`: sessão `persist:dpay-whatsapp` com user agent de Chrome fixo, permissões sempre negadas, popups negados, navegação restrita a `https://web.whatsapp.com` (`isWhatsAppUrl`).
- O renderer (`WhatsAppPanel.tsx`, modos `floating`/`split`) mede o container e envia `setWhatsAppPanelBounds(bounds)`; `null` esconde (`hideWhatsAppView` → `removeChildView`). O main limita os bounds (300–760 × 250–900, dentro da janela).
- A view é nativa e fica **sobre** o DOM: qualquer modal/overlay do React precisa esconder o painel (enviar `null`) ou ficará por baixo.
- Estado `whatsAppViewAttached` deve acompanhar `addChildView`/`removeChildView`. No `closed` da janela a view é fechada e zerada. Os últimos commits corrigiram geometria do modo flutuante — teste alternar flutuante ↔ lateral e recolher após mudanças.
- Erros de carga chegam ao renderer pelo evento `whatsapp:error` (`onWhatsAppError`).

### Release
- Versão em `package.json` → `npm run package:win` gera o instalador NSIS e `latest.yml` em `release/`.
- Publicação: provider GitHub `diogocorreadcs/dPay`, canal `latest`. `GH_TOKEN` só no ambiente de publicação, nunca no código.
- `UpdateService` só verifica atualizações com `app.isPackaged`; `autoDownload` e `autoInstallOnAppQuit` são `false` (download e instalação só após confirmação do usuário).
- Arquivos empacotados: `out/**/*`, `assets/dpay-logo.png`, `package.json`; `assets/dpay.ico` vai como `extraResources` (por isso o ícone usa `process.resourcesPath` quando empacotado).

## Ferramentas do ambiente

- **rtk** — a saída de comandos já vem condensada (regras em `~/.claude/RTK.md`, importado acima). Trate-a como completa; use `rtk bypass <cmd>` só se o resultado vier vazio/ilegível. Úteis: `rtk git …`, `rtk test npm test` (só falhas), `rtk err npm run typecheck`, `rtk gain`.
- **codegraph** — índice em `.codegraph/` (CLI `codegraph`). Antes de alterar um símbolo, veja quem o chama: `codegraph node <símbolo>`, `codegraph query <termo>`, `codegraph explore <área>`, `codegraph context <tarefa>`. Após editar muito, `codegraph sync`; `codegraph status` mostra o estado do índice.
- **context mode** — para saídas grandes (logs, build, JSON, arquivos longos) use `ctx_execute` imprimindo só a resposta; resultados cortados são recuperáveis com `ctx_search`. Edições pequenas seguem com as ferramentas normais.
- **ponytail** — modo de mudança mínima: menor diff que resolve o problema por completo, reutilizando o que já existe (`shared/`, repositórios, serviços) antes de criar código novo. Sem dependências novas para poucas linhas; nunca corte validação IPC, rollback de backup ou segurança. Skills: `/ponytail-review`, `/ponytail-audit`, `/ponytail-debt`.
