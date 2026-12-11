# CTT-13 · Foto do contato — auditoria read-only e recomendação técnica

**Data de referência:** 2026-12-09 (arquivo nomeado para 2026-12-10 pelo pedido)
**Tarefa:** `task_711119d77d35` · Dispatch `ctx_2f9766cfba9d` · Worker Claude Haiku 5.5
**Repositório:** `/media/adriano/Projetos/Doctorsale` · HEAD `df75e95` (`main`)
**Estado:** recomendação revisável. Não é aceite, não é requisito local aprovado e não altera o status de CTT-13 nas fontes.

Rótulos usados neste relatório:
- **[FATO]**: verificado em arquivo, linha ou leitura direta.
- **[RECOMENDAÇÃO]**: proposta técnica do worker, para decisão do coordenador.
- **[GATE]**: condição que mantém a funcionalidade fora de produção ou exige decisão de direção/operação.

---

## 0. Resumo

1. **[FATO]** CTT-13 está **Validado** na fonte (`docs/product/recursos-e-configuracoes.md:148` e `:786-790`). O runtime não tem foto de contato: não há coluna, rota, UI de upload nem leitura de imagem. O mapa de gaps registra "AUSENTE" (`docs/qa/PRODUCTION-READINESS-GAP-MAP.md:130`).
2. **[FATO]** O que existe é só a inicial do nome, em `frontend/src/Contatos.tsx:40-44` (card/lista em `:115`, drawer em `:511`).
3. **[FATO]** Existe base reaproveitável em PRD-05 (arquivos de produtos, `backend/src/products.ts`). Ela não está aceita (`PROJECT_STATE.md:416`) e tem lacunas que não podem ser herdadas sem correção: não remove metadados EXIF, guarda o nome original do arquivo e não tem limite de dimensões.
4. **[RECOMENDAÇÃO]** Upload manual local com tabela 1:1 `contact_photos` (migration **0049**, depois das reservas 0047 condicional e 0048), permissões já existentes (`contact.read` para ler, `contact.write` para trocar/remover), armazenamento privado em subdiretório dedicado, limite proposto de 2 MiB e 2048 px por lado, PNG/JPEG/WebP por assinatura e cabeçalho, remoção de metadados sem nova dependência, leitura por rota autenticada e renderização por `data:` (compatível com a CSP atual). Nenhuma dependência nova é necessária para essa versão.
5. **[FATO]** WhatsApp e Instagram não têm nenhuma automação no runtime. Os quatro provedores de canal estão `not_configured`, sem credenciais (`backend/src/channels.ts:11-16`). Foto de perfil de canal é **integração real**, separada, e **continua bloqueada** (seção 8).
6. **[GATE]** Produção permanece bloqueada: antimalware, backup e volume real, retenção e limpeza de órfãos, decisão de sensibilidade em Saúde e base LGPD, e integração oficial. CTT-13 não deve ser apresentado como concluído.

---

## 1. Escopo e método

- **Lido:** `PROJECT_STATE.md`, `TRACKING.md`, `AGENTS.md`, REC CTT-13/CTT-12/MK-33/PRD-05 (`docs/product/recursos-e-configuracoes.md`), PROP de permissões e princípios PRM (`docs/product/proposta-configuracoes-e-permissoes.md:121-131`), `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md`, `backend/src/app.ts`, `backend/src/products.ts`, `backend/src/config.ts`, `backend/src/permissions.ts`, `backend/src/audit.ts`, `backend/src/channels.ts`, migrations `0001`, `0032` e as reservas de `0047`/`0048`, `backend/src/db-checks.ts`, `backend/test/products-files.test.ts`, `frontend/src/Contatos.tsx`, `frontend/src/Products.tsx`, `frontend/src/styles.css`, `frontend/nginx.conf`, `compose.yaml`, `.env.example`, `backend/Dockerfile`, `backend/package.json` e os lockfiles.
- **Mockup:** lido apenas para consulta. SHA-256 confirmado igual ao preservado (`beaf9f87…51de`). Não foi alterado.
- **Não feito:** nenhuma instalação, nenhum teste executado, nenhum container, nenhuma rede externa, nenhum upload real, nenhuma migração aplicada, nenhuma alteração de código, fonte, permissão, catálogo, banco ou manifesto.
- **Único arquivo criado:** este relatório.

---

## 2. Fatos do estado atual

| # | Fato | Referência |
|---|---|---|
| F1 | CTT-13 "Foto do contato" está Validado. Câmera para enviar imagem; sem foto, iniciais; uso automático da foto de WhatsApp/Instagram "quando o canal e a privacidade do contato permitirem". | `docs/product/recursos-e-configuracoes.md:148`, `:786-790` |
| F2 | MK-33 trata da indicação de **canal validado** (selo Telegram, CTT-12). Não é sobre foto. CTT-13 depende indiretamente dessa validação para foto de canal. | `docs/product/recursos-e-configuracoes.md:1395` |
| F3 | PRD-05 (arquivos de itens) está Validado; a decisão local autoriza só arquivos sintéticos em volume privado, nome aleatório, leitura autenticada, `products.files.manage`, validação de extensão e MIME detectado, limite de 20 MiB. Uso real bloqueado por antimalware, retenção, backup e storage de produção. | `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md:14`, `:32` |
| F4 | PRD-05 **não está aceito**: a migration `0032` cria `product_files`, mas faltam endpoints e UI, e o status é de não aceito. | `PROJECT_STATE.md:415-416` |
| F5 | O gap map marca CTT-13 como AUSENTE e liga a BL-07 (armazenamento) e BL-08 (foto de canal). | `docs/qa/PRODUCTION-READINESS-GAP-MAP.md:130`, `:530` |
| F6 | Nenhum campo de foto em `contacts` (`backend/migrations/0001_schema.sql:72-82`) nem em migrations posteriores que alterem `contacts`. Busca global por `foto/photo/avatar` no backend não retorna nada de contato. | `backend/migrations/0001_schema.sql:72-82`; busca em `backend/src` |
| F7 | `contact_sensitive` separa dados sensíveis em tabela própria, com FK composta a `contacts (id, organization_id)`. Padrão que serve de modelo. | `backend/migrations/0001_schema.sql:84-94` |
| F8 | Permissões de contato: `contact.read`, `contact.write`, `contact.sensitive.read`. | `backend/src/permissions.ts:9`, `:43-45` |
| F9 | `GET /api/contacts/:id` exige `contact.read` e chama `contactCard`, que filtra só por organização. Não aplica visibilidade por canal/fila. Auditoria de visualização só quando há `contact.sensitive.read`. | `backend/src/app.ts:1584-1595`; `:1141-1166` |
| F10 | `PATCH /api/contacts/:id` exige `contact.write`. Campos sensíveis exigem `contact.sensitive.read`. | `backend/src/app.ts:1738-1742` |
| F11 | Não há rota de exclusão de contato. Contatos não são removidos fisicamente no runtime atual. | busca em `backend/src/app.ts` sem `app.delete('/api/contacts…')` |
| F12 | O upload de produtos aceita `application/octet-stream` só nas rotas de produtos. O parser de 20 MiB é global, mas o hook restringe o tipo a `/api/products/<uuid>/files`. | `backend/src/app.ts:255`, `:286-287` |
| F13 | Corpo JSON padrão: 16 KB. | `backend/src/app.ts:252` |
| F14 | Validação atual de produtos: nome sem caminho, tamanho entre 1 byte e 20 MiB, extensão (`.pdf .png .jpg .jpeg .webp`), assinatura inicial (`%PDF-`, PNG, JPEG `FF D8 FF`, WebP `RIFF…WEBP`). **Não há** checagem de dimensões, de estrutura, nem remoção de metadados. | `backend/src/products.ts:15-38` |
| F15 | O arquivo de produto é gravado **sem alteração** (bytes originais, incluindo EXIF/GPS se houver) e o nome original é salvo em `original_name`. | `backend/src/products.ts:275-289` |
| F16 | Nome de arquivo no disco: 32 hex aleatórios (`randomUUID` sem hífens), validado por regex. Gravação com `wx` e modo `0600`. Diretório verificado com `realpath` e modo `0700`. | `backend/src/products.ts:40-43`, `:246-251`, `:277-280` |
| F17 | Remoção de arquivo de produto: renomeia para quarentena, apaga a linha e registra auditoria na mesma transação, e só então remove o arquivo. Em falha, reverte o rename. | `backend/src/products.ts:312-336` |
| F18 | Leitura de arquivo de produto: rota autenticada, `Content-Type` do banco, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, sem caminho físico na resposta. | `backend/src/products.ts:297-310` |
| F19 | Tabela `product_files`: RLS `tenant_isolation`, `CHECK` de tamanho ≤ 20 MiB, `stored_name` de 32 a 64 caracteres, `GRANT SELECT, INSERT, UPDATE, DELETE` ao `doctorsale_app`. | `backend/migrations/0032_products_services.sql:186-205` |
| F20 | Migrations existentes: a última é `0046_conv_close_in_queue.sql`. A versão mais alta é a usada pelo `buildApp`. | `backend/migrations/` (listagem); `backend/src/migrations.ts:23-27`; `backend/src/server.ts:13` |
| F21 | **Reservas:** CONV-39 = 0046 (já existe); EML MK-83 = **0047 "se necessária"**; FLW grants (hardening append-only) = **0048**. | `TRACKING.md:7`; `PROJECT_STATE.md:29` |
| F22 | Verificador de banco: lista fixa de 14 tabelas de tenant com RLS. Tabela nova precisa ser acrescentada para ser verificada. | `backend/src/db-checks.ts:33-34` |
| F23 | Nginx: `client_body` global de 32 KB (`client_max_body_size 32k`). A rota de produtos tem bloco próprio de 20 MB. `/api/` não tem limite próprio, então herda 32 KB. | `frontend/nginx.conf:17`, `:35-36`, `:48-50` |
| F24 | Nginx: `/api/` envia `Cache-Control: no-store`, `nosniff` e CSP. A CSP é `img-src 'self' data:`, sem `blob:`. | `frontend/nginx.conf:26`, `:41`, `:56`; bloco `/api/` em `:48-60` |
| F25 | Volume `product_files` em `compose.yaml` (nome por variável obrigatória `DOCTORSALE_PRODUCT_FILES_VOLUME`). Diretório `PRODUCT_FILES_DIR` padrão `/var/lib/doctorsale/product-files`. | `compose.yaml:82-87`, `:131-132`; `.env.example:7`; `backend/src/config.ts:14`, `:95`; `backend/Dockerfile:13` |
| F26 | Frontend de produtos: prévia com `fetch` + `FileReader.readAsDataURL`, para respeitar a CSP. | `frontend/src/Products.tsx:267-283` |
| F27 | Contatos: avatar de lista/cards (`ct-avatar`, 40 px) e drawer (`contact-drawer-photo`, 92 px, 64 px em tela estreita). Ambos só mostram iniciais. | `frontend/src/styles.css:396`, `:630`, `:664` |
| F28 | Teste unitário existente para arquivos de produtos: assinatura, nome-base, extensão vs. conteúdo, limite de 20 MiB, nome vazio. Não cobre dimensões, metadados nem contato. | `backend/test/products-files.test.ts:1-34` |
| F29 | Dependências de backend: só `fastify` e `pg`. Nenhum lockfile tem biblioteca de imagem (sharp, jimp, exif, multer, file-type etc.). | `backend/package.json`; lockfiles (busca sem resultado) |
| F30 | Provedores de canal (Meta Cloud, Gupshup, Z-API, Zernio) estão `not_configured`, sem credenciais, sem `configured`. | `backend/src/channels.ts:11-16` |
| F31 | Não há código de foto de perfil de canal. O único uso de "instagram" no backend é URL de empresa (`contact-companies.ts`). | busca em `backend/src` |
| F32 | Mockup (só referência visual): foto em `FileReader` e guardada em memória do cliente (`CT.d.foto`), sem persistência nem rota. Não é contrato. | `docs/references/DoctorSale_v2.6.1.html:1620`, `:1678`, `:1776` |
| F33 | Auditoria: `detail` aceita só chaves de uma lista fixa (`count`, `version`, `fields` etc.). Nome de arquivo, tamanho e nome de pessoa não cabem nela. | `backend/src/audit.ts:4-9`, `sanitizeDetail` e `audit` a seguir |
| F34 | Logs: serializadores e redação removem `body`, `headers`, `query`, `url`, `phone`, `email`, `cpf` e mensagens de erro. | `backend/src/app.ts:190-212` |
| F35 | `checkMutationOrigin` vale para todo método diferente de GET em `/api/` (inclui PUT/DELETE). | `backend/src/app.ts:282` (hook `onRequest`) |

---

## 3. Matriz requisito × manual × automação × runtime

| Requisito (fonte) | Status na fonte | Upload manual local | Automação WhatsApp/Instagram | O que o runtime já tem | Classificação |
|---|---|---|---|---|---|
| CTT-13: câmera para enviar imagem (`recursos…:787`) | Validado | **Ausente**: sem rota, coluna, UI | Não se aplica | Padrão de upload e armazenamento privado em `products.ts` (F14–F19), mas sem reuso para contato | Gap funcional; recomendação na seção 4 |
| CTT-13: iniciais quando não há foto (`:788`) | Validado | **Parcial**: iniciais existem (F27), sem lógica de foto ao lado | Não se aplica | `initialsOf` em `Contatos.tsx:40-44`. Com nome de uma palavra, mostra uma letra | Atendido no que existe; falta alternar com foto |
| CTT-13: foto de WhatsApp/Instagram "quando canal e privacidade permitirem" (`:789-790`) | Validado | Não se aplica | **Ausente**: providers `not_configured` (F30), nenhum código de perfil (F31) | Nada | **Integração real, gate** (seção 8) |
| CTT-12 / MK-33: canal validado (selo) | Validado (MK-33 aplicado no mockup) | Não se aplica | Depende de validação real de canal | Selo ainda não validado (TRACKING CTT-02 parcial, `TRACKING.md:287`) | Dependência de integração |
| PRD-05: arquivos de itens | Validado; não aceito (F4) | Não se aplica | Não se aplica | Implementação local parcial, sem endpoints de UI | Reutilizar só o padrão, após aceite |
| PRM-R10: dados sensíveis em permissão própria (`proposta…:130`) | Princípio ➕ | Decisão pendente sobre foto em Saúde | Não se aplica | `contact_sensitive` e `contact.sensitive.read` (F7, F8) | Decisão (seção 9, item 2) |
| PRM-R4/R5: dado sem permissão não aparece em lugar nenhum (`:124-125`) | Validado/➕ | Foto só com permissão | Não se aplica | `contactCard` não filtra por canal/fila (F9) | Gap pré-existente, herdado pela foto |

---

## 4. Decisão técnica proposta para upload local seguro

Todas as itens desta seção são **[RECOMENDAÇÃO]**, não requisitos aprovados. Os pontos que dependem de decisão estão marcados e listados na seção 9.

### 4.1 Permissionamento

- **[RECOMENDAÇÃO]** Usar só permissões existentes, sem chave nova:
  - `GET /api/contacts/:id/photo`: `contact.read`.
  - `PUT` e `DELETE` `/api/contacts/:id/photo`: `contact.write`.
