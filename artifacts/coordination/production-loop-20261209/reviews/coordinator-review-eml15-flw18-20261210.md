# Revisão do coordenador — EML-15 e FLW-18 · 2026-12-09

## EML-15 (`task_5bd2ae3c02b8` / `ctx_8c48e792c889`)

Entrega focal revisada contra o escopo delegatado: busca por assunto, endereço do remetente/destinatário e corpo textual; API preserva escopo da caixa própria, filtra antes do limite/contagens, escape literal de `%`, `_` e `\\`, limite de 200 caracteres, sem log do termo. `19/19` testes backend PostgreSQL focal, E2E de UI `12/12` em três execuções, regressão de layout/foco `12/12`, typecheck/build, manifestos local (33 arquivos) e raiz (41 entradas) verificados; screenshot mobile 390×844 inspecionada; hash do mockup íntegro. Aceite somente desta fatia.

**Gap normativo encontrado:** o escopo aprovado de MK-83 (REC seção de backlog MK-83) enumera assunto, remetente, texto, respostas, tags e contato. A implementação não pesquisa respostas, nome do contato nem nome de tags vinculadas. REC EML-15 está listado em §1.7, não §1.8 como a especificação inicial e o relatório do worker citam. A filtragem existente por `tagId` não equivale a busca textual do nome da tag. Não promover essa entrega focal a EML-15 completo. Follow-up `task_a34e8522922d` enfileirado após CONV-39; busca por contato exigirá `contact.read` e escopo da mesma organização, e a ausência de armazenamento local de respostas deve ser resolvida tecnicamente ou registrada como gate EML-09, sem provedor/envio real.

## FLW-18 (`task_e74fe0d72714` / `ctx_4759d96adae5`)

Fluxo focal revisado: migration 0045 fresh e upgrade 0044→0045; 27/27 focal em ambos, backend `496/496`, E2E `5/5`, typechecks/builds; manifestos local e raiz verificados; 3 capturas (incluindo mobile) inspecionadas; mockup SHA-256 `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de` preservado. Execução ocorre na mesma transação do fechamento de oportunidade ganha, com regra inativa por padrão, prévia/token de revisão, unicidade por regra/oportunidade, eventos e sem efeitos externos. Aceite focal do comportamento, não do módulo Flows inteiro. Limites de retroatividade e escopo adicional registrados no relatório do worker.

**Achado de segurança para correção antes de produção:** migration 0045 dá `INSERT, UPDATE` de tabela inteira em `flow_automation_rules` e `INSERT` de tabela inteira em `flow_automation_executions`. Isso permite ao papel `doctorsale_app` alterar/criar colunas de identidade, origem e tipos fora dos caminhos da API. A API usa somente `organization_id`, `source_definition_id`, `target_definition_id`, `created_by_user_id` no insert; `target_definition_id` e `active` no update; e os campos de resultado conhecidos no insert de execuções. Criada task `task_ff259eeace41`, dependente do follow-up EML e após as migrations 0046/0047, para revogar grants amplos e conceder privilégios por coluna em migration append-only 0048, com prova direta no papel runtime. Portanto FLW-18 não está pronto para produção até essa correção e sua validação.

## Ordem de continuidade

- CONV-39 (`task_79266428007c`) está ativa, migration 0046, após FLW-18 e EML-15 iniciais.
- Completar MK-83 EML (`task_a34e8522922d`) depende de CONV-39 e reserva 0047.
- Endurecer grants FLW (`task_ff259eeace41`) depende do EML follow-up e reserva 0048.
- Nenhuma das entregas foi commitada, publicada ou aplicada ao runtime/volume principal. Produção global permanece parcial.
