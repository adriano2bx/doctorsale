# DoctorSale · data de nascimento CTT-08 · QA local

Data: 2026-12-07  
Escopo: subfatia de data de nascimento em Informações gerais do contato. PostgreSQL descartável em tmpfs; seed e cadastros sintéticos.

## Implementado

- Migration `0022_contact_birth_date.sql` adiciona `birth_date` ao contato. A idade derivada do campo continua no escopo CTT-10 e não é armazenada nesta subfatia.
- API valida uma data de calendário ISO real (`YYYY-MM-DD`) na criação/edição; permite limpar enviando `null`; retorna `birthDate` no cartão.
- Formulário de novo contato e modo de edição oferecem campo de data; o card mostra a data em formato pt-BR.
- Sem permissão nova; leitura/escrita seguem `contact.read` e `contact.write`. CPF, convênio e plano permanecem protegidos por `contact.sensitive.read`.

## Verificação

- Migrations `0001`–`0022` + seed aplicadas com sucesso em PostgreSQL 16 descartável.
- Backend typecheck/build aprovados e testes unitários **17/17**.
- Frontend typecheck/build aprovados.
- E2E focal **1/1**: data válida, rejeição de data inexistente, atualização e remoção.
- A validação inicial desta subfatia foi feita no host Node `v20.19.2`; a rodada integrada posterior usou API e backend no Node 22, confirmando typecheck, build, testes unitários **17/17** e suíte E2E **73/73** em **24 arquivos**, zero falhas e zero ignorados, com proxy same-origin/CSP. Incluiu atribuição inicial do gerente e perda de escopo; ver `docs/qa/CONTACT-ACCOUNT-MANAGER-QA.md`.
- Revisão gráfica interativa da subfatia não concluída. `git diff --check` e hashes normativos foram conferidos na rodada final.

## Limites

CTT-08 continua parcial: atribuição inicial e exibição do gerente foram implementadas depois desta subfatia; a edição permanece bloqueada até aprovação da permissão específica. Fila preferencial aguarda a resolução do modelo canal/fila de CONV-09. Observações livres, ações, demais seções do card, timeline, Flows, atividades e documentos continuam fora desta subfatia. CTT-10 (dados de Saúde e idade derivada) não foi promovido nem implementado. As migrations 0022–0023 não foram aplicadas ao Compose principal. Nenhuma integração real, dado real, deploy ou publicação foi usado.
