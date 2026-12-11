---
name: seguranca-validacao
description: Define validações de entrada, proteção de dados locais (LGPD) e integridade operacional do aplicativo desktop dPay no Windows.
---

# Segurança Local, Validação e Privacidade (LGPD) — dPay

Use esta skill ao implementar formulários, regras de negócio, armazenamento local e tratamento de dados pessoais no Windows.

## Segurança e Integridade Local
- O aplicativo **dPay** opera de forma **100% local e offline** no Windows, sem exposição de dados na internet e sem links/QR Codes externos.
- Mantenha o acesso ao banco SQLite e ao sistema de arquivos restrito ao processo principal do Electron, expondo apenas métodos tipados e validados via `preload` (IPC seguro, `contextIsolation: true`, `nodeIntegration: false`).
- Proteja operações de restauração de backup validando o conteúdo do arquivo `.zip` antes de substituir o banco ativo e criando um backup automático de segurança antes da sobrescrita.

## Validação e Privacidade (LGPD)
- Valide dígitos verificadores de CNPJ antes de salvar o perfil da empresa e aplique máscaras automáticas em CNPJ (`00.000.000/0000-00`) e telefone.
- Não permita salvar recibo sem cliente selecionado, descrição preenchida ou valor total maior que zero.
- Ao excluir um cliente ou recibo, exiba confirmação clara explicando o impacto da exclusão.
- Armazene apenas os dados necessários para a emissão dos recibos (minimização de dados) e mantenha os PDFs e o banco restritos à pasta local do usuário no Windows.