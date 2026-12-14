# CONV-31 — iniciar Flow pela conversa

Data: 2026-12-14  
Escopo: implementação local e QA sintético isolado; nenhum acesso ao servidor EasyPanel ou a serviços de produção.

## Evidência

- Build Docker Compose de API e web passou em Node 22.
- PostgreSQL 16 saudável; migrações idempotentes (`applied: []`); seed idempotente (`already_present`).
- `db-checks`: 102/102.
- `tests/e2e/conversation-create-flow.test.mjs`: 1/1. Verifica perfil com `flow.create` sem `flow.view`, vínculo com contato e conversa, gerente de conta responsável, duplicidade sem revelar ID do Flow e isolamento de tenant.
- `tests/e2e/conversation-create-flow-ui.test.mjs`: 1/1 em Chrome sintético contra o bundle recém-construído; modal, etapa ativa, campos e confirmação após criação por usuário sem `flow.view`, permanecendo no atendimento.
- Regressão ampla: 117 testes, 114 pass, 1 fail, 2 skips declarados. O teste `contact-activities.test.mjs` falhou na leitura da propriedade `description` da resposta de criação de atividade; executado isoladamente no mesmo stack QA, passou 9/9. A causa da divergência integrada permanece indeterminada.
- Verificação estática de permissões: 71 declaradas, mas a revisão semântica foi reportada como incompleta; não é evidência suficiente de autorização correta em todas as rotas.

## Limites e estado

CONV-31 fica **PARCIAL** até revisão independente de autorização e aceite operacional. Esta evidência não homologa integrações reais, segurança global, privacidade/retensão, operação ou produção. O primeiro cliente continua **NÃO LIBERADO** pelos gates globais documentados no plano de prontidão.

O projeto Compose usado foi `doctorsale-qa-conv31-20261214`, porta loopback `18492`, com volumes QA próprios. Nenhum volume foi removido. Não houve commit, push, deploy, alteração de credenciais ou acesso/alteração no servidor.
