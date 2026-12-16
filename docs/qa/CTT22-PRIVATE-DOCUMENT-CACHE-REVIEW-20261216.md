# CTT-22 · cache de download de documento privado · 2026-12-16

## Achado e correção

As rotas autenticadas de conteúdo, detalhe e listas de documentos CTT-22 aplicam `contact.read` + `contact.sensitive.read` e restringem tenant/visibilidade. O conteúdo já enviava `Cache-Control: no-store`; detalhe e listas de metadados, que incluem nomes, tipo e validade, não o faziam. Agora todas as três respostas enviam `Cache-Control: no-store`, alinhadas ao contrato HTTP local; grants, visibilidade e armazenamento não mudaram.

## Evidência

- Teste de integração com PostgreSQL + S3 sintético cobre upload privado de fixture PDF e leituras autenticadas de detalhe, lista do contato e conteúdo; as três retornam `cache-control: no-store`, e o conteúdo preserva os bytes.
- CI oficial do commit `ed57f4984c19e0e308fbfc381089944088ce4925`: push `49687111147` e PR `49687118744` passaram 5/5 jobs cada. O job backend Node 22 + PostgreSQL 16 aprovou o teste ampliado de metadados e download; frontend, secret scan, Compose guards e OCI/SBOM também passaram.
- `npm run typecheck` do backend e `git diff --check` passaram localmente. CI executa ainda builds de frontend/OCI, secret scan, Compose, scans HIGH/CRITICAL e smoke do proxy.
- Contrato atualizado em `docs/contracts/LOCAL-CTT22-DOCUMENTS.md`.

## Limites

O objeto foi lido de storage falso, em banco descartável com cadastro/usuário/arquivo sintéticos. Não prova a política de cache de storage S3 comercial, proxy externo ou domínio público, que exigem homologação. Não houve uso de dados reais nem qualquer acesso ou alteração no servidor/EasyPanel. CTT-22 permanece PARCIAL e o primeiro cliente NÃO LIBERADO.
