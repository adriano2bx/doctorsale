Objetivo: decompor a implementação local das Listas Inteligentes em fatias verticais e contrato técnico verificável, usando REC LST-01–15 e as decisões já adotadas em `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md`.

Escopo de leitura: `docs/product/recursos-e-configuracoes.md` (seção LST e referências relacionadas), `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md`, `docs/architecture/PRODUCTION-READINESS-ROADMAP.md`, contrato HTTP atual, backend (produtos, contatos, permissões, consentimento, migration runner) e frontend navegação/telas. Nenhuma edição.

Entregável: plano para módulo local sem provedor com entidades e relações mínimas, rotas/autorizações, estados e transições, elegibilidade de público/consentimento/exclusões/janela de 7 dias, política de listas publicadas, vínculo a produto/estoque e dados públicos mínimos, falhas/concorrência, telas e testes necessários. Marque cada requisito como implementável, dependente de módulo ou ainda gated; preserve labels da REC e cite caminhos/linhas atuais.

Aceite: explicitar que execução local só registra simulação com “não enviado”; nenhum evento synthetic pode virar enviado/entregue/aberto; links públicos usam token não enumerável/expiração e não podem expor dados sensíveis; sem produtos, rascunho pode existir vazio e publicação não. Identificar conflito com tabelas/API atuais e uma ordem de implementação que evite concorrência de migration.

Proibições: sem código, testes, runtime, SQL, Docker ou acesso a volume; sem dados reais; sem alterar documento/requisito/label; sem integrações, mensagens, publicação, custos ou deploy.

Placement: this machine (local), motivo: o usuário autorizou coordenação e implementação local neste projeto.
