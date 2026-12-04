# Estado do Projeto

> Arquivo de continuidade. Jira foi dispensado por decisão da direção; reconcilie GitHub, Orca e este estado antes de declarar conclusão.

## Identificação
- project_id: doctorsale
- company_id: pendente de confirmação
- nome: Doctorsale
- tipo: product
- repositório: pendente de criação/vínculo GitHub
- caminho_local: /media/adriano/Projetos/Doctorsale
- projeto_orca: repo:6e58f124-6b7f-4d3d-8e1d-987796a676c4
- projeto_jira: N/A — direção decidiu seguir sem Jira
- github: pendente — organização/conta destino não confirmada
- responsável: Adriano Oliveira (direção); responsável técnico a designar
- criticidade: medium
- última_atualização: 2026-12-04
- autor_da_atualização: Codex

## Briefing
- objetivo: provisionar a estrutura-base do projeto Doctorsale
- usuários: a definir
- problema: a definir
- escopo_atual: estrutura, continuidade e contrato de handoff externo
- fora_do_escopo: produto, stack, arquitetura, integrações, publicação ou compromissos comerciais ainda não definidos
- restrições: não assumir empresa, conta GitHub, domínio, credenciais ou escopo comercial por semelhança com outros projetos

## Estado verificado
- status: WAITING
- confiança_do_status: high
- último_marco_confirmado: estrutura local criada; Git inicializado sem commit; pasta registrada no Orca
- evidência: cadastro Orca confirmado; working tree local verificada
- branch: main (a confirmar após primeiro commit)
- commit: nenhum
- pull_request: nenhum
- última_validação: inspeção da estrutura local

## Estrutura de diretórios
- padrão: /home/adriano/portfolio/PROJECT_DIRECTORY_STANDARD.md
- mapa_canônico: raiz com README, PROJECT_STATE, TRACKING, .gitignore e docs/contracts/HANDOFF-EXTERNO.md
- exceções_e_motivo: nenhum
- auditoria_de_caminhos_e_referências: inicial; sem código
- migração_status: N/A

## Próxima ação
- ação: confirmar empresa/entidade, escopo do produto e organização GitHub; então criar remote e reconciliar integração
- responsável: Adriano Oliveira
- dependências: decisão de identidade organizacional e organização GitHub de destino
- prazo: não definido
- critério_de_conclusão: repo GitHub criado na conta correta, remote configurado, projeto Orca vinculado, Jira registrado como N/A por decisão, read-back registrado

## Riscos e bloqueios
- risco: associação à empresa/conta errada
- impacto: alto
- probabilidade: média
- mitigação: manter vínculos externos pendentes até confirmação explícita
- dono: Adriano Oliveira

## Execução Orca
- runs: nenhum
- tasks: nenhuma
- dispatches: nenhum
- execuções_ativas: nenhuma conhecida

## Decisões
- data: 2026-12-04
  decisão: provisionar somente a base local e registrar o handoff externo sem atribuir identidade empresarial
  motivo: organização GitHub e empresa não estão identificadas; Jira dispensado por decisão da direção
  responsável: Codex

## Handoff
- como_retomar: ler este arquivo e TRACKING.md; confirmar identidade e vínculos antes de iniciar execução de produto
- arquivos_importantes: README.md; docs/contracts/HANDOFF-EXTERNO.md
- comandos_de_validação: git status --short; git remote -v
- pendências: empresa, escopo, owner técnico, organização/repo GitHub e remote
- divergências_entre_fontes: nenhuma consultada
