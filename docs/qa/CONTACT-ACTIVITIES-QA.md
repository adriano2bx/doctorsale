# QA local — CTT-21 · atividades realizadas em contatos

**Escopo desta fatia:** registro manual de atividade já realizada, persistido no contato e exibido na seção de atividades. Não inclui agendamento, lembretes, automações, envio de mensagens nem atividades de Flows.

**Fontes:** CTT-21 está marcado Validado e lista dez tipos para o cartão do contato. C-08/MK-127 já aprovam um catálogo de 15 tipos; FLW-09 contém outra lista. Essas listas diferem e continuam separadas: a tela do contato usa os tipos de CTT-21, sem fazer equivalências nem atualizar `activity_types.ever_used`. O trecho descritivo do catálogo C-08 continua com seu rótulo `➕` preservado em `proposta-configuracoes-e-permissoes.md`.

**Implementação local:** migration `0025_contact_activities.sql`, API append-only `GET/POST /api/contacts/:id/activities` e UI no cartão de contato. A criação permite selecionar um responsável ativo da mesma organização, independentemente do usuário que registrou (`recordedBy`); ambos ficam identificados no registro. Ela exige `contact.write` e `contact.sensitive.read`, pois a descrição é texto livre; perfis sem acesso sensível podem ver tipo, data e responsável, mas recebem a descrição omitida. O texto livre tem limite de 2.000 caracteres e a tela alerta para não incluir dados clínicos/sensíveis. Nenhuma nova permissão foi criada. Data/hora exige ISO com fuso, data civil válida e não futura. A auditoria não replica o texto da atividade.

**Validação:** backend e frontend build aprovados; E2E focal CTT-21 2/2, cobrindo autenticação, `contact.read`/`contact.write`/`contact.sensitive.read`, validação de tipo/data, data futura, isolamento entre organizações, persistência na linha do tempo e omissão de descrição para perfil sem permissão sensível. O catálogo C-08 tem teste E2E separado (`tests/e2e/activity-types.test.mjs`); esses testes não verificam integração entre o catálogo e o registro de atividades. PostgreSQL QA confirmou migration 0025, RLS habilitado e grants `SELECT/INSERT` sem `UPDATE/DELETE` para `doctorsale_app`. Chrome headless percorreu busca do contato, inclusão com responsável selecionado, gravação e visualização em desktop e compacto; conferiu o aviso de sucesso, não houve erro JavaScript e o documento manteve 745 px no viewport de 760 px.

**Limites preservados:** CTT-21 ainda não está completo; atividades programadas e seus avisos faltam. Automações e entregas de canal dependem de integração autorizada e não são simuladas como sucesso. FLW-09/FLW-10, CTT-20 (timeline completa de conversas, mudanças, e-mails e módulos) e tarefas continuam pendentes. Não há exclusão ou edição de atividades registradas. Arquitetura de produção e permissões de produção continuam não aprovadas.

**Ambiente:** Compose QA separado, porta 18081, PostgreSQL 16/Node 22/Nginx, migrations 0001–0025 e seed sintético. O Compose principal permaneceu saudável no schema 0003 e não recebeu esta migration. Os artefatos da execução estão em `artifacts/qa/2026-12-07-contact-activities/`; o mockup foi preservado.

## Adendo C-08 × CTT-21 · 2026-12-08

A migration `0031_contact_activity_catalog_types.sql` liga novos registros ao catálogo ativo, mantém snapshots antigos e os dez nomes CTT-21. Só quatro aliases idênticos sem diferenciar caixa são semeados; nomes distintos continuam sem associação automática. O backend/API passou revisão independente e teste focal 21/21 no banco limpo; backend 38/38, typecheck e frontend build. QA visual nas larguras 1440×900, 760×900 e 390×844 não encontrou overflow ou erro JS, mas confirmou diferenças do HTML na apresentação do formulário; o modal correspondente está em correção. A migration ficou aplicada somente no projeto QA `doctorsale-c08-final`, porta 18282, volume `doctorsale-c08-final-pgdata`; o Compose principal não recebeu migration nem restart. Behavior é metadado e não aciona serviços externos.

