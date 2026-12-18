# Verificação integrada local para primeiro cliente · 2026-12-14

> A execução inicial abaixo foi sucedida pela verificação limpa em
> `artifacts/qa/20261214T091757Z/`, depois de uma correção focal de auto-bloqueio
> de acesso e de uma espera explícita no teste Chrome CTT-28. Use o resultado
> mais recente no fim deste relatório como evidência integrada vigente.

## Resultado

Execução de `scripts/verify-local.sh` em checkout local `prod-readiness-local`, Node 22.23.4, PostgreSQL 16 e dados sintéticos. Projeto Compose exclusivo `doctorsale-firstclient-verification-final-20261214`, porta loopback 18992, redes `10.254.208.0/24` e `10.254.209.0/24`, volumes próprios para banco e arquivos.

- Imagens API e web construídas; migrations 0001–0085 aplicadas; seed idempotente confirmou estado existente.
- DB checks: 102/102.
- E2E principal: 114 aprovados, 0 falhas, 2 skips declarados (116 casos).
- Focais: CONV-40 API/UI 2/2 cada; CONV-36 API 1/1 e UI 2/2; motivos/Flow de encerramento 2/2; regras de tag e prévia 1/1 e 3/3; CONV-09/10 9/9; CTT-19/Flows 7/7; FLW-19 1/1; acesso a custo 1/1; CONV-39 UI 7/7; concessibilidade de permissões 6/6; importação de Produtos 1/1; regras de pagamento 1/1; CONV-12 1/1; logout 1/1; CTT-27 1/1; CTT-28 12/12.
- Seed em `NODE_ENV=production`: recusado como esperado.
- Persistência após reiniciar DB/API: 1/1.
- Readiness: HTTP 503 com DB parado e HTTP 200 após recuperação.
- Scanner de logs: zero ocorrências de segredos, cookies, hashes ou padrões de dados sintéticos sensíveis.
- Estado final da stack: API, web e DB saudáveis. Depois, só esta stack foi parada; volumes sintéticos preservados. Comparação de `docker ps` antes/depois do stop não mostrou mudanças nos demais containers locais.
- Manifesto dos artefatos: [`SHA256SUMS`](../../artifacts/qa/20261214T085429Z/SHA256SUMS), 89 arquivos, todos verificados.

Typecheck da API e do frontend também passou em Node 22.23.4. O build das imagens no ciclo Docker passou; Vite também gerou bundle em `/tmp/doctorsale-frontend-dist-20261214`. A execução direta do build no host não pôde escrever em `frontend/node_modules`/`frontend/dist` por serem propriedade de `root`; nenhum arquivo ou permissão dessa árvore foi alterado.

## Gates que continuam abertos

- O checker de referências encontrou zero permissões inesperadas sem referência, mas continua explicitando `semantic_authorization_reviewed:false`; a revisão semântica integral das 247 rotas não está concluída.
- A tabela do mapa de lacunas registra em REC §1: 17 PRONTO, 90 PARCIAL, 21 AUSENTE, 71 GATED, 19 PENDENTE, 5 N/A e 1 MOCKUP. A verificação local não reclassifica requisitos nem converte propostas em aprovação.
- O GitHub remoto permanece sem alterações. O branch remoto `codex/prod-readiness-local` está em `87c9186`; esse commit tem `[skip ci]`. A execução pública mais recente bem-sucedida é CI #16 no commit anterior `a29683f` em 12/12 ([GitHub Actions](https://github.com/adriano2bx/doctorsale/actions)). As alterações locais atuais ainda não têm CI oficial.
- Privacidade/base legal e retenção, provedores/contratos e validação de e-mail, aceite do cliente, homologação operacional e autorização de go-live não foram fornecidos/verificados.
- A versão implantada continua diferente do worktree local; esta execução não acessou nem alterou servidor, EasyPanel, DNS, banco, credenciais ou outros serviços.

Portanto, esta evidência confirma uma regressão local integrada aprovada; **não libera a aplicação para o primeiro cliente**.

## Reexecução limpa após correções · 2026-12-14

Em stack Compose exclusiva `doctorsale-firstclient-release2-20261214`, porta loopback 18994, redes `10.254.220.0/24` e `10.254.221.0/24` e volumes sintéticos próprios, `scripts/verify-local.sh` chegou a `concluído`:

- Imagens API/web e migrations 0001–0085 aprovadas; DB checks 102/102.
- E2E: 114 aprovados, 0 falhas e 2 skips declarados; CTT-28 Chrome 12/12.
- Suítes focais listadas no script passaram, incluindo API/UI de encerramento em lote 2/2 cada, tags de conversa API 1/1 e UI 2/2, motivos/Flow 2/2, prévias/configuração por tag 1/1 e 3/3, roteamento 9/9, contatos/Flows 7/7, BL-01 6/6, operações CTT-27 1/1 e logout desktop/mobile.
- Seed de produção recusado; persistência após reinício 1/1; readiness 503 com banco parado e 200 após recuperação; scanner de logs 0.
- Resultado em `artifacts/qa/20261214T091757Z/`; SHA256SUMS local foi gerado e validado para os arquivos de evidência.
- Stack própria parada por nome exato; volumes sintéticos preservados. Snapshot de containers antes/depois idêntico fora do projeto de QA.

A inspeção focal das 16 famílias de rotas de acesso encontrou e corrigiu a possibilidade de um gestor remover do próprio perfil `access.view` ou `access.manage`. Typecheck/build e `access-routes.test.ts` passaram 43/43 em container Node 22 descartável. Detalhes: `docs/qa/ACCESS-ADMIN-SELF-LOCKOUT-QA-20261214.md`.

O checker de permissões segue `semantic_authorization_reviewed:false`. A tabela REC §1 segue em 17 PRONTO, 90 PARCIAL, 21 AUSENTE, 71 GATED, 19 PENDENTE, 5 N/A e 1 MOCKUP. CI oficial para o worktree local, lacunas aprovadas, privacidade/base legal/retenção, provedores/e-mail, aceite do cliente, homologação operacional e autorização de go-live permanecem abertos. Produção, servidor, EasyPanel, DNS, banco, credenciais, GitHub remoto e outros serviços não foram alterados; sem commit/push/deploy. Portanto, a aplicação continua **NÃO LIBERADA para o primeiro cliente**.

## Errata GitHub/CI · reconciliação da branch de prontidão · 2026-12-14

O estado remoto citado acima foi sucedido: branch `codex/prod-readiness-local` no HEAD `e75c43c8e1554a3cb49f85e9e1d813b5c3b6dee8`; PR #1 para `main` (`d5cd61570f767356c6ba91e914e8f789c7cc897e`) está OPEN e draft: https://github.com/adriano2bx/doctorsale/pull/1. Nenhum merge ou deploy.

A correção de sincronização do teste CTT-22 está no commit `7cd3f359f95db01155b763822129d6e80620105b`; CI push 49335105181 e PR 49335119293 passaram cinco jobs cada, backend 964/964. A rejeição de cookie de sessão duplicado está em `520465b19f8a63692a4f574acd99d4933432bca8`; CI push 49336640854 e PR 49336669677 passaram cinco jobs, backend 965/965. O HEAD documental `e75c43c` também passou CI push 49337425493 e PR 49337446384, cinco jobs cada. Assim, o código atual da branch tem validação oficial verde.

Orca, `PROJECT_STATE.md`, `TRACKING.md` e catálogo do portfólio foram reconciliados para este HEAD. A auditoria semântica global e os gates listados no resultado continuam abertos. A proteção permanente do servidor/EasyPanel/serviços existentes foi mantida.
