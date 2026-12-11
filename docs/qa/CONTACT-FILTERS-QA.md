# QA local — filtros e qualificação de contatos

**Data:** 2026-12-07 (America/Sao_Paulo)  
**Escopo:** migrations 0010–0013, qualificação/listas CTT-09, filtros CTT-04/CTT-15, gate sensível para convênio, e-mail EML-05 e checagem de duplicidade CTT-06.  
**Ambiente:** PostgreSQL 16 descartável com diretório de dados em tmpfs; seed somente sintético; API local isolada na porta 13001. O Compose principal e seu volume não foram usados nem alterados.

## Evidências

- `npm run build` em `backend/`: aprovado.
- `npm run build` em `frontend/`: typecheck e build Vite aprovados.
- Migrations `0001`–`0013`: aplicadas do zero no PostgreSQL 16 descartável e seed sintético concluído. A 0013 cria listas por organização, semeia valores aprovados, valida novos usos e remove defaults fixos do banco.
- `contact-search.test.mjs`, `contact-tags.test.mjs`, `contact-filters.test.mjs`, `contact-first-contact.test.mjs` e `contact-email-type.test.mjs`: **5/5 aprovados** em sequência após migration 0012. Cobriram filtros, privacidade, status, selo na primeira conversa, remoção na segunda conversa distinta ou manual, data/histórico preservados, repetição permitida para e-mail Coletivo e conflito para e-mail Individual no mesmo tenant, identificação segura do contato duplicado e duplicidade por telefone/CPF.
- Inspeção visual Orca do filtro, cadastro e cartão em 1600×900; corrigidos tamanho/alinhamento do checkbox e espaçamento do histórico. O aviso CTT-06 e a ação “Abrir cadastro existente” foram exercitados no navegador e a captura está em `artifacts/qa/2026-12-07-contact-duplicate-open-visual/`; outras capturas em `artifacts/qa/2026-12-07-contact-qualification-visual/`.
- `git diff --check` e `sh -n scripts/verify-local.sh`: aprovados.
- `contact-filters.test.mjs` e `contact-qualification-options.test.mjs`: **2/2 aprovados** após aplicar `0001`–`0013` e seed em banco descartável. A cobertura inclui permissão de leitura/edição, defaults por tenant, unicidade sem distinção de caixa, criação/renomeação/inativação/exclusão, preservação de contatos existentes e isolamento entre organizações.
- `npm run build` backend e frontend: aprovados após CTT-09 configurável; unitários backend: 17/17.
- As capturas citadas acima pertencem às fatias visuais anteriores; não capturei nem revisei visualmente a nova tela CTT-09 nesta rodada. O aceite visual do usuário continua pendente.
- Atualização em 2026-12-07: tela Configurações › Listas de contatos revisada em 1600×1000; a revisão inicial detectou inputs comprimidos e corrigimos a grade visual, confirmada na captura final. Evidência em `artifacts/qa/2026-12-07-eml14-visual/screenshots/desktop-contact-lists.png`; manifesto da rodada na pasta `artifacts/qa/2026-12-07-eml14-visual/`.

## Limites funcionais

- CTT-15: interpretação local de “interação” = nova conversa inbound distinta; mensagens em atendimento reutilizado não removem o selo. A fonte não especifica essa unidade, então deve ser confirmada antes de tratar esse comportamento como definitivo.
- CTT-09: listas são configuráveis localmente por organização. Valores aprovados de sistema não podem ser apagados/inativados; customizados usados só podem ser inativados. O marcador persistente de uso protege C-07 mesmo após renomeação e para status registrados apenas no histórico; a renomeação dos cadastros atuais ocorre na mesma transação.
- CTT-06: cadastro agora checa duplicidades exatas por telefone, CPF e e-mail Individual e, com `contact.read`, permite abrir o registro existente. Similaridade aproximada EML-14 e unificação de cadastros existentes não estão implementadas. Migration 0012 falhará se já houver e-mails duplicados marcados como Individual; requer classificação dos dados antes da aplicação, sem reclassificação automática.
- CTT-16: mudança manual de status pede motivo e gera histórico; transição automática por inatividade, prazo configurável e reativação pela conversa continuam pendentes.
- Filtros de convênio só são expostos para Saúde com `contact.sensitive.read`; requisição sem permissão é recusada no backend. Valores de convênio usados na validação são sintéticos.
- Builds e teste HTTP não substituem validação visual de navegador.