## Adendo · modal "Incluir atividade" · 2026-12-08

**Escopo.** O formulário inline do cartão de contato passou a ser um modal com a estrutura do mockup preservado (`docs/references/DoctorSale_v2.6.1.html`, linhas 1742–1760, somente leitura). Esta adenda supera o escopo inicial acima, que já não descreve a implementação: agendamento e lembrete interno existem desde o registro C-08/CTT-21.

**Comparação estrutural com o mockup.**

| Item | Mockup | Implementação | Situação |
|---|---|---|---|
| Título | `Incluir atividade` + subtítulo com o nome do contato | `Incluir atividade` + subtítulo com `contactName` (prop a partir do cartão em `Contatos.tsx`) | Conforme; o subtítulo é texto do React, descrito pelo diálogo via `aria-describedby` e fora do rótulo |
| Ordem dos campos | Tipo, Registro, Descrição, Data/Hora/Responsável | Igual | Conforme |
| Tipo de atividade | Lista fixa do mockup | Tipos ativos de `GET /api/contact-activity-types` | Conforme ao catálogo; comportamento só como metadado, sem rótulo visível |
| Registro | Segmentado: realizada / programar | `Lançar atividade realizada` / `Programar` | Conforme |
| Grade | Data, Hora, Responsável em linha | Em linha em ≥ 681 px; empilhada abaixo | Conforme ao viewport compacto |
| Programação | `Tipo de programação`: Lembrete ou Automação | Só `Lembrete interno` (aviso no sistema) | Automação omitida: gated por BL-08/BL-10 |
| Rodapé | Cancelar + ação | Cancelar + `Registrar atividade` / `Programar atividade` | Conforme |

**Comportamento.** Fechamento por X, Cancelar, Escape e clique no overlay, com descarte do rascunho e retorno do foco ao botão `Incluir atividade`. Durante o envio, o fechamento fica bloqueado. Foco inicial no tipo, Tab preso no diálogo, `role="dialog"`, `aria-modal` e `aria-labelledby`. O modal é renderizado em `document.body` com `z-index` 90, acima do cartão de contato (71), e Escape não chega ao cartão. A data e hora locais são convertidas para ISO com fuso antes do envio. Campos e envio seguem bloqueados enquanto a descrição tem menos de 3 caracteres ou a API não carregou tipos ou responsáveis; falhas exibem `Tentar novamente`.

**Evidência.**
- QA `doctorsale-c08-final` (porta 18282), somente o serviço `web` reconstruído e reiniciado; API, banco e volume não foram alterados.
- Roteiro visual em 1440×900, 760×900 e 390×844: 68/68 verificações, incluindo o subtítulo exato com o contato sintético aberto. Inclui mockup renderizado somente leitura, ordem dos campos, tipos carregados da API, modo programado com lembrete interno, Tab preso, fechamento pelos quatro caminhos, descrição curta bloqueando o envio, envio realizado e programado com dados sintéticos, sem overflow horizontal e sem erro JavaScript.
- Teste permanente `tests/e2e/contact-activity-modal.test.mjs`: 1/1 no QA 18282, com a checagem do subtítulo nos três viewports.
- Focais de atividades `contact-activities`, `activity-types`, `contact-activity-reminders`, `contact-timeline-filters` e `company-professional`: 22/22 no QA 18282.
- Backend typecheck aprovado; frontend typecheck e build aprovados.
- Capturas e relatório em `artifacts/qa/2026-12-08-contact-activity-modal/` (`qa-report.json`, `mockup-modal-1440.png`, `modal-realizado-*.png`, `modal-programado-*.png`, `list-under-drawer-*.png`, `after-save-*.png`).

**Resíduos sintéticos preservados.** No QA `doctorsale-c08-final` permanecem 7 contatos com nome `Sintetico <hex> modal` e 26 atividades com descrição `Sintetico QA…`, criados pelas verificações do modal (roteiros visuais e teste permanente); a contagem é do banco QA após a última execução. Não houve limpeza do volume.

**Limites.** A automação de programação segue gated por BL-08/BL-10 e não aparece. Nenhuma mensagem é enviada por canal externo.
