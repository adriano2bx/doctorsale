# QA local — respostas rápidas pessoais (CONV-25)

**Data:** 2026-12-07 (America/Sao_Paulo)  
**Escopo:** criar, listar, editar e excluir resposta pessoal; isolamento por dono e organização; negação server-side sem `conv.message`; inserir no rascunho sem envio automático.  
**Ambiente:** PostgreSQL 16 descartável em tmpfs, migrations 0001–0016, seed sintético, API e Vite em portas isoladas, Chrome headless. Compose principal não foi conectado, migrado, reiniciado ou alterado.

## Resultado

- Backend build e frontend typecheck/build passaram. Unitários backend: **17/17**.
- Migrations 0001–0016 aplicadas do zero e seed sintético concluído.
- Suíte focal de contatos, similaridade, status, jornada e respostas pessoais: **22/22 E2Es** aprovados em banco limpo.
- E2E cobre criação, nomes duplicados sem diferença de caixa, validação, atualização, exclusão, isolamento usuário/tenant e resposta `403` sem `conv.message`; tentativas de editar/excluir dados alheios retornam `404`.
- Revisão visual em Chrome headless: 1600×1000 e 760×900. Janela e controles permaneceram legíveis; criar e inserir preencheram o rascunho, sem envio. Nenhuma exceção JavaScript. Capturas e hashes em `artifacts/qa/2026-12-07-conv25-visual/manifest.md`.
- Audit log registra apenas ação e ID do objeto; não inclui nome nem conteúdo da resposta.

## Limites preservados

- Cada item pertence a `owner_user_id` e `organization_id`; o servidor filtra ambos em todas as rotas. A tabela tem RLS por tenant e índices por dono.
- A promoção de uma resposta pessoal para resposta da empresa permanece **proposta** e não foi implementada. Respostas da empresa filtradas por fila, busca/atalho `/` e interpolação de `{nome}`/`{protocolo}` do CONV-24 seguem fora desta fatia; o botão do bookmark permite inserir o texto pessoal sem enviar. Tokens permanecem texto literal para revisão manual enquanto a semântica de protocolo não estiver definida no runtime local.
- A primeira execução conjunta sobre DB reutilizado encontrou fixtures residuais em testes legados (contagem fixa de opções e telefones sintéticos repetidos). A rodada limpa de 22 E2Es passou. Isso confirma fragilidade ao reusar estado entre rodadas; o runner principal, que reinicia/migra o Compose, não foi executado.
- Não foram usados dados reais, conexões externas, credenciais de provedores, deploy ou publicação.
