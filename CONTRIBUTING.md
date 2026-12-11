# Contribuir

Antes de propor mudanças, leia `AGENTS.md`, `PROJECT_STATE.md`, `TRACKING.md` e os documentos de produto aplicáveis. Confirme o estado atual e evite duplicar tarefas em andamento.

## Regras do projeto

- Preserve `docs/references/DoctorSale_v2.6.1.html` byte a byte. Implemente mudanças em arquivos próprios e rastreáveis.
- Mantenha Saúde e Negócios separados onde os requisitos exigirem. Preserve os rótulos de aprovação, proposta, divergência e pendência.
- Não invente requisitos nem transforme proposta em decisão aprovada.
- Não use dados reais de pacientes ou clientes em código, fixtures, capturas, prompts ou issues.
- Não comite segredos, `.env` local, logs brutos, backups ou dumps de banco.
- Não instale dependências nem introduza runtime, serviço externo ou decisão arquitetural sem ordem de trabalho específica.
- Não declare prontidão de produção com base apenas em testes locais.

## Mudanças e evidências

Separe cada mudança por objetivo, descreva escopo e limites, e vincule documentação e evidência sanitizada. Antes de propor merge:

1. Execute somente os comandos de QA permitidos pela tarefa e confirme que usam recursos descartáveis.
2. Revise todo o diff, incluindo migrations, permissões e logs.
3. Registre resultados, falhas, skips e gates que não foram testados.
4. Atualize `PROJECT_STATE.md` e `TRACKING.md` quando o estado do projeto mudar.

Issues e pull requests devem usar os modelos do repositório. Não anexe dados de saúde, credenciais, cookies ou logs sem sanitização.
