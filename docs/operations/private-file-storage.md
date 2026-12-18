# Storage privado e varredura de arquivos

## Estado

A decisão técnica T-05 exige storage privado compatível com S3, HTTPS, criptografia em trânsito/repouso e antimalware. `backend/src/private-file-services.ts` fornece componentes iniciais com AWS Signature Version 4 e protocolo ClamAV `INSTREAM`. A API de Produtos usa esses adapters quando configurados; no runtime `production`, operações de bytes falham fechado sem ambos. O filesystem local permanece somente para ambiente `development`/QA sintético.

**Não está pronto para dados reais.** Em 2026-12-13, protocolo SigV4 PUT/GET/DELETE, ClamAV `INSTREAM`, bloqueio de EICAR, fila/outbox e sweeper foram exercitados contra Garage, ClamAV e PostgreSQL descartáveis. Evidência: `docs/qa/PRIVATE-STORAGE-ANTIMALWARE-QA-20261213.md`. Esse ensaio reduz o risco do adapter; não valida fornecedor comercial, EasyPanel, TLS/proxy externo, localização/residência, contrato, criptografia efetiva do provedor, retenção ou operação sob carga real. Nenhum provedor/contrato foi escolhido nem conectado. Não colocar credenciais neste repositório.

## Configuração da API

Valores não secretos:

```text
FILE_STORAGE_ENDPOINT=https://<endpoint-do-provedor>
FILE_STORAGE_BUCKET=<bucket-privado>
FILE_STORAGE_REGION=<região-do-provedor>
CLAMAV_HOST=<hostname-interno>
CLAMAV_PORT=3310
CLAMAV_TIMEOUT_MS=30000
CLAMAV_MAX_BYTES=20971520
```

Credenciais ficam em arquivos montados como secrets, referenciados por:

```text
FILE_STORAGE_ACCESS_KEY_FILE=/run/secrets/file_storage_access_key
FILE_STORAGE_SECRET_KEY_FILE=/run/secrets/file_storage_secret_key
```

Se qualquer variável de storage for informada, todas são obrigatórias. Para permitir upload em produção, storage e scanner precisam estar simultaneamente configurados e válidos. Endpoint sem HTTPS só é aceito em loopback e em `development`. Credenciais são lidas de arquivo e não são logadas. A API nunca configura ACL pública. O bucket deve negar acesso público, restringir credenciais ao prefixo/bucket necessário e manter criptografia em repouso habilitada no provedor.

`clamd` deve ficar em rede privada, sem porta publicada; a API transmite os bytes por `INSTREAM` e só prossegue após resposta explícita `stream: OK`. Infecção, indisponibilidade, limite de stream ou timeout bloqueiam o upload. Tamanho máximo deve ser coerente com `CLAMAV_MAX_BYTES`, `StreamMaxLength` do daemon e o limite HTTP da API.

O adapter limita a resposta do daemon a 1 KiB e encerra a conexão se o limite for excedido antes do terminador NUL esperado. Essa proteção foi exercitada por servidor TCP sintético local; não valida comportamento de um fornecedor ou daemon no ambiente de produção.

## Limites conhecidos e próximo trabalho

- Exclusão de objetos usa `private_object_deletion_queue` (migration 0070) e worker com retry exponencial; a aplicação só reivindica chaves enfileiradas por função `SECURITY DEFINER`, sem acesso SQL direto de leitura/alteração da fila. As funções, retries, reclaim e sweeper passaram em PostgreSQL descartável (relatório acima). Ainda faltam configuração e execução observável no ambiente alvo, alertas de fila acumulada e política operacional antes do uso real.
- Não há adapter para assinatura temporária de download; conteúdo continua passando pela API autenticada.
- CTT-22 agora tem migration 0071, catálogo de tipos por organização, metadados tenant-scoped para contato/empresa, validade, UI e proteção por `contact.sensitive.read`; migrations/integração local e uploads via proxy foram verificados (relatórios CTT-22 e verificação integrada). OCR continua `not_configured` e os avisos de vencimento são apenas visuais, sem agendamento. Não enviar arquivos a processador OCR antes de decisão de privacidade e autorização.
- Percentual/OCR não é calculado. Nenhum conteúdo será enviado a provedor de OCR até decisão de privacidade e autorização.
- O teste D-07 de carga em `docs/qa/D07-LOCAL-LOAD-QA-20261213.md` avaliou buscas de contatos no PostgreSQL; não é teste de upload/descarga ou carga do storage. Não há seleção/contrato de provedor, configuração do EasyPanel, auditoria de acesso ao bucket nem política aprovada de retenção. Registros locais legados têm `storage_backend=local` e não são lidos/removidos pelo runtime `production`; um rollout com dados existentes exige inventário e migração verificada para o bucket antes de expor a aplicação.

## Referências técnicas

- [AWS S3 · SigV4 para cabeçalho Authorization](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sig-v4-header-based-auth.html)
- [ClamAV · protocolo clamd](https://docs.clamav.net/manual/Usage/ClamdProtocol.html)
