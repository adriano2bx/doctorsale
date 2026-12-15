# Revisão estática de autorização de leitura de conversas · 2026-12-15

## Escopo

Leitura dos handlers `GET /api/conversations` e `GET /api/conversations/:id` em `backend/src/app.ts`, do helper `visibility()` e das consultas de tags, mensagens, citação, requisição, origem de Flow e pendência. Nenhum endpoint, permissão, dado ou configuração foi alterado; não foram executados testes nesta revisão.

## Controles observados

- Ambos exigem sessão e `conv.view`; lista e detalhe usam o filtro central de canal, fila, nível `conversationView` e ocultação por transferência. O detalhe consulta primeiro a conversa com tenant e visibilidade; só então carrega mensagens e seus vínculos pela mesma conversa.
- Telefones são mascarados. A lista limita a 100 itens; detalhe limita mensagens a 200 ou a uma janela ancorada, rejeitando alvo ausente/de outra conversa com 404 genérico.
- A origem do Flow usa helper específico de visibilidade. O bloco de pendência recebe o ator e a linha de comentário registra que só aparece a quem já vê a conversa.
- O SQL de tags filtra tipo `conversation` e organização da tag; a leitura de citação restringe a mensagem citada à conversa atual.

## Limites e conclusão

Não encontrei bypass evidente nesta fatia estática. Ela não prova a autorização semântica de cada campo, a matriz completa por perfil, tenant, estado e requisito, nem substitui regressão automatizada ou teste independente. O corpo e o conteúdo das mensagens continuam acessíveis a quem tem `conv.view` e visibilidade da conversa; a política de dados permitidos em mensagens precisa ser validada para o contexto do cliente.

A revisão global dos 260 registros de rota permanece incompleta (`semantic_authorization_reviewed:false`). Nenhuma sugestão de permissão foi promovida. Primeiro cliente continua **NÃO LIBERADO**. Servidor, EasyPanel, DNS, banco, credenciais e serviços existentes permaneceram intocados.
