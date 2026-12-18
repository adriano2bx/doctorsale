# Revisão focal · worker de exclusão de objetos privados · 2026-12-14

## Escopo e método

Leitura estática de `backend/src/private-object-deletion-worker.ts`, integração em `app.ts`, adapter `private-file-services.ts`, migrations `0070`–`0072` e QA local de storage. Nenhum objeto real foi acessado ou apagado; nenhum teste ou worker foi executado nesta revisão.

## Controles observados

- O worker só é instanciado quando há object store configurado; percorre itens explicitamente enfileirados, sem listar conteúdo do bucket. Cada ciclo processa no máximo 10 jobs; timer é `unref()` e o fechamento espera o trabalho atual terminar.
- A fila impõe chave opaca de 32 hexadecimais, RLS por organização e INSERT para o runtime. O runtime não tem SELECT/UPDATE/DELETE direto; funções `SECURITY DEFINER` com `search_path` fixo fazem claim com `FOR UPDATE SKIP LOCKED`, completion, retry e sweep.
- `claim` concede lease de 2 minutos; retry libera o claim e usa backoff limitado a uma hora com código de erro sanitizado. Uma falha após apagar o objeto e antes de completar pode repetir o DELETE, que é compatível com a operação idempotente do adapter. Falha no retry deixa o lease expirar para recuperação posterior.
- A evidência `PRIVATE-STORAGE-ANTIMALWARE-QA-20261213.md` já reporta fila/RLS/funções, retry/reclaim e um job consumido pelo worker contra Garage sintético. Isso não foi reexecutado nesta leitura.

## Limites operacionais

O worker executa no processo da API e usa o pool do runtime; não é um serviço separado. A revisão não prova limites/alertas de fila, idade máxima, retenção ou operação de múltiplas instâncias em hosting contratado. Há erro sanitizado em log, mas não foi comprovado painel/alerta ou runbook do provedor. Storage comercial, restore e aceite com dados reais seguem fora desta evidência.

## Conclusão

Não identifiquei bypass de tenant ou acesso arbitrário a objetos no fluxo de autorização observado. O desenho depende das funções estreitas do banco e da imprevisibilidade das chaves. Observabilidade operacional e validação do storage de produção continuam abertas; não declarar PRD-05 pronto para cliente por causa desta revisão focal. Nenhuma mudança de runtime, dado ou servidor foi feita.
