# Revisão de autorização do chat interno · 2026-12-14

## Escopo

Leitura focal de `backend/src/internal-chat.ts`: participantes, leitura paginada e envio de mensagens; consulta a contrato e testes existentes em `backend/test/internal-chat.test.ts` e `docs/contracts/LOCAL-INTERNAL-CHAT.md`.

## Resultado

Não encontrei bypass neste recorte. Todas as rotas autenticam e exigem `conv.chat`. O participante precisa pertencer ao mesmo tenant, estar ativo, ter perfil ativo e possuir o grant; as respostas não distinguem entre usuário inexistente, externo ao tenant, inativo ou sem grant. Cada consulta de mensagem filtra a thread pelo par canônico e tenant. Não existe leitura administrativa de conversa de terceiros. Testes existentes cobrem isolamento/RLS, par elegível, paginação, cursor de outro par, idempotência e minimização de auditoria.

A leitura encontrou somente um comentário de código ambíguo: descrevia a marca do cursor como proteção contra adulteração sem ressalvar que ela é pública. O contrato já esclarecia que a marca é um checksum público, não uma MAC, e que autorização não depende dela. O comentário foi alinhado ao contrato; sem mudança de comportamento.

## Limites

Revisão estática focal, sem testes novos ou execução de testes. Não cobre integrações de notificação, retenção, exclusão ou demais rotas de usuários. A revisão semântica global segue incompleta (`semantic_authorization_reviewed:false`).