- **Motivo:** `PATCH /api/contacts/:id` usa `contact.write` (F10) e a leitura do card usa `contact.read` (F9). Criar uma chave nova exige mudança no catálogo `permissions.ts` e migration de perfis (DECISIONS, princípio 1 e linha 76), o que não está aprovado.
- **[GATE]** Saúde: se a foto for dado de saúde (ex.: foto de paciente ou de documento), ela deve exigir `contact.sensitive.read` na leitura, como PRM-R10 prevê para dados clínicos. A decisão é da direção (seção 9, item 2).
- **[RECOMENDAÇÃO]** Não aceitar `accountManagerId` nem outro campo de atribuição no mesmo request (princípio do menor privilégio).

### 4.2 Associação tenant-safe

- **[RECOMENDAÇÃO]** Tabela própria `public.contact_photos` com chave primária `contact_id`, coluna `organization_id` e **FK composta** `(contact_id, organization_id) → contacts (id, organization_id)`, como `contact_sensitive` (F7). RLS `tenant_isolation`, como `product_files` (F19).
- **Por que tabela própria:** coluna em `contacts` entraria no `SELECT` de `contactCard` e nas buscas. Tabela separada mantém a foto fora dos caminhos que não precisam dela (minimização).
- **Todas as consultas** usam `organization_id = p.orgId` e `withTenant`, como as rotas de produtos (`products.ts:253-263`).
- **Resposta sem bytes:** busca e card devolvem só `hasPhoto` (boolean) e `photoUpdatedAt`. Bytes são carregados sob demanda pela rota de foto.

### 4.3 Limites de bytes e dimensões

- **[RECOMENDAÇÃO]** Limite de **2 MiB** (2 097 152 bytes) por arquivo, e **32 a 2048 px** por lado, com área máxima de **4 MP** (2048 × 2048 = 4 194 304).
  - Motivo: foto de contato aparece em lista e cards. Um limite menor reduz custo de renderização e de transferência.
  - Alternativa: 5 MiB e 4096 px, caso a direção prefira. O teto de 20 MiB do PRD-05 não se aplica a foto de contato.
- **Medição:** o tamanho é conferido no handler, pois o parser global aceita até 20 MiB (F12). A rota de foto deve rejeitar acima do limite com erro próprio.
- **Dimensões:** lidas do cabeçalho, sem decodificar a imagem (seção 4.4). Fora da faixa, rejeitar com 422 e mensagem genérica.
- **Corpo vazio:** rejeitar com 400 (hoje o produto responde 413 para arquivo vazio, `products.ts:28`; ver riscos).

### 4.4 MIME real e estrutura

- **[RECOMENDAÇÃO]** Tipos permitidos: **PNG, JPEG e WebP**. Não aceitar PDF, GIF, SVG nem HEIC nesta fatia.
- **Detecção:** por assinatura e pelo cabeçalho do formato, e não pela extensão do nome (o nome não é guardado; ver 4.6).
  - PNG: assinatura de 8 bytes e chunk `IHDR` com largura e altura em `bytes 16-23` (big endian).
  - JPEG: `FF D8 FF`, varredura de marcadores `SOFn` (exceto `C4`, `C8`, `CC`) para largura e altura.
  - WebP: `RIFF` + `WEBP` e chunk `VP8 `, `VP8L` ou `VP8X`, com dimensões no formato de cada chunk.
- **Mais forte que hoje:** a checagem de produtos aceita JPEG só por 3 bytes (`FF D8 FF`) e WebP só por `RIFF…WEBP` (F14). A foto de contato exige estrutura mínima válida (dimensões lidas e dentro da faixa).
- **Limite:** esta checagem não garante que o arquivo decodifica sem erro no navegador. Imagem malformada pode falhar na exibição, o que é aceitável. Re-encode validaria a estrutura por completo, mas exige dependência (seção 4.7 e seção 5).

### 4.5 Nomes aleatórios

- **[RECOMENDAÇÃO]** Nome no disco: 32 caracteres hex (`randomUUID` sem hífens), como `products.ts:277` e a regex de `storedFilePath` (F16). Gravação com `wx`, modo `0600`.
- **Nome original:** **não guardar**. Em foto de pessoa, o nome do arquivo costuma conter nome ou dado pessoal. Isso é diferente de produto, que guarda `original_name` (F15).

### 4.6 Storage privado

- **[RECOMENDAÇÃO]** Diretório privado, fora de qualquer pasta pública, com `realpath` e modo `0700` (já em `products.ts:246-251`). Dois caminhos:
  - **A (recomendado para a fatia local):** subdiretório `contact-photos/` dentro do diretório de arquivos. Não muda o compose nem o `.env.example`.
  - **B (recomendado antes de dados reais):** variável própria `CONTACT_PHOTOS_DIR` e volume dedicado, com `DOCTORSALE_CONTACT_PHOTOS_VOLUME` obrigatório, como `product_files` (F25).
- **Nunca** servir caminho físico, nome de arquivo no disco ou URL pública. Os arquivos não estão em `public/`, não há `express.static`/`@fastify/static` e a CSP não muda.
- **Nenhum** arquivo é criado fora do diretório. A função `storedFilePath` (`products.ts:40-43`) deve ser reutilizada ou copiada, com a mesma regex.

### 4.7 Remoção de metadados (EXIF/XMP/comentários)

