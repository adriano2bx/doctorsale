# Verificação integrada local — CONV-36 — 2026-12-13

## Escopo e ambiente

`sh scripts/verify-local.sh` foi executado em Compose exclusivo `doctorsale-readiness-20261213`, porta loopback 18490, volumes dedicados e sub-redes QA. Os dados foram seed sintéticos; nenhum serviço de produção foi usado. O build reutilizou as imagens locais já construídas na primeira tentativa depois de corrigir a allowlist de nomes QA do teste de logout.

## Resultados

- DB checks: 102/102.
- Verificação estática de referências às chaves: catálogo 69; 68 concedíveis; `dsp.approve_volume` sem referência de backend e explicitamente indisponível; nenhuma outra chave sem referência. Esta heurística não certifica autorização semântica.
- E2E base: 113 passou, 0 falhou, 2 skips declarados (115 casos).
- CONV-36 API/PostgreSQL: 1/1; Master concedeu a permissão via API, agente recebeu o grant na sessão e fixture/perfil foram limpos/restaurados.
- CONV-36 UI Chrome: 2/2.
- Focais: CONV-40 API 2/2 e UI 2/2; CONV-09/10 9/9; CTT-19 7/7; FLW-19 1/1; D-31 1/1; CONV-39 UI 7/7; BL-01 UI 5/5; D-34 1/1; C-11 1/1; CONV-12 1/1; CONV-01/12 logout 10 cenários passaram; CTT-27 UI 1/1; CTT-28 UI 12/12.
- Seed bloqueado corretamente em `production`; persistência após reinício 1/1; readiness 503 com DB parado e 200 após recuperação; scan de logs sem segredos/cookies/dados sensíveis: 0.
- Após incluir a verificação estática no runner, a repetição completa também passou. Evidência final e SHA256SUMS: `artifacts/qa/20261213T224845Z/`; a rodada completa anterior, sem esse passo estático, está em `artifacts/qa/20261213T224012Z/`.

## Tentativa anterior e limite

A execução inicial `artifacts/qa/20261213T223745Z/` parou no guard local do teste de logout porque o projeto descritivo `doctorsale-readiness-20261213` ainda não estava na allowlist do próprio teste. Incluí `readiness` na expressão de nomes QA permitidos e repeti o verificador completo, que passou. O ajuste não afrouxa validação de projeto/labels: o teste continua conferindo correspondência exata com o projeto Compose inspecionado.

## Encerramento

O projeto Compose QA foi parado por nome exato; containers estão parados e volumes preservados. Esta validação confirma os fluxos locais listados, não aceite da primeira empresa nem prontidão integral de produção. Permanecem gaps funcionais, integração real, revisão de privacidade/base legal, aceite operacional e autorização de go-live. Nenhuma alteração no servidor, EasyPanel, serviços existentes ou GitHub remoto; sem commit/push/deploy.

Reconciliação de fontes: `PROJECT_STATE.md`, `TRACKING.md` e catálogo do portfólio atualizados; GitHub confirmado em leitura (`main=d5cd61570f767356c6ba91e914e8f789c7cc897e`, branch local/remota `87c9186561e1e519e121c334cdd944566b8a8f1e`); worktree Orca `prod-readiness-local` recebeu comentário desta validação e foi lido de volta com status `in-progress`. Jira dispensado por decisão registrada.
