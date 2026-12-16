# Gravações de contatos · principal atualizado e escopo · 2026-12-16

## Escopo

Criação e edição de contatos, atribuição de gerente de contas, resposta de cartão após gravação, detecção de duplicidade e o pre-handler comum a rotas com ID de contato/empresa em `backend/src/app.ts`.

## Correção

`lockAndVerifyContactWrite()` agora devolve o principal completo recarregado sob lock: perfil atual, grants, visão de contato e escopos de canal/fila. As gravações usam esse estado para validar gerente, empresa profissional, fila preferencial, contato semelhante e montar o cartão de resposta; `contact.sensitive.read` é revalidado antes dos campos sensíveis. A lista de filas preferenciais também consulta canais/filas pelo escopo atual.

A resposta de duplicidade só inclui nome/ID se o acesso atual tem `contact.read` e o registro está dentro do `contact_view` atual. A correspondência por CPF só é consultada se o grant atual `contact.sensitive.read` existir. O pre-handler de IDs também verifica existência usando a visão atual e deixa a autorização específica da rota para o handler.

## Evidência e limites

Revisão estática e `git diff --check`; nenhum teste local foi adicionado ou executado. O CI do commit anterior `8e1f7a9` passou (push/PR 5/5); o CI do novo candidato, que inclui a lista de filas e a gravação profissional com o principal atualizado, ainda precisa rodar. A suíte existente não demonstra especificamente corrida entre revogação e leitura/gravação. Este recorte não cobre busca, importação/exportação, demais históricos nem os 262 handlers integralmente.

Dados de saúde continuam protegidos pelo grant e organização existentes; não houve alteração de permissões ou requisitos. Sem merge, deploy ou mudança remota. `semantic_authorization_reviewed:false` permanece.