- **Fato:** o produto grava os bytes sem alteração (F15). Foto de celular costuma ter GPS, data, modelo do aparelho e, às vezes, miniatura (EXIF). Isso é vazamento de dado pessoal.
- **[RECOMENDAÇÃO] (sem dependência nova):** um filtro próprio em TypeScript, testado com fixtures sintéticas geradas no teste:
  - **JPEG:** manter SOI, APP0 (JFIF) e APP2 (ICC). Remover APP1 (EXIF/XMP), APP3–APP15 e COM (`FE`). Parar no SOS e copiar a varredura de forma idêntica. Descartar dados após EOI (`FF D9`).
  - **PNG:** remover `tEXt`, `zTXt`, `iTXt`, `eXIf` e `tIME`. Manter os chunks críticos e os de cor (`iCCP`, `sRGB`, `gAMA`, `cHRM`, `pHYs`, `tRNS`). Os CRCs dos chunks mantidos continuam válidos.
  - **WebP:** remover chunks `EXIF` e `XMP `, limpar os bits de EXIF e XMP no `VP8X` e recalcular o tamanho do `RIFF`.
- **Alternativa com dependência nova:** re-encode completo (decodificar e recodificar) remove metadados e valida a imagem de ponta a ponta. Exige biblioteca de imagem, com instalação e aprovação. **[GATE]**. Não é necessária para a fatia recomendada.
- **Recomendação adicional:** aplicar o mesmo filtro a fotos de produto antes de aceitar PRD-05. Hoje esse vazamento existe no produto (F15).

### 4.8 Leitura autorizada

- **[RECOMENDAÇÃO]** `GET /api/contacts/:id/photo`:
  - `requireAuth` e `need(p, 'contact.read')`. Se a decisão de Saúde (seção 9, item 2) exigir, também `contact.sensitive.read` quando a organização for Saúde.
  - Consulta por `id` **e** `organization_id`, em `withTenant`. Contato de outra organização ou sem foto responde **404** genérico, sem diferença entre "não existe" e "sem foto" (anti-enumeração).
  - Resposta: `Content-Type` com o MIME **gravado no banco** (nunca o do cliente), `X-Content-Type-Options: nosniff`, `Content-Disposition: inline` **sem nome de arquivo**, e sem caminho físico.
  - O nginx já envia `Cache-Control: no-store` em `/api/` (F24). Manter.
- **Visibilidade por canal/fila:** `contactCard` não aplica (F9). A foto herda o mesmo nível. **[GATE]** Se PRM-R1/R2 forem exigidos para contato, a leitura da foto deve seguir a mesma regra de visibilidade do card, decidido antes de produção.

### 4.9 Substituição e exclusão seguras

- **[RECOMENDAÇÃO] Substituição (`PUT`):** gravar o novo arquivo com `wx` e só depois abrir a transação. Dentro da transação: `SELECT … FROM contacts … FOR UPDATE` (org), ler o `stored_name` atual, fazer `INSERT … ON CONFLICT (contact_id) DO UPDATE`, gravar auditoria e fazer `COMMIT`. **Após** o commit, remover o arquivo antigo (melhor esforço). Em erro antes do commit, remover o arquivo novo.
- **[RECOMENDAÇÃO] Exclusão (`DELETE`):** mesmo padrão de `products.ts:312-336`. Dentro da transação: `FOR UPDATE`, renomear o arquivo para quarentena, apagar a linha e gravar auditoria. Após o commit, remover a quarentena. Em erro, desfazer o rename.
- **Sem exclusão de contato no runtime** (F11). Se for criada, `ON DELETE` precisa remover os arquivos, o que hoje não existe. **[GATE]**.

### 4.10 Transação arquivo ↔ banco

- **Janelas de falha** (mesmas do produto, F15–F17):
  1. Falha entre gravar o arquivo e o commit: o arquivo novo é removido no `catch`. Cobertura atual em `products.ts:282-294`.
  2. Queda do processo **antes** do commit: sobra arquivo novo sem linha (órfão).
  3. Queda **depois** do commit e **antes** de remover o arquivo antigo: sobra arquivo antigo sem linha (órfão).
- **[RECOMENDAÇÃO]** Aceitar a fatia local com esses órfãos registrados como gate. Um varredor de órfãos compara o diretório com `contact_photos` e pode ser executado em modo relatório. Para produção: **[GATE]** política de retenção e varredor obrigatório.
- **Testes:** falha injetada no `INSERT` (confirma que o arquivo novo some) e falha no `unlink` pós-commit (confirma que a linha aponta para o arquivo novo).

### 4.11 Concorrência

- **[RECOMENDAÇÃO]** Serializar por contato com `SELECT … FOR UPDATE` na linha de `contacts` (padrão de `PATCH`, F10). Cada `PUT` grava o próprio arquivo, mas só um por vez atualiza a linha. O segundo lê o `stored_name` do primeiro e o remove após o próprio commit, sem órfão no caso normal.
- **Dois `PUT` simultâneos:** resultado esperado = uma linha, um arquivo ativo, zero órfãos quando não há queda.
- **`PUT` e `DELETE` simultâneos:** o `DELETE` com `FOR UPDATE` espera o `PUT`. A ordem final é a do commit. Teste obrigatório.
- **Limite de taxa:** não encontrei limite específico para uploads nos arquivos lidos (o limitador de login cobre só login). **[GATE]** decidir se upload precisa de limite.

### 4.12 Auditoria sem PII

