# Contrato de handoff externo — DoctorSale

**Status:** padrão operacional inicial para tarefas delegadas; revisão pelo owner de negócio/técnico pendente. Não constitui contrato comercial ou autorização de acesso a ambientes.

## Fontes e precedência

Cada handoff aponta para a branch/commit de `adriano2bx/doctorsale` e para os documentos aplicáveis em `docs/product/`. O mockup `docs/references/DoctorSale_v2.6.1.html` é referência preservada. Em divergências, não substituir automaticamente requisitos aprovados por sugestões; apontar os IDs/trechos conflitantes e pedir decisão ao coordenador. O coordenador decide o escopo e registra alterações após aceite.

## Escopo por tarefa

Toda solicitação declara objetivo, responsável/coordenador, arquivos autorizados, entregável, critérios de aceite, validações e ações vedadas. O trabalho fora do escopo retorna ao coordenador. A entrega registra arquivos/diff, branch/commit/PR, resultados, limitações, riscos e próximo passo. O coordenador revisa evidências antes de aceitar.

## Dados e acesso

- Não usar dados reais de pacientes/clientes em prompts, código de demonstração, fixtures, logs, screenshots ou relatórios.
- Aplicar minimização de dados e controles compatíveis com dados pessoais e de saúde. Usar somente dados sintéticos nos ambientes de desenvolvimento.
- Não incluir credenciais, tokens, cookies ou segredos no Git, browser, prompt ou artefato. Acesso a ambientes depende de autorização específica e mecanismo aprovado.
- Não presumir isolamento, autorização, residência de dados ou permissões de Saúde/Negócios sem decisão documentada.

## Ações externas

Deploy, publicação, merge protegido, alteração de permissões, gasto, contato com terceiros, compromisso comercial ou uso de dados/serviços de produção precisam de autorização específica. Jira está dispensado por decisão da direção; GitHub e Orca continuam rastreadores aplicáveis.

## Aprovação

- Responsável de negócio: Adriano Oliveira (direção; aprovação deste padrão ainda pendente).
- Responsável técnico: pendente.
- Data/versão aprovada: pendente.
