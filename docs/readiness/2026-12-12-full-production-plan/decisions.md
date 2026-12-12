# Decisões necessárias para produção completa

As decisões técnicas foram transferidas pela direção ao coordenador técnico. Este documento passa a separar decisões de engenharia, que o coordenador registrará em ADRs, das decisões de negócio e autorizações reservadas à direção. `Pendente` não significa aprovação tácita; registrar responsável e data antes da implementação dependente.

| ID | Decisão | Estado |
|---|---|---|
| D-01 | Definir coordenação técnica e responsabilidade operacional. | Coordenação técnica desta execução: Codex, por delegação explícita da direção. A direção dispensou designação de responsável operacional humano como gate deste ciclo; isso não representa cobertura de plantão 24x7. |
| D-02 | Aprovar arquitetura de produção: hosting, ambientes, número de instâncias, tenancy Saúde/Negócios, isolamento, armazenamento de arquivos, banco, DNS/TLS e fronteiras de dados. | Pendente |
| D-03 | Aprovar identidade: método de login/IdP, 2FA, convite, recuperação de senha, política de sessão, hash e migração de credenciais existentes. | Pendente |
| D-04 | Aprovar política de privacidade: categorias e finalidade dos dados, retenção/eliminação, acesso à auditoria, backup, resposta a incidente e tratamento de dados de saúde. | Pendente |
| D-05 | Decidir provedores e contratos para WhatsApp, e-mail/Telegram, PABX/voz, IA, calendário, ERP, pagamentos e armazenamento/antimalware quando exigidos pelos requisitos aprovados. Custo e envio externo exigem autorização própria. | Pendente |
| D-06 | Decidir as divergências BL/DV do mapa de lacunas e os itens `Aplicado`, `Em validação`, `Sugestão`, `Proposta` e `Pendente` que entrarão no produto final. Preservar os rótulos até cada decisão. | Pendente |
| D-07 | Aprovar métricas de operação e critérios de go-live: disponibilidade, capacidade, RPO/RTO, limites de carga, revisão de segurança, acessibilidade e aceite por Saúde e Negócios. | Pendente |

**Decisões recebidas nesta conversa:** o alvo é o produto completo, a direção confirmou Adriano Oliveira como responsável técnico e transferiu ao coordenador as decisões técnicas do programa. Decisões de negócio e autorização para dados reais, terceiros, custos e go-live permanecem com a direção.

**Diretriz posterior da direção — 2026-12-12:** considerar dispensados como bloqueios do primeiro lançamento a rotação de credenciais, backup/restore e nomeação de responsável operacional; a coordenação técnica foi atribuída ao Codex. Esses itens não serão executados nem apresentados como concluídos. A dispensa aceita explicitamente os riscos correspondentes e não resolve as demais decisões de privacidade, provedores, conteúdo de produto, acesso a dados reais ou autorização de mudanças no servidor.
