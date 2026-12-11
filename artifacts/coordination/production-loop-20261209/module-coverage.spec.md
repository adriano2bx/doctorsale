OBJETIVO
Fazer inventário independente de cobertura funcional do DoctorSale contra os requisitos de módulo aprovados e os estados de decisão existentes.

ESCOPO DE LEITURA
PROJECT_STATE.md, TRACKING.md, docs/product/recursos-e-configuracoes.md, docs/product/proposta-configuracoes-e-permissoes.md, demais docs/product/, docs/contracts/, docs/qa/, backend/src/, backend/migrations/, frontend/src/, tests/ e scripts/.

ENTREGÁVEL
Relatório conciso na resposta da Task. Para cada módulo: estado normativo (aprovado/proposta/pendente/Em construção), rotas/API, telas, persistência/autorização, evidência de teste encontrada, lacunas confirmadas e uma próxima ação local específica. Classificar defeitos por severidade e citar caminhos/linhas.

ACEITE
Rastrear todos os módulos listados no catálogo de recursos sem declarar proposta/pendência como requisito. Diferenciar ausência de evidência de defeito confirmado. O relatório deve identificar quais funções existentes têm evidência end-to-end e quais não podem avançar sem decisão.

PROIBIÇÕES
Somente leitura: não editar/criar/remover arquivos, não instalar dependências, não executar testes ou servidores, não iniciar/parar/recriar Docker/Compose, não acessar o volume `doctorsale-mvp-pgdata`, não abrir dados reais, não usar integrações externas, não fazer deploy/commit/push/PR. Não incluir dados pessoais em exemplos.
