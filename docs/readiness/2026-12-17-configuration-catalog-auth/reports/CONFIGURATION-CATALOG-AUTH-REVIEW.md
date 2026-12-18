# Parecer focal · catálogos de configuração e qualificação

## Achado

Na revisão estática dos GETs de catálogos encontrei três rotas que validavam permissão no principal autenticado, mas não recarregavam o grant atual dentro da transação antes de ler:

- `GET /api/settings/tags` — `access.view`;
- `GET /api/contact-qualification-options` — `contact.read`;
- `GET /api/settings/contact-qualification-options` — `access.view`.

Uma revogação concorrente podia deixar uma leitura de catálogo autorizada com estado obsoleto.

## Correção

As três rotas agora adquirem lock compartilhado, recarregam usuário/perfil/permissões e exigem exatamente o grant de leitura correspondente antes da consulta. `/api/settings/tags` inclui também filtro explícito por `organization_id`. A helper mantém `access.manage` como padrão das mutações; grants REC/PROP não foram alterados.

## Evidência

O teste Fastify em `backend/test/access-routes.test.ts` simula a retirada do grant após `requireAuth`; espera 403 e confirma que o catálogo não é consultado nos três endpoints.

Commit `16e55b0be88fb18ad54deddad8294d017cfef972`. CI push `50115382922` e PR `50115398077` passaram 5/5 jobs cada, incluindo backend/PostgreSQL, frontend, guards Compose, secret scan, imagens/SBOM e proxy smoke.

## Limites

O teste usa pool mockado e não demonstra interleaving entre transações PostgreSQL reais. A revisão cobre estes três handlers, não todo o inventário de autorização (`semantic_authorization_reviewed:false` permanece). Nenhuma mudança em produção, servidor, banco, volumes ou deploy.
