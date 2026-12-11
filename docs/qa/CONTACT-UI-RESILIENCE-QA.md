# QA · resiliência de Contatos e Empresas

Data: 2026-12-07  
Auditoria base: Task `task_286bcae03638` / Dispatch `ctx_045284a6453d`  
Correções: Task `task_794dd39cdfcf` / Dispatch `ctx_123e66eca6e0`

## Correções

- Listas de qualificação indisponíveis agora mostram erro e tentativa novamente; criação fica indisponível com motivo visível.
- Abertura de contato trata erros, mostra carregamento e descarta respostas antigas quando há cliques concorrentes.
- Falha ao carregar empresas impede vínculo/criação inline e mostra tentativa novamente.
- Falha de recarga da lista após gravação não contradiz o sucesso já confirmado pelo servidor.
- Listas e históricos distinguem carregamento, erro e vazio.
- Falha ao carregar catálogo de tags permite nova tentativa.
- Cancelar/reabrir edição restaura valores persistidos; CPF digitado é limpo após salvar e só volta a ser enviado após nova entrada explícita.
- Texto de erro e rótulos atingem contraste AA nas combinações verificadas; tokens CSS usados foram definidos.
- Busca com menos de três caracteres recebe orientação acessível; seleção de itens tem `aria-current`; erro ao remover selo fica junto à ação.

## Evidência

- Build/typecheck de frontend passou.
- `tests/e2e/contact-ui-resilience.test.mjs`: 10/10 em Chrome headless, com fixtures sintéticas e interceptação local de `/api/*`.
- Cobertura inclui falhas das listas, erro e corrida ao abrir cadastro, estados de histórico, retry de tags, CPF e reset do formulário, dica de busca, sucesso de empresa com falha de recarga e bloqueio de criação inline sem lista carregada.
- Sem backend, banco, Compose, dados reais ou integrações externas nesta rodada.

## Revisão visual

Revisão read-only em Chrome headless, 1440×900 e 390×844, concluída em `artifacts/qa/2026-12-07-contact-ui-visual/RELATORIO.md` (22 capturas, 9 inspecionadas visualmente). Nenhum overflow horizontal ou regressão visual foi observado; contraste dos tokens foi calculado e o hash do HTML permaneceu igual ao manifesto. O relatório limita o aceite às telas observadas e registra 4 erros 404 de rotas não mockadas nos fixtures, sem exceções JS. A mudança global de `--muted` não apresentou regressão.

Foi identificado um defeito de cópia de baixa prioridade: mensagem do servidor e orientação fixa apareciam concatenadas no banner de erro das listas. A correção em `frontend/src/Contatos.tsx` separa os textos em parágrafos. A revisão do diff confirmou que o aviso só é removido quando a nova tentativa carrega as listas com sucesso, mantendo a razão para o botão desabilitado enquanto isso. O teste focal agora verifica as duas frases, a separação visível e a reativação do cadastro após sucesso. Build/typecheck e os 10 testes focais passaram em três execuções consecutivas (Task `task_4e1b031d4b7b`, Dispatch `ctx_dd3122e49b25`).

O alinhamento de botões e a colocação do cartão no mobile permanecem observações/decisões de produto, sem alteração inferida. A divergência estrutural D1–D3 para o mockup também permanece registrada.

O HTML de referência continua imutável. O relatório visual não inspecionou diretamente todos os estados (notadamente Empresas vazio/erro em desktop, ver limites do relatório); essas telas tiveram espera de texto e métricas automatizadas.

Os testes não foram executados contra o build anterior; portanto, não há comparação automatizada pré/pós. Os E2E HTTP não fizeram parte desta rodada.
