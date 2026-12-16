# CTT-22 · cache de download de documento privado · 2026-12-16

## Achado e correção

`GET /api/documents/:id/content` autentica, aplica `contact.read` + `contact.sensitive.read`, restringe tenant/visibilidade e devolve os bytes em `attachment`, mas não definia diretiva de cache. Diferentemente da rota de foto privada, um browser ou intermediário podia conservar a resposta conforme suas regras de cache. A resposta agora envia `Cache-Control: no-store`, alinhado ao contrato HTTP local; não altera grants, visibilidade ou armazenamento.

## Evidência

- Adicionado teste à integração com PostgreSQL + S3 sintético: upload privado de fixture PDF, download autenticado, status `200`, bytes idênticos e `cache-control: no-store`.
- Teste executado pelo CI `97f0c99`: push `49685783156` e PR `49685792116` passaram 5/5 jobs cada. O log registra `download de documento privado envia Cache-Control no-store` como aprovado dentro da suíte backend completa.
- `npm run typecheck` do backend e `git diff --check` passaram localmente. CI executa ainda builds de frontend/OCI, secret scan, Compose, scans HIGH/CRITICAL e smoke do proxy.
- Contrato atualizado em `docs/contracts/LOCAL-CTT22-DOCUMENTS.md`.

## Limites

O objeto foi lido de storage falso, em banco descartável com cadastro/usuário/arquivo sintéticos. Não prova a política de cache de storage S3 comercial, proxy externo ou domínio público, que exigem homologação. Não houve uso de dados reais nem qualquer acesso ou alteração no servidor/EasyPanel. CTT-22 permanece PARCIAL e o primeiro cliente NÃO LIBERADO.
