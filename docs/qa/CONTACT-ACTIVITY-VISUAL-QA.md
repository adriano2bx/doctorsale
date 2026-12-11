# Revisão visual complementar — CTT-21 · atividades e lembretes

**Referência:** `docs/references/DoctorSale_v2.6.1.html`, CTT-21 (REC §7.2). A revisão cobre o formulário realizado/programado no card do contato, a atividade resultante e a caixa de notificações atribuída ao responsável.

**Resultado:** no Orca, conferi os campos Tipo, Tipo de registro, Data e hora, Responsável, Descrição e, no modo programado, Lembrete; validei o texto de privacidade, ação de programar, confirmação, estado Programada e ação “Marcar como realizada”. Agendei um lembrete sintético para o horário corrente em uma base descartável. Na hora prevista, a caixa recebeu o aviso do responsável, exibiu contato/tipo/data/estado, mostrou o contador não lido e “Marcar lido”; ao marcar como lido, o contador foi removido e o aviso permaneceu no histórico.

A tela compacta (emulação Orca iPhone 12, 390×845 CSS px) empilhou o formulário e manteve o popover dentro do viewport. `document` e `body` tiveram 390 px de largura, sem overflow horizontal. Desktop observado em 1603×884 CSS px, também sem overflow. Capturas em `artifacts/qa/2026-12-07-contact-activity-ui/screenshots/`.

**Validação:** E2E focal `contact-activity-reminders.test.mjs` 1/1; db-checks 22/22; evidência de dimensões e execução em `artifacts/qa/2026-12-07-contact-activity-ui/`. Compose QA exclusivo na porta 18085, com seed e dados sintéticos; o Compose principal não foi reiniciado nem migrado.

**Diferenças/gates preservados:** o mockup permite escolher “Automação” para E-mail, WhatsApp, Telegram e Direct, com envio na data/hora. Esta fatia mantém somente lembrete interno e não envia mensagens: automação depende das integrações reais, consentimento e regras de canal, que permanecem fora da autorização atual. CTT-21 não deve ser considerado integralmente concluído por esta revisão visual. A referência e os documentos normativos não foram alterados.