- **[RECOMENDAÇÃO]** Ações `contact_photo_set` e `contact_photo_removed`, `objectType: 'contact'`, `objectId: <contact id>`, `detail` vazio ou com `version` (chave permitida, F33).
- **Não registrar:** nome de arquivo, bytes, tamanho em texto, dimensões, MIME livre, nome da pessoa ou telefone. `sanitizeDetail` já descarta chaves fora da lista (F33).
- **Leitura da foto:** hoje a visualização de card só é auditada com `contact.sensitive.read` (F9). **[GATE]** Se Saúde exigir auditoria de leitura de foto, adicionar `contact_photo_viewed` só nessa condição (PRM-R7).
- **Logs HTTP:** o serializador registra só método, padrão de rota e status (F34). Não registrar corpo, nome de arquivo nem query.

### 4.13 CSP, URL e renderização

- **[RECOMENDAÇÃO]** Renderizar a foto com `fetch` da rota autenticada, converter para `data:` com `FileReader` e exibir em `<img>`. É o mesmo padrão da prévia de produtos (F26) e cabe na CSP atual (`img-src 'self' data:`, F24), sem mudar o nginx.
- **Não usar** `blob:` sem alterar a CSP. Isso exige mudança em `frontend/nginx.conf` nas três ocorrências. **[GATE]**.
- **Não usar** URL com o `stored_name`, nem `src` apontando para o caminho do arquivo.
- **Tamanho no cliente:** dado de 2 MiB vira ~2,7 MiB em base64. Em lista com muitos contatos, isso pesa. Por isso a lista deve carregar só o avatar inicial e a foto deve ser buscada sob demanda (drawer ou cards visíveis). **[RECOMENDAÇÃO]** Definir como lista e cards tratam isso antes de implementar (seção 9, item 6).
- **Mockup:** a foto é guardada só no cliente com `FileReader` (F32). Isso não é persistência e não serve de contrato.

### 4.14 Nginx, app e frontend (mudanças necessárias)

- **[RECOMENDAÇÃO]**
  - `frontend/nginx.conf`: bloco de localização para `^/api/contacts/<uuid>/photo$` com `client_max_body_size` próprio (ex.: 3m), como o bloco de produtos (F23). Sem isso, o corpo fica limitado a 32 KB.
  - `backend/src/app.ts`: estender o hook de `onRequest` (F12, linhas 286-287) para aceitar `PUT` com `application/octet-stream` nessa rota. Hoje só existe `POST` de produtos.
  - `backend/src/db-checks.ts:33`: acrescentar `contact_photos` à lista de RLS e atualizar a contagem de 14 para 15.
  - `frontend/src/Contatos.tsx`: no drawer (`:511`) e nos cards/lista (`:115`), mostrar a foto quando `hasPhoto`, com iniciais como fallback. Controle de câmera com `aria-label`, `accept="image/png,image/jpeg,image/webp"` e validação no cliente só como aviso (o servidor é a autoridade).
  - `frontend/src/styles.css`: classes para foto com `object-fit: cover`, nos tamanhos de 40 px (lista), 92 px e 64 px (drawer estreito, `:664`).

---

## 5. Dependências, migration e sequência

### 5.1 Dependência nova

- **[FATO]** Backend usa só `fastify` e `pg` (F29). Nenhum lockfile tem biblioteca de imagem.
- **[RECOMENDAÇÃO]** A fatia local **não precisa** de dependência nova. Cabeçalhos, assinatura e remoção de metadados cabem em TypeScript com `Buffer` e `node:crypto`.
- **[GATE]** Re-encode ou decodificação completa exige biblioteca de imagem. Instalação e escolha dependem de aprovação. AGENTS.md proíbe instalar dependências sem ordem de trabalho específica.

### 5.2 Migration

- **[FATO]** Sim, é preciso: a tabela `contact_photos` é nova.
- **Número:** **0049**. Motivo: F21 reserva 0047 "se necessária" para EML MK-83 e 0048 para FLW grants. Usar 0047 agora colide com a reserva; usar 0048 idem. `migrations.ts:23-27` usa a última em ordem alfabética, então uma migration fora de ordem muda a versão reportada.
- **Pré-condição:** 0048 entrar antes ou ser descartada explicitamente. Se 0047 não for usada pelo EML, o coordenador pode decidir reaproveitá-la, mas precisa registrar isso em TRACKING.
- **Rascunho (não aplicar):**

```sql
-- 0049_contact_photos.sql (RASCUNHO, não aplicar)
CREATE TABLE public.contact_photos (
  contact_id      uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  stored_name     text NOT NULL CHECK (stored_name ~ '^[a-f0-9]{32}$'),
  mime_type       text NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp')),
  size_bytes      integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 2097152),
  width_px        integer NOT NULL CHECK (width_px BETWEEN 32 AND 2048),
  height_px       integer NOT NULL CHECK (height_px BETWEEN 32 AND 2048),
  CHECK (width_px * height_px <= 4194304),
  updated_by_id   uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (contact_id, organization_id) REFERENCES public.contacts (id, organization_id) ON DELETE RESTRICT
);
ALTER TABLE public.contact_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.contact_photos FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_photos TO doctorsale_app;
```

