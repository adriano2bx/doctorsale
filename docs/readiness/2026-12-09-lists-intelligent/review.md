# Revisão do coordenador · Listas Inteligentes

**Data:** 2026-12-09. **Run:** `run_8c06d8510992`. **Workers:** plano `task_d21b6ae6bfdd` / `ctx_f1c81b437532`; mapa visual `task_a5e0fc33f447` / `ctx_194ac3ff1ba1`.

## Disposição

Os dois relatórios foram recebidos e preservados como rascunhos. O mapa é uma referência útil para a hierarquia visual, os controles e os estados do mockup. O plano ainda **não é aceito como especificação executável**: há conflito com decisões já adotadas, pressupostos não comprovados e omissões de segurança. Não foi promovido nenhum rótulo de requisito.

## Correções obrigatórias ao plano

1. **Pedido e PDF indisponíveis.** `DECISIONS-DELEGATED-2026-12-08.md`, seção “Listas Inteligentes e Disparos”, mantém “Quero esta oferta”, Flow e PDF indisponíveis enquanto seus módulos/gates não existirem. Não implementar `POST /request-offer`, ordem ou PDF nesta fatia; apresentar os controles como indisponíveis, sem respostas de sucesso.
2. **Central de Disparos ainda não existe.** A busca na árvore atual não encontrou tabela, rota ou tela de campanhas. Logo, `campaigns`, `campaign_id` e “estrutura base em PRD” no plano não são dependências presentes. O registro local de campanha precisa ser desenhado junto da implementação DSP e integrado depois por contrato real; não declarar disparo ou campanha concluídos sem persistência própria.
3. **Não revelar destino a visitantes.** A proposta de resposta pública `routed_to: queue_name | manager_name` expõe nomes internos sem necessidade. Quando o fluxo estiver autorizado, retornar somente um recibo opaco; roteamento e identificação ficam na área autenticada.
4. **Público e prévia protegidos.** `sample_contacts` não pode retornar contatos por `lst.view` isoladamente. Requer `contact.read`, escopo do usuário, minimização e ausência de dados sensíveis; a saída preferida da prévia é contagem e exclusões agregadas.
5. **Token de link.** Não guardar o segredo bearer em claro. Gerar token criptograficamente aleatório, persistir somente hash/digest para consulta, aplicar expiração e não incluí-lo em logs, analytics ou erros. O fim de validade exibido no mockup deve governar a validade do link; não adotar 30 dias fixos sem decisão explícita.
6. **Framework de testes.** O plano cita Cypress/Jest; a árvore atual usa `node:test` no backend e Playwright nos E2E. Reutilizar as ferramentas existentes; não instalar dependências sem ordem específica.
7. **Modelo de domínio e campos.** O plano de dados é conceitual, não SQL pronto. Conferir relações e constraints contra o schema PRD-0035, multi-tenant/RLS, unidades inteiras de estoque/capacidade, moeda em centavos, elegibilidade Saúde/Business e trilhas auditáveis. Não serializar itens/listas como JSON genérico se isso impedir FK, integridade ou autorização por tenant.
8. **Estados e apresentação.** A palavra “Enviada” existente no mockup não pode rotular uma ação local simulada. Usar “Simulada · não enviada” e métricas apenas de fatos persistidos. Não gerar eventos fictícios de entrega, leitura, abertura de provedor ou clique de destinatário.
9. **Contrato.** `MVP-LOCAL-HTTP.md` está em elaboração e não deve ser tratado como contrato aprovado por este relatório. Contratos locais, permissões `lst.*`, RLS, migrations e auditoria precisam ser implementados e testados coerentemente.

## Ordem de trabalho

1. Concluir/revisar os bloqueios atuais de autorização do servidor.
2. Implementar e validar a fatia local DSP que fornece o registro persistido de campanha simulada e as permissões próprias.
3. Implementar Listas sobre Produtos/Serviços já validados e consentimento existente, mantendo pedido, Flow, Copilot, PDF, envio externo e métricas de provedor indisponíveis.
4. Inspecionar visualmente contra o mapa e o HTML preservado, exercitar desktop/mobile e validar autorização, tenant, concorrência, estados e persistência em QA isolado.

O mockup é referência visual preservada, não prova de comportamento. O aceite continua pendente.

## Revisão intermediária do patch de acesso

O primeiro patch `task_fb5dbba3f0b2` / `ctx_7792f8b7e72f` reportou 9 testes focais e 90 testes backend, mas o coordenador não aceitou o resultado: `backend/test/access-prm-r6.test.ts` duplicava as funções de validação, então os testes não demonstravam que a aplicação chamava essa lógica. O follow-up `task_e0ce657068ce` / `ctx_4ff5ac6023b9` recebeu pedido para usar testes da lógica real e cobrir grupos/escopo.

Na leitura estática do patch intermediário, o coordenador identificou que o PUT `/api/access/users/:id` ainda pode adicionar `groupIds` que concedem recursos invisíveis ao gestor; e o PUT `/api/access/groups/:id` bloqueava qualquer lista não vazia de membros se o grupo atual tinha um recurso invisível, mesmo quando a operação apenas mantinha os membros atuais. Esses dois casos foram enviados ao worker (`msg_e10bf7f614da`). Espera-se que o patch valide as adições antes de qualquer gravação, permita remover/retirar vínculos invisíveis, permita manter o que já existia no mesmo usuário/grupo e não aumente o escopo. Nenhum resultado do worker será aceito até revisão final do código e testes.
