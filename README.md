<p align="center">
  <img src="assets/banner.svg" alt="dPay Banner" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/diogocorreadcs/dPay"><img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub" /></a>
  <img src="https://img.shields.io/badge/Electron-181717?style=for-the-badge&logo=electron&logoColor=white" alt="Electron" />
  <img src="https://img.shields.io/badge/React-181717?style=for-the-badge&logo=react&logoColor=white" alt="React" />
  <img src="https://img.shields.io/badge/TypeScript-181717?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/SQLite-181717?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/Windows-181717?style=for-the-badge&logo=windows&logoColor=white" alt="Windows" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-181717?style=for-the-badge&logo=opensourceinitiative&logoColor=white" alt="License MIT" /></a>
</p>

---

### Sobre o Projeto

O **dPay** é um aplicativo desktop offline para Windows, desenvolvido com Electron, React, TypeScript e SQLite. Ele ajuda pequenos operadores de transporte escolar a organizar os dados da empresa e dos clientes, acompanhar pagamentos e emitir recibos em PDF, mantendo os dados no próprio computador.

---

### Funcionalidades

- Operação financeira e armazenamento **100% local e offline**; conexão com a internet só é necessária para buscar atualizações.
- Perfil da empresa com logo e assinatura, além de cadastro e edição de clientes com CPF opcional.
- Emissão e edição de recibos com extrato de pagamentos e exportação para PDF.
- Marcação da nota fiscal no recibo, com exibição na lista, visualização e PDF.
- Assistente para descrição de parcelas de transporte escolar por aluno, mês e ano, com texto editável.
- Relatórios por cliente com filtros por período, forma de pagamento e situação; impressão ou salvamento em PDF.
- Demonstrativo IRPF anual separando contratado, recebido e saldo por recibos com e sem nota fiscal; referência da parcela, emissão e pagamentos considerados nos anos disponíveis e agrupamentos.
- Exportação e restauração de backup `.zip`, incluindo banco de dados, mídia e PDFs.
- Atualizações automáticas por GitHub Releases, com aviso no aplicativo e instalação após confirmação.

---

### Instalação e Execução

#### 1. Clonar o Repositório

```powershell
git clone https://github.com/diogocorreadcs/dPay.git
cd dPay
```

#### 2. Instalar as Dependências

```powershell
npm install
```

#### 3. Iniciar em Modo de Desenvolvimento

```powershell
npm run dev
```

Para validar os tipos TypeScript:

```powershell
npm run typecheck
```

#### 4. Gerar Build e Instalador Windows

```powershell
npm run package:win
```

O instalador NSIS será gerado em `release/`.

---

### Estrutura e Armazenamento Local

| Caminho / Diretório | Descrição |
| --- | --- |
| `src/main/` | Processo principal do Electron, banco SQLite, repositórios e serviços de PDF, mídia, backup e atualizações. |
| `src/preload/` | API IPC tipada e restrita entre o processo principal e a interface. |
| `src/renderer/` | Interface React, páginas, componentes e estilos. |
| `assets/` | `dpay-logo.png` (marca no app e logo padrão dos recibos), `dpay-icon.png` (arte quadrada da marca), `dpay.ico` (ícone do Windows) e `banner.svg` (cabeçalho deste README). |
| `scripts/generate-brand-assets.ps1` | Script PowerShell para gerar os PNGs e o ícone ICO da marca. |
| `package.json` | Scripts de desenvolvimento e build, empacotamento NSIS e configuração de publicação. |
| `%APPDATA%\dPay\dpay.db` | Banco SQLite local, com `foreign_keys` habilitado e journal em modo WAL. |
| `%APPDATA%\dPay\media\` | Logo e imagens de assinaturas cadastradas no perfil da empresa. |
| `%APPDATA%\dPay\pdfs\` | Recibos exportados em PDF. |
| `%APPDATA%\dPay\backups\` | Backups de segurança criados durante a restauração. |

---

### Atualizações Automáticas (Windows)

O `electron-updater` verifica atualizações em versões instaladas do aplicativo e exibe um aviso quando uma nova release está disponível. O provedor está configurado para o repositório [diogocorreadcs/dPay](https://github.com/diogocorreadcs/dPay), no canal `latest`; a configuração do electron-builder gera `app-update.yml` durante o empacotamento. O download começa somente após confirmação no aviso, e a instalação é concluída ao reiniciar o aplicativo.

O `npm run package:win` gera o instalador localmente; ele não publica uma release. Para publicar releases pelo electron-builder, configure `GH_TOKEN` apenas no ambiente seguro de publicação. Não armazene tokens no código-fonte. Sem conexão ou sem uma release disponível, o aplicativo continua funcionando localmente.

---

### Contribuição e Licença

Contribuições são bem-vindas. Para relatar problemas ou sugerir melhorias, abra uma [issue](https://github.com/diogocorreadcs/dPay/issues). Para propor alterações, envie um pull request com uma descrição clara do que foi modificado.

O dPay é distribuído sob a licença [MIT](LICENSE).
