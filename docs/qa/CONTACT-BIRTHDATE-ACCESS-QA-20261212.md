# Controle de acesso à data de nascimento — 2026-12-12

## Resultado

Correção focal concluída localmente. A data de nascimento agora usa a permissão existente `contact.sensitive.read`, conforme decisão técnica D-23 e salvaguarda do PRM-R10. Os rótulos CTT-08 em REC/PROP permanecem inalterados.

## Mudanças

- API de card retorna `birthDate: null` para perfil sem acesso sensível; histórico de alterações filtra o campo para o mesmo perfil.
- Criação e edição recusam data de nascimento sem `contact.sensitive.read`.
- Interfaces de novo cadastro, edição e visualização exibem o estado restrito e não reenviam ou limpam o valor ao salvar outros campos.
- Catálogo da permissão explicita nascimento em seu rótulo de interface.
- Dados previamente cadastrados permanecem intactos; não houve migration.

## Verificação

- Backend focal `contact-search.test.ts`: 2/2 passou (criação/edição recusadas e campo removido da projeção de histórico sem permissão).
- Backend typecheck: passou em Node 26.7.0 após a alteração da projeção e do rótulo.
- Compose focal novo, projeto/volumes/porta exclusivos: API e web saudáveis; E2E `sensitive-hidden.test.mjs` 5/5 passou, incluindo corpo do card e histórico sem a data para Supervisão. Containers, redes e volumes desse projeto foram removidos pelo escopo exato e a verificação de ausência terminou com código 0.
- Verificação completa final em stack Compose descartável: db-checks 75/75; E2E 82 pass, 0 fail, 2 skips; UI CONV-39 7/7; UI BL-01 1/1; persistência 1/1; readiness 503/200; scan de logs 0. Incluiu o E2E `sensitive-hidden` atualizado. Evidência `artifacts/qa/20261213T011925Z/`; hashes verificados.
- Uma execução anterior foi interrompida no restart; tentativas seguintes localizaram colisões de fixtures por similaridade de nomes. As fixtures receberam prefixos sintéticos únicos, e a execução completa limpa passou. Todos os containers, redes e volumes das tentativas foram removidos pelos respectivos nomes exatos.

## Escopo e limitações

Somente ambiente local de QA com dados sintéticos. Nenhum acesso ao servidor, deploy, publicação ou serviço preexistente. A verificação focal não fecha a revisão integral de PRM-R10, que continua parcial para documentos, valores/margens e módulos restantes.
