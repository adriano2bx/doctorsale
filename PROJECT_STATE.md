# Estado do Projeto — DoctorSale

> Jira está dispensado por decisão da direção. GitHub, Orca, este estado e o catálogo são as fontes a reconciliar.

## Identificação
- project_id: doctorsale
- company_id: pendente de confirmação
- nome: DoctorSale
- tipo: product
- repositório: https://github.com/adriano2bx/doctorsale
- caminho_local: /media/adriano/Projetos/Doctorsale
- projeto_orca: repo:6e58f124-6b7f-4d3d-8e1d-987796a676c4
- projeto_jira: N/A — direção decidiu seguir sem Jira
- github: adriano2bx/doctorsale (private)
- responsável: Adriano Oliveira (direção); responsável técnico a designar
- criticidade: high
- última_atualização: 2026-12-04
- autor_da_atualização: Codex

## Briefing
- objetivo: plataforma de vendas e atendimento para clínicas/hospitais e empresas B2C/B2B
- usuários: agentes de atendimento, supervisores, administradores, profissionais e clientes finais, conforme módulos do produto
- problema: unificar atendimento omnichannel, contatos, vendas, agenda, requisições, flows e apoio de IA; validar detalhes de produto nos documentos normativos
- escopo_atual: documentação funcional, mockup v2.6.1, configuração, permissionamento e base de projeto
- fora_do_escopo: stack, arquitetura executável, APIs, integrações reais, modelo de dados, deploy e publicação; aguardam plano/decisões técnicas
- restrições: diferenciar Saúde e Negócios; preservar estados de aprovado, proposta, divergência e pendência nos documentos; minimizar dados e proteger informação de saúde; não usar dados reais em fixtures/logs/prompts

## Estado verificado
- status: WAITING
- confiança_do_status: high para identidade e artefatos importados; medium para fronteira de continuidade com o protótipo anterior
- último_marco_confirmado: repositório privado criado e baseline enviado; mockup v2.6.1 e dois documentos funcionais importados byte a byte
- evidência: commit inicial 835cdb1; `docs/references/manifest.json`; Orca repo `6e58f124-6b7f-4d3d-8e1d-987796a676c4`
- branch: main
- commit: dd945eba96b2763d036958f73ebe19c91943cea3 (documentação funcional e mockup importados)
- pull_request: nenhum
- última_validação: SHA-256 das cópias confere com as três origens; GitHub main aponta para dd945eba96b2763d036958f73ebe19c91943cea3; Orca read-back reconhece origin em adriano2bx/doctorsale

## Estrutura de diretórios
- padrão: /home/adriano/portfolio/PROJECT_DIRECTORY_STANDARD.md
- mapa_canônico: README.md, AGENTS.md, PROJECT_STATE.md, TRACKING.md, docs/product/, docs/references/, docs/contracts/
- exceções_e_motivo: nenhum
- auditoria_de_caminhos_e_referências: inicial; documentação e mockup, sem implementação
- migração_status: N/A

## Próxima ação
- ação: definir empresa/owner técnico e aprovar plano de produto/arquitetura antes de iniciar implementação; reconciliar o protótipo predecessor
- responsável: Adriano Oliveira (direção)
- dependências: definição de empresa, owner técnico, limites MVP e decisões de arquitetura/privacidade
- prazo: não definido
- critério_de_conclusão: plano técnico aprovado, dependências externas identificadas, critérios de aceite e próximo responsável registrados

## Riscos e bloqueios
- risco: início de implementação sem arquitetura, fontes de verdade, contratos de integração ou owner técnico
- impacto: alto
- probabilidade: média
- mitigação: manter WAITING; converter decisões documentadas em plano técnico, preservando divergências e pendências; realizar threat modeling para dados de saúde
- dono: direção e futuro responsável técnico

## Execução Orca
- runs: nenhum
- tasks: nenhuma
- dispatches: nenhum
- execuções_ativas: nenhuma conhecida

## Decisões
- data: 2026-12-04
  decisão: GitHub privado em adriano2bx; Jira N/A por decisão da direção; usar padrão de diretório do portfólio, pois não há repositório-template no GitHub dessa conta
  motivo: identidade de conta foi confirmada pelo usuário; a conta não lista templates; existe documentação funcional específica fornecida para DoctorSale
  responsável: direção / Codex
- data: 2026-12-04
  decisão: manter o diretório anterior Doctorbot Omnichannel intacto como predecessor até reconciliar/migrar sua documentação e seu estado
  motivo: o inventário identifica DoctorSale como nome atual e Doctorbot Omnichannel como nome anterior do mockup; não alterar a pasta anterior com arquivos locais não versionados
  responsável: Codex

## Melhorias propostas
- prioridade: alta
- melhoria: definir arquitetura e limites de dados/tenancy, segurança e privacidade para Saúde e Negócios
- motivo: os documentos funcionais incluem dados pessoais e de saúde, múltiplos canais, integrações e permissões contextuais
- critério_de_aceite: decisões revisadas pelo responsável técnico e negócio antes de desenvolvimento

## Handoff
- como_retomar: ler AGENTS.md, TRACKING.md e a documentação indicada no README; reconciliar GitHub/Orca e predecessores antes de delegar
- arquivos_importantes: docs/product/recursos-e-configuracoes.md; docs/product/proposta-configuracoes-e-permissoes.md; docs/references/DoctorSale_v2.6.1.html; docs/references/manifest.json
- comandos_de_validação: git status --short --branch; git remote -v; sha256sum -c docs/references/SHA256SUMS
- pendências: empresa, owner técnico, MVP e arquitetura; reconciliação do protótipo predecessor
- divergências_entre_fontes: propostas e dúvidas permanecem identificadas nos documentos originais; nenhum conteúdo foi reescrito como decisão