- **Observações:**
  - O padrão é o de `0032` (F19). Como a auditoria de 0048 encontrou grants amplos demais (`PROJECT_STATE.md:29`), o coordenador deve revisar se `DELETE` é necessário ou se a remoção deve ser feita por função restrita.
  - `ON DELETE RESTRICT` porque não há exclusão de contato hoje (F11). Se ela for criada, o cascade precisa remover arquivos.
  - Não está no escopo deste relatório criar a migration.

### 5.3 Sequência

1. Aceitar PRD-05 ou, no mínimo, decidir reaproveitar o padrão de armazenamento (`products.ts`).
2. Fechar as decisões da seção 9.
3. Aguardar 0047 (ou descartá-la) e 0048.
4. Criar 0049, `db-checks` e testes de migration fresh e upgrade.
5. Backend (rotas, validadores, auditoria), depois frontend, depois nginx.
6. QA da seção 6.

---

## 6. Plano de QA

Plano apenas. Nada disso foi executado nesta auditoria.

### 6.1 Focal (unidade)

- Validador de foto (`inspectContactPhoto`, nome sugerido):
  - Assinaturas de PNG, JPEG e WebP válidas, com dimensões lidas corretamente.
  - Assinatura de um formato com extensão de outro: rejeitar.
  - Cabeçalho truncado, dimensões 31 e 2049 px: rejeitar. Área acima de 4 MP: rejeitar.
  - Tamanho 2 MiB e 2 MiB + 1: limite exato.
  - Corpo vazio: 400.
- Removedor de metadados: fixtures sintéticas com EXIF/GPS/XMP/COM/tEXt/EXIF WebP. Verificar que os marcadores somem e que a imagem continua com as mesmas dimensões e o mesmo número de pixels.
- **Fixtures:** geradas pelo teste em memória. Nunca fotos reais (AGENTS.md).

### 6.2 Backend integrado (banco descartável)

- Permissões: sem `contact.read`, 403. Sem `contact.write`, 403 em `PUT`/`DELETE`. Com as duas, 200/204.
- Isolamento: contato da organização B não é lido nem trocado pela organização A (404, sem vazar existência).
- Sem foto: 404 genérico; com foto: bytes idênticos ao validado.
- Substituição e remoção: no diretório, não sobra arquivo órfão após sequência normal.
- Falha injetada no `INSERT`: arquivo novo removido. Falha no `unlink` pós-commit: linha aponta para o arquivo novo.
- Concorrência: dois `PUT` simultâneos, um arquivo ativo e zero órfãos. `PUT` com `DELETE` simultâneo.
- Auditoria: as linhas gravadas não têm nome de arquivo, bytes nem nome de pessoa.
- Limite de corpo: acima do limite, 413; fora do formato, 415.
- Saúde: se a decisão exigir `contact.sensitive.read`, confirmar o 403.

### 6.3 Fresh e upgrade de migration

- Fresh: migrations `0001–0049` em banco descartável, com `seed`. Seguir o padrão de `scripts/verify-local.sh:90-91`.
- Upgrade: banco em `0048` com dados sintéticos e depois `0049`. Verificar que `contact_photos` existe, RLS está ativa e o `db-checks` conta 15 tabelas.
- Não rodar contra o volume principal (`compose.yaml:3`).

### 6.4 E2E responsivo (navegador)

- Viewports: **1440×900** e **390×844** (o teste `tests/e2e/contact-results-views.test.mjs:194-224` já usa 1440×900).
- Casos: lista e cards com e sem foto; drawer com foto e com iniciais; trocar, remover, cancelar; erro de formato e de tamanho; foco e teclado no controle de câmera; avatar sem quebrar a altura da linha em 390 px.
- Console: sem violação de CSP. Sem `blob:` no `img`.
- Reaproveitar o harness de `tests/e2e/contact-drawer-ui.test.mjs` e `contact-list-create-flow-mobile.test.mjs`.

### 6.5 Segurança

- Caminho traversal no nome e no `stored_name`: rejeitado por regex.
- Resposta sem caminho físico, sem nome de arquivo e com `nosniff`.
- Origem inválida em `PUT`/`DELETE`: 403 (hook `checkMutationOrigin`, F35).
- Log sem corpo, sem nome de arquivo, sem telefone.

---

## 7. Riscos e gates de produção

