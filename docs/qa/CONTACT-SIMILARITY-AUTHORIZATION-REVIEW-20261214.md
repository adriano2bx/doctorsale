# Revisão focal · prévia de similaridade de contatos · 2026-12-14

## Escopo e método

Leitura estática de `POST /api/contacts/similar`, `findSimilarContacts`, `presentSimilarContacts`, `profileInput`, `validatePermissionGrant`, dos testes em `backend/test/contact-search.test.ts` e do contrato `docs/contracts/MVP-LOCAL-HTTP.md` §4. Nenhum código ou teste foi alterado/executado nesta revisão.

## Controles observados

- A rota exige sessão e `contact.write`. Os grants `contact.read` e `contact.write` são independentes no catálogo; o formulário de perfil aceita a lista fornecida sem dependência entre eles e a validação de delegação só limita os grants aos que o ator pode conceder. Portanto, um perfil write-only é tecnicamente possível.
- A consulta limita os candidatos por tenant e `contact_view`. CPF só entra no predicado/join quando foi fornecido e o ator possui `contact.sensitive.read`; e-mail coletivo não participa. Valores pesquisados não voltam no corpo.
- Sem `contact.read`, `presentSimilarContacts` omite ID, nome e telefone mascarado, mas continua retornando `reasons` para cada candidato. A quantidade e o motivo podem confirmar que existe registro semelhante visível ao ator. O contrato local documenta expressamente esse comportamento como “cadastro protegido”.
- Os testes existentes cobrem prévia com `contact.read`, com/sem `contact.sensitive.read` e isolamento de tenant; não há caso write-only que verifique a informação de existência/motivo.

## Classificação e pendência

Não encontrei bypass de tenant ou de `contact_view`, nem retorno dos valores comparados. Há, porém, uma divulgação deliberada e limitada da existência/tipo de semelhança a quem pode criar/editar contatos, mesmo sem permissão de leitura. Ela serve ao preflight de duplicidade e está descrita no contrato atual.

O comportamento merece uma decisão explícita de privacidade antes de encerrar a revisão global: REC/PROP §3.4 lista PRM-R5 (ocultar também contagens/totais em todos os lugares) como sugestão `➕`, não como requisito aprovado. A prévia pode ser avaliada contra essa proposta, mas não a converto em requisito nem classifico automaticamente o contrato como violação aprovada. Para liberar o caso, a decisão deve dizer se o indicador genérico é aceitável para perfil write-only ou se a rota/resultado deve exigir `contact.read`/ser indistinguível de ausência. A documentação de produto, contrato, UI e teste negativo precisam ficar coerentes com essa decisão.

Até essa decisão e a revisão das demais famílias, `semantic_authorization_reviewed:false` permanece correto e este recorte não libera primeiro cliente. Nenhuma alteração de produção, EasyPanel ou servidor.
