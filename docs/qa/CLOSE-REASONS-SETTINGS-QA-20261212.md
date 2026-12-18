# Configuração de motivos de encerramento · 2026-12-12

## Escopo

Implementação local da capacidade aprovada em PROP §3.5 de criar motivos de encerramento. A tela permite criar, renomear e inativar/reativar. Motivos já usados não podem ser renomeados; a inativação preserva referências históricas. Associação de tags aos motivos permanece fora desta fatia.

## Controles implementados

- API de configuração exige `access.view` para leitura e `access.manage` para escrita.
- Todas as consultas usam contexto tenant (`withTenant`) e as alterações limitam organização e ID.
- Motivos seguem o limite de 3–80 caracteres e nomes duplicados devolvem 409.
- Motivos referenciados por conversas são imutáveis quanto ao nome (409); inativar continua permitido.
- Criação e atualização geram evento de auditoria; o usuário de atendimento continua vendo apenas motivos ativos na rota operacional existente.
- Migration `0065_close_reason_management.sql` concede INSERT só em `organization_id,name` e UPDATE só em `name,active`; UPDATE de ID/tenant, DELETE e TRUNCATE são negados. Trigger no banco impede renomear motivo usado, inclusive em UPDATE direto. A política RLS tenant existente continua aplicada.

## Verificação

- Backend TypeScript: `npm run typecheck` passou com Node v20.19.2.
- Frontend: `npm run build` passou com dependências existentes de lockfile idêntico (sem instalar pacotes).
- Fastify inject focado: `access-routes.test.ts` passou 30/30 em Node v22.23.4, incluindo negação a usuário sem grant, leitura protegida, imutabilidade do nome após uso, criação, inativação, tenant SQL e auditoria.
- Stack Compose local exclusivo: migration aplicada no startup; chamadas autenticadas em PostgreSQL criaram, renomearam antes do uso e inativaram motivo, confirmaram persistência, ausência do motivo inativo na lista operacional e isolamento entre duas organizações. `db-checks` 75/75; regressão E2E 81 passou, 0 falhou e 2 skips; persistência 1/1; readiness 503 com banco parado e 200 após recuperação; log scan 0. Evidência `artifacts/qa/20261212T233736Z/close-reasons-followup.txt`.
- Checagem de grants após o endurecimento da migration e teste direto do trigger em um terceiro cluster descartável: INSERT/UPDATE só nas colunas necessárias; sem ID/tenant UPDATE, DELETE ou TRUNCATE; trigger bloqueou renomeação de motivo referenciado em transação sintética revertida.
- `git diff --check` passou.

## Limites

Chrome headless conferiu visualmente a página de configuração e os estados ativo/inativo com fixture sintética, sem overflow horizontal nem exceções JS. Captura `artifacts/qa/20261213-conv38-visual/close-reasons-settings-desktop.png`. O smoke não valida todas as permissões por seção nem uma jornada visual completa. A regressão completa teve dois skips declarados e seu processo de orquestração parou após reinício; verificações de persistência, readiness e logs foram concluídas manualmente. Não houve commit, push, PR, deploy ou alteração do servidor.