| # | Item | Tipo | Ação recomendada |
|---|---|---|---|
| R1 | Antimalware: nenhum scan de upload. Foto é arquivo de terceiro. | **GATE** | Scan obrigatório antes de produção, com decisão de ferramenta e custo. |
| R2 | Backup do volume de fotos e teste de restauração. | **GATE** | Decidir política e testar restauração no volume dedicado. |
| R3 | Storage real: volume compartilhado com PRD-05 ou separado. | **GATE** | Caminho B da seção 4.6 antes de dados reais. |
| R4 | Retenção e remoção. Não há exclusão de contato, e órfãos não são varridos. | **GATE** | Política aprovada e varredor de órfãos. |
| R5 | Foto de Saúde pode ser dado de saúde (PRM-R10). | **GATE** | Decisão da direção (seção 9, item 2). |
| R6 | Base legal e finalidade LGPD da foto de contato. | **GATE** | Parecer/decisão antes de dados reais. |
| R7 | EXIF/GPS. Produto já guarda bytes originais (F15). | Fato + recomendação | Aplicar o removedor a produtos e contatos antes de aceitar PRD-05. |
| R8 | Visibilidade por canal/fila não se aplica ao card (F9). A foto herda. | Fato (pré-existente) | Decidir se foto segue PRM-R1/R2. |
| R9 | Nginx `/api/` com 32 KB: upload quebra sem bloco próprio (F23). | Fato | Bloco de localização na seção 4.14. |
| R10 | `db-checks.ts` com lista fixa de 14 tabelas (F22). Tabela nova fica sem verificação. | Fato | Acrescentar e ajustar a contagem. |
| R11 | Nome original guardado em produto (F15). | Fato (pré-existente) | Não copiar para contatos (4.5). |
| R12 | `inspectProductFile` responde 413 para arquivo vazio (`products.ts:28`). Mensagem enganosa. | Fato (nit) | Corrigir para 400 no PRD-05. |
| R13 | Gravação de arquivo antes do banco (`products.ts:278-294`): órfão em queda. | Fato | Aceitar com varredor e gate (4.10). |
| R14 | Sem limite de taxa para upload. | **GATE** | Decidir. |
| R15 | PRD-05 não aceito (F4). Reuso do padrão antes do aceite amplia o risco. | Fato | Sequenciar após aceite ou com revisão própria. |
| R16 | Migration fora de ordem com 0047/0048 (F21). | Fato | Sequenciar (seção 5.3). |
| R17 | Foto de canal (WhatsApp/Instagram): sem integração (F30–F31). | **GATE** | Seção 8. |

---

## 8. WhatsApp/Instagram: análise separada (integração real)

**Não é implementação local. Nenhum código, rota, mock ou tela deve sugerir que a foto é obtida do canal.**

### 8.1 Fatos

- **[FATO]** Os provedores (Meta Cloud, Gupshup, Z-API e Zernio) estão `not_configured`, sem credenciais, sem `configured` (`backend/src/channels.ts:11-16`).
- **[FATO]** Não há webhook, cliente de API de canal, nem código de foto de perfil (F31).
- **[FATO]** O canal simulado (`SIMULATED_CHANNEL`) existe só para teste local (`backend/src/config.ts:83-84`). Não busca dado real.
- **[FATO]** A fonte condiciona a foto de canal a "canal e privacidade do contato permitirem" (`recursos…:789-790`).
- **[FATO]** DECISIONS, princípio 4: envio externo permanece indisponível até integração autorizada e comprovada. Simulação local nunca é contabilizada como envio.

### 8.2 Recomendação

- **[RECOMENDAÇÃO]** Manter a funcionalidade **indisponível** e explicar na UI, sem mostrar foto de canal falsa nem estado de sucesso.
- **[GATE]** Antes de qualquer implementação:
  1. Integração oficial aprovada para cada canal, com credenciais em cofre e contrato.
  2. Verificação das políticas oficiais vigentes sobre acesso à foto de perfil pela plataforma. **Não foi feita aqui**: esta auditoria não usou rede externa. Precisa de consulta à documentação oficial no momento da decisão.
  3. Visibilidade da foto depende do contato e da plataforma. Não contar com foto quando a plataforma não a expõe.
  4. Base legal e minimização: foto de terceiro é dado pessoal. Se armazenada, tem retenção e exclusão próprias. Se a URL expira, o sistema não pode depender dela.
  5. Consentimento do contato e de Saúde (PRM-R10).
  6. Vínculo com canal validado (CTT-12 / MK-33, F2).
- **Ponto de decisão:** a foto de canal é um caminho separado de upload manual. Não reutilizar a rota manual para isso.

---

## 9. Decisões pendentes para o coordenador

1. **Permissão de escrita:** reutilizar `contact.write` (recomendado) ou criar chave própria, como `contact.photo.manage`. Criar chave nova muda o catálogo e os perfis.
2. **Saúde:** foto de contato em organização Saúde exige `contact.sensitive.read` para leitura? Recomendação: sim, até decisão contrária da direção.
3. **Limite de tamanho e dimensões:** 2 MiB e 2048 px (recomendado) ou 5 MiB e 4096 px.
4. **Remoção de metadados:** filtro próprio sem dependência (recomendado) ou dependência de re-encode, com aprovação.
5. **Armazenamento:** subdiretório (caminho A, para a fatia local) ou volume próprio (caminho B, antes de dados reais).
6. **Lista e cards:** foto carregada na lista ou só no drawer e nos cards? Recomendação: buscar sob demanda.
7. **Visibilidade por canal/fila** (PRM-R1/R2) para a foto: herdar do card ou exigir regra própria.
8. **Auditoria de leitura da foto:** só em Saúde ou em todas as organizações.
9. **Migration:** confirmar 0049 e o destino de 0047.
10. **Upload de produtos:** aplicar o removedor de metadados antes de aceitar PRD-05.

---

## 10. Limites desta auditoria

- Relatório somente leitura. Nenhum código, fonte, mockup, permissão, catálogo, banco, arquivo de dados ou runtime foi alterado.
- Nenhum teste foi executado. As verificações foram leitura e busca em arquivos.
- Nenhuma rede, instalação, container, upload real ou deploy.
- Este relatório **não** declara CTT-13 concluído nem cria requisito local aprovado. Propostas de integração permanecem propostas.
- O manifesto de `reviews/` (`MANIFEST.sha256`) não foi atualizado, porque o pedido não pediu. O coordenador decide se adiciona este arquivo ao manifesto.
