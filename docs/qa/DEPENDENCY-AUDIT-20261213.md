# Auditoria de dependências · 2026-12-13

## Escopo e comandos

Auditoria de advisories do registry npm para as versões fixadas nos lockfiles atuais; nenhum pacote foi instalado, atualizado ou removido.

- Backend: `npm audit --json` em `backend/` — exit 0; 106 dependências contabilizadas, 0 advisories (0 low, 0 moderate, 0 high, 0 critical).
- Frontend: `npm audit --json` em `frontend/` — exit 0; 119 dependências contabilizadas, 0 advisories (0 low, 0 moderate, 0 high, 0 critical).
- Data da consulta: 2026-12-13. Worktree `prod-readiness-local`, branch `codex/prod-readiness-local`, HEAD `87c9186561e1e519e121c334cdd944566b8a8f1e`.

## Limites

Este resultado cobre advisories conhecidos pelo registry no momento da consulta e pelos lockfiles locais. Não substitui revisão de código, SBOM assinado, scanner de imagem/container, análise de licença, validação de build ou CI da revisão que ainda não foi publicada. A aplicação continua sem liberação para primeiro cliente por BL-01/02, gaps funcionais, privacidade/base legal, integrações e aceite operacional. Não houve alteração em produção, EasyPanel, outros serviços ou GitHub remoto.

## Rechecagem dos lockfiles no registry npm · 2026-12-14

No worktree atual, backend e frontend foram auditados em container Node 22 descartável, com `package.json` e `package-lock.json` montados somente para leitura e copiados para diretório efêmero. Tanto `npm audit` (todas as dependências) quanto `npm audit --omit=dev --audit-level=high` terminaram com exit 0 e encontraram zero vulnerabilidades. Logs e hashes: `artifacts/qa/20261214T093500Z-npm-audit/`. Nenhuma dependência ou lockfile foi alterado.

A auditoria cobre advisories conhecidos pelo registry neste momento; não é SBOM, scanner de imagem, CI GitHub ou pentest. O restante dos gates de produção permanece aberto.
