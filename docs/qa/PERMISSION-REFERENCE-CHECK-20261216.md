# Referências do catálogo de permissões · 2026-12-16

## Resultado do checker

No HEAD `2991043b69196d12d3f73d716f038ee7775199e0`, foi executado:

```sh
node scripts/check-permission-references.mjs
```

Saída:

```json
{"event":"permission_reference_check","declared":71,"explicitly_unavailable":15,"generally_grantable":55,"master_only":1,"master_only_keys":["products.delete"],"unavailable_without_backend_reference":["dsp.approve_volume"],"unexpected_missing_backend_reference":[],"unavailable_with_backend_reference":["conv.chat","products.discount.approve","lst.edit","dsp.pause","dsp.end","dsp.report","dsp.recipients.view","flow.view_global","flow.edit","flow.assign","flow.move","flow.close","flow.task.assign","flow.value.view"],"unexpected_unavailable_references":[],"source_files":46,"semantic_authorization_reviewed":false}
```

SHA-256 das fontes consultadas:

- `backend/src/permissions.ts`: `dde84d4c64a6efd4dcbccbcf7833dc929583addea397182388ff056c4a326207`
- `scripts/check-permission-references.mjs`: `45bc06be34aa48c093606bbeb2971e842ddbf4560de680274f564ffa6b795602`

## Interpretação e limites

- O catálogo atual tem 71 chaves: 55 geralmente concedíveis, 15 explicitamente indisponíveis e uma Master-only (`products.delete`). `dsp.approve_volume` permanece sem referência de backend.
- As referências às 14 chaves indisponíveis encontradas no backend estão na allowlist intencional de ações ainda bloqueadas. Nenhuma referência faltante inesperada foi encontrada pelo checker.
- O script é heurístico: verifica presença literal de strings e fixa `semantic_authorization_reviewed:false`. Não prova que cada rota escolhe a chave certa, que todos os campos/estados/tenants/perfis/caminhos concorrentes estão protegidos ou que a matriz corresponde a cada requisito.
- A medição corrige a fotografia de 70/54 publicada antes da última chave adicionada. Não muda classificação REC/PROP, não habilita permissões indisponíveis e não fecha BL-01 nem libera o primeiro cliente.
- Não foram alterados código, permissões ou testes; a execução foi somente leitura. Nenhum servidor, EasyPanel, DNS, banco, volume ou serviço foi acessado ou alterado.
