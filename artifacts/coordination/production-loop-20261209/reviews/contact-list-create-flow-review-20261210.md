# Revisão coordenadora · Criar Flow na lista de contatos

**Task:** `task_96aa36e0e612` · **Dispatch:** `ctx_1344f33c61b0`  
**Resultado:** aceite local focal para criar Flow diretamente pela linha em Contatos.

## Evidências revisadas

- Relatório: `artifacts/qa/contact-list-create-flow-20261210/RELATORIO.md`.
- Manifesto `SHA256SUMS` conferido no diretório do pacote: 13/13 arquivos OK.
- Diff de `frontend/src/Contatos.tsx` e novo teste `tests/e2e/contact-list-create-flow.test.mjs` revisados. O target é o ID da linha; não há GET do cadastro ao abrir o diálogo. A API continua com suas próprias regras de autorização.
- Teste focal em Chrome headless: 5/5; regressões de lista/visualização 8/8, drawer 6/6 e resiliência 10/10. Frontend `tsc` e `vite build` reportados com exit 0.
- Coordenador inspecionou as capturas desktop 1440×900 do diálogo e do sucesso. O mockup de referência segue com SHA-256 esperado.

## Escopo e limites

O aceite cobre a ação Criar Flow na lista de Contatos, usando `contact.read`, `flow.view` e `flow.create`, tratamento de carregamento/erro/envio duplicado e retorno de foco. Ligar, e-mail e iniciar conversa permanecem indisponíveis; a aba Empresas, backend real e layout mobile não foram cobertos nesta execução. A continuação `contact-list-create-flow-mobile-followup-20261210` foi encaminhada separadamente para validar lista/diálogo em 390×844 sem alterar código de produto.

Este aceite não fecha CTT, Flows ou produção.
