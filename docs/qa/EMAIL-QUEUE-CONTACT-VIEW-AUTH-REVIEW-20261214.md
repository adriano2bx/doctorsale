# Busca de e-mail e visão de contatos · revisão focal · 2026-12-14

## Achado e correção

A busca local de Meus E-mails (`backend/src/email-queue.ts`) permitia pesquisar pelo nome de um contato quando o perfil tinha `contact.read`, sem aplicar `contact_view`. A resposta não devolvia o nome diretamente, mas revelava o item da caixa associado ao contato e alterava contagens para uma pessoa fora da visão do usuário.

A subconsulta por nome agora reutiliza `contactVisibilitySql`, com tenant e ator da requisição, nos resultados e nas contagens. Os campos próprios do e-mail continuam pesquisáveis sob a regra de ownership da caixa; a correspondência adicional pelo nome só ocorre para contato dentro da visão efetiva. A ambiguidade de endereços continua sem correspondência por nome.

## Verificação e limites

- Typecheck e compilação TypeScript para diretório temporário passaram; três asserções diretas verificaram a cláusula para `none`, `all` e `mine`.
- O runner do teste de integração `email-queue.test.ts` no Node 20 do host terminou com `SIGSEGV` antes de iniciar os subtestes, limitação já observada no ambiente local. O teste foi ampliado para cobrir perfil `mine`, ocultação de resultado/contagem e visibilidade após mudança de gerente. CI oficial do PR #1, run `49437726902`, executou o backend completo com Node 22/PostgreSQL 16: 991/991, 0 falhas e 0 skips; os cinco jobs passaram.
- Nenhum dado real, provedor de e-mail, servidor ou serviço externo foi utilizado. A caixa é local e a integração real de e-mail continua GATED por BL-10. Esta correção focal não encerra PRM-R4 nem a revisão semântica global.
