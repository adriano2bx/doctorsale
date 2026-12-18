# CONV-09 / CTT-18 · fila preferencial · 2026-12-13

## Resultado local

- `backend/migrations/0077_contact_preferred_queue.sql` adiciona preferência opcional ao contato, FK composta com organização e índice. O histórico aceita somente a chave `preferredQueue`, sem gravar nome nem valor da fila.
- Cadastro e edição oferecem filas ativas do tipo `entrada` limitadas ao tenant, canais e filas acessíveis ao usuário. A API oculta filas fora do escopo e recusa atribuição direta com 404.
- Ao abrir novo inbound simulado, a preferência só se aplica se a fila estiver ativa, for de entrada, pertencer ao mesmo canal e estiver dentro do escopo efetivo. Caso contrário, mantém a fila padrão e audita motivo genérico. Uma fila compatível permanece como fila de espera se não houver agente elegível.
- Roteamento respeita a decisão BL-03: gerente ativo/autorizado recebe prioridade; gerente offline ou pausado com acesso ao canal/fila deixa a conversa aguardando, sem substituição silenciosa; sem gerente utilizável, tenta-se a preferência compatível e depois a fila padrão.

## Verificação

- Build Docker API e frontend em Node 22.23.4; typecheck/build do frontend aprovados.
- `db-checks` **96/96**.
- Teste API/PostgreSQL CONV-09/10 final: **9/9**, incluindo fila compatível, ausência de agente, fila fora do escopo, gerente disponível/offline/em pausa, ausência de gerente, gerente sem escopo e tenant cruzado.
- Verificação integrada da mesma build: E2E principal **111 pass, 0 fail, 2 skips declarados**; CONV-09/10 **8/8** na execução embutida antes da asserção adicional de escopo; CTT-19 6/6, D-31 1/1, CONV-39 7/7, BL-01 5/5, D-34 1/1, CONV-12 1/1, logout 10 cenários, persistência 1/1, readiness 503→200, varredura de logs 0. A suíte focal final com nove cenários foi reexecutada e salva em `artifacts/qa/20261213T153530Z/conv09-conv10-routing-final.txt`.
- Artefatos da verificação integrada: `artifacts/qa/20261213T153530Z/`; migrations aplicadas em PostgreSQL 16. Build iniciou somente depois de a configuração Compose QA validar projeto, porta e volumes exclusivos.

## Limites e ambiente

- A validação inbound usa o canal simulado; nenhum provedor real foi conectado. Eventos de compatibilidade usam apenas código de motivo; nomes de filas não entram em auditoria/log.
- O daemon Docker local não tinha blocos IPv4 automáticos livres. O Compose passou a aceitar `DOCTORSALE_QA_BACKEND_SUBNET` e `DOCTORSALE_QA_EDGE_SUBNET`; nesta rodada foram conferidas faixas privadas sem rota/interseção e usadas sub-redes exclusivas `10.254.182.0/24` e `10.254.183.0/24`. Nenhum projeto/serviço ativo foi conectado ou alterado.
- Pilhas de QA desta alteração devem ser paradas pelo projeto exato, preservando os volumes. Nenhuma ação ocorreu em EasyPanel, servidor, GitHub remoto, produção, credenciais ou outro serviço.
- CONV-09 e CTT-18 ficam **PARCIAIS** para primeiro cliente por falta de inbound real, aceite operacional e configuração aprovada por canal. BL-03 tem decisão técnica delegada e implementação local; isso não certifica CONV-08 completo nem autorização de release.
