# Guia de instalação do DoctorSale no EasyPanel

> **Estado atual (2026-12-17).** O Compose versionado do EasyPanel define API, bootstrap e build web como `customer`, sem interpolar o modo a partir do Environment. Um override Compose gerado pelo painel ainda pode sobrescrever esses valores e precisa ser conferido antes do deploy. Avaliação sintética permanece nos fluxos locais/CI isolados. O código ainda não está aprovado para go-live nem para dados reais; o primeiro cliente continua **NÃO LIBERADO** até os gates em [`docs/readiness/2026-12-10-easypanel-package.md`](../../docs/readiness/2026-12-10-easypanel-package.md) e `docs/qa/PRODUCTION-READINESS-GAP-MAP.md` serem fechados e homologados. O operador deve reconstruir e ler de volta a imagem Customer publicada.
>
> O bootstrap `customer` é apenas um mecanismo técnico para criar uma organização com os campos explicitamente fornecidos; não confirma identidade, classificação, contrato, base legal, perfis ou autorização de go-live. Integrações externas e canal simulado ficam desabilitados. Nunca reutilize segredos de outro ambiente.
>
> **Este guia não cria nada.** Ele descreve os passos para o operador. Nenhum deploy, domínio ou certificado foi configurado por esta entrega.

## 1. Pré-requisitos (bloqueantes)

1. **Versionamento.** O repositório `adriano2bx/doctorsale` é público. Registre o SHA imutável que o painel buscará. A branch `main` e o candidato `codex/prod-readiness-local` não são releases aprovadas para cliente. **Ainda não há revisão/tag/SHA de release aprovado para go-live.** Consulte PR #1 e o read-back atual do GitHub antes de selecionar código; não copie SHAs históricos deste guia. Os Dockerfiles e os guardas Compose foram validados localmente/na CI; isso não valida a integração do painel nem autoriza a instalação de cliente.
2. **Git source.** Como o repositório é público, use a URL pública sem credencial de escrita. Se o EasyPanel exigir autenticação, configure apenas uma credencial de leitura no próprio painel. Não use `main` ou uma branch candidata para cliente até haver aprovação de go-live e SHA de release registrado.
3. **Domínio e TLS no EasyPanel.** Um domínio HTTPS com certificado emitido pelo painel. A origem publicada deve bater exatamente com `PUBLIC_ORIGIN` (seção 4).
4. **Geração de segredos fora do repositório.** Ver seção 5.

## 2. Estrutura do pacote

| Arquivo | Função |
|---|---|
| `deploy/easypanel/compose.yaml` | Compose para o EasyPanel: serviços `db`, `migrate`, `api`, `web` (jobs `bootstrap-admin` e `reset-master-password` só em perfis explícitos); volumes `pgdata` e `product_files`; redes `backend` (interna) e `edge`. |
| `deploy/easypanel/.env.example` | Modelo de nomes de variáveis, com valores vazios. Não contém segredos. |
| `deploy/easypanel/validate-compose.sh` | Validação sintática com valores sintéticos gerados em memória. Não sobe nada. |
| `deploy/easypanel/GUIA-EASYPANEL.md` | Este guia. |

O Compose de MVP local (`compose.yaml` na raiz) é um fluxo separado e não deve ser usado no EasyPanel.

## 3. Criar o serviço no EasyPanel

Os nomes de telas abaixo podem variar conforme a versão do EasyPanel. Estes passos **não foram executados nem verificados** no painel nesta entrega.

1. Para uma instalação nova, crie um projeto EasyPanel com nome exclusivo para o cliente. Para converter a instalação Evaluation que já existe, mantenha o projeto e os volumes atuais e siga a seção 9.2; não crie uma segunda instalação.
2. Crie um serviço do tipo **Compose** com origem **Git**:
   - URL pública do repositório `https://github.com/adriano2bx/doctorsale.git` e o branch/SHA aprovado para a finalidade escolhida; a branch candidata ainda não é um release aprovado para go-live;
   - **Build Path: `/`** (raiz do repositório; no EasyPanel ele é a raiz do projeto Compose);
   - **Compose File: `deploy/easypanel/compose.yaml`** (caminho relativo ao Build Path);
   - os contextos de build são relativos ao arquivo Compose, não ao painel: `../../backend` (API e migração) resolve para `backend/` e `../../frontend` (web) para `frontend/`. Não altere esses caminhos.
   - O `validate-compose.sh` (seção 12) valida este arquivo e os contextos `../../backend` e `../../frontend`. Os Dockerfiles foram construídos a partir de um clone limpo do GitHub; o compose completo também foi iniciado localmente com valores sintéticos, incluindo migrations e bootstrap. Essas verificações **não** validam o Build Path, Compose File ou interpolação da sua instância EasyPanel. Confirme os dois campos e a entrega das variáveis antes de iniciar.
3. Na aba de variáveis de ambiente do serviço, preencha os nomes e valores das seções 4 e 5 diretamente no painel. Não dependa de importar `deploy/easypanel/.env.example` (ver seção 4). Mantenha a avaliação existente intacta até validar o ambiente novo; o modo customer não apaga nem converte dados existentes.
4. Não configure portas no painel: o Compose não publica porta alguma.
5. Em **Domínios**, aponte o domínio para o serviço **`web`**, porta interna **`8080`**, com HTTPS. Nenhum outro serviço recebe domínio.
6. Faça o primeiro deploy e acompanhe os logs do serviço `migrate` (seção 8).

## 4. Variáveis de ambiente

Valores fixados no `compose.yaml` (não precisam ser preenchidos e não devem ser alterados):

| Variável | Valor | Motivo |
|---|---|---|
| `NODE_ENV` (api, migrate, bootstrap-admin) | `production` | Cookies `Secure`, validação de origem HTTPS e recusa de seed. |
| `SIMULATED_CHANNEL` (api) | `0` | Canal simulado desabilitado. O código recusa canal simulado em produção. |

O Compose EasyPanel fixa `DOCTORSALE_DEPLOYMENT_MODE=customer` na API, `DOCTORSALE_BOOTSTRAP_MODE=customer` no bootstrap e `DOCTORSALE_WEB_MODE=customer` no build estático web. Um valor `DOCTORSALE_DEPLOYMENT_MODE=evaluation` adicionado apenas ao Environment não muda o Compose base. Confira o Compose mesclado e qualquer `docker-compose.override.yml` gerado pelo painel: os modos da API/bootstrap/web e as imagens devem permanecer `customer`. A API continua recusando a organização reservada `doctorsale-avaliacao`; em uma instalação antiga que já usa esse banco, aplique a conversão in-place da seção 9.2 antes de iniciar a API. O CI continua construindo Evaluation separadamente para QA; esse bundle não deve ser publicado pelo Compose EasyPanel. Customer não comprova prontidão, dados corretos ou integrações.

**Como preencher.** O `deploy/easypanel/.env.example` não é lido pelo Compose nem importado pelo EasyPanel neste pacote: ele serve apenas como lista de nomes. O Compose precisa receber as variáveis de interpolação no processo que executa `docker compose`; uma variável guardada em um cofre interno do painel não necessariamente chega a esse processo. As chaves declaradas em `secrets.*.environment` também dependem de a variável existir no ambiente do Compose. Portanto, não considere o valor salvo na UI como prova: valide a configuração renderizada e os logs de startup em projeto isolado antes de qualquer uso com cliente. Nunca copie os valores para logs, tickets ou chat.

**Interpolação `${…}` do Compose (EasyPanel requer verificação explícita).** O Compose procura `.env` no diretório do projeto e usa variáveis já presentes no processo com precedência. Aqui, o caminho é determinado pela forma como o EasyPanel executa Compose; a opção "Create .env file" e a aba Environment não garantem, por si sós, que o arquivo fique no diretório efetivamente lido. Em tentativa de instalação neste projeto (2026-12-12), o painel inicialmente falhou em `PUBLIC_ORIGIN` ausente; em tentativa posterior passou da interpolação e iniciou builds. Isso comprova apenas que a variável chegou naquela execução, não que o painel a persistiu na localização correta para próximos deploys. Antes de qualquer deploy, confirme no projeto de avaliação isolado: (a) `docker compose config` resolve `PUBLIC_ORIGIN`; (b) os quatro segredos runtime e, quando usado, o segredo bootstrap estão disponíveis às chaves `secrets.*.environment`; (c) `bootstrap-admin` só aparece com `COMPOSE_PROFILES=bootstrap`. Se o EasyPanel gerar um `.env`, ele contém segredos: não copie, imprima ou anexe esse arquivo.

Variáveis que você preenche:

| Variável | Obrigatória | Descrição |
|---|---|---|
| `PUBLIC_ORIGIN` | Sim | Origem HTTPS exata publicada no domínio, por exemplo `https://avaliacao.exemplo.com`. Sem barra final, sem caminho, sem query e sem espaços; host em minúsculas e sem porta padrão explícita (`:443`). A API recusa qualquer outra forma, por exemplo `https://Avaliacao.exemplo.com` ou `https://avaliacao.exemplo.com:443`. Se não bater com o navegador, o login falha. |
| `DOCTORSALE_POSTGRES_PASSWORD` | Sim | Senha do superusuário do banco (usada só pelo `db` e pelo `migrate`). |
| `DOCTORSALE_DB_MIGRATOR_PASSWORD` | Sim | Senha do papel `doctorsale_migrator` (dono do schema). |
| `DOCTORSALE_DB_APP_PASSWORD` | Sim | Senha do papel `doctorsale_app` (usado pela API). |
| `DOCTORSALE_LOGIN_THROTTLE_KEY` | Sim | Chave HMAC do limite de login: exatamente 64 caracteres hexadecimais. |
| `DOCTORSALE_DEPLOYMENT_MODE` | Não preencher | O Compose base define `customer` para API e bootstrap, sem interpolar essa variável. Confira o Compose mesclado/override do painel para garantir que continua `customer`. |

Variáveis **que não existem neste pacote**: `SEED_PASSWORD`, `DOCTORSALE_SEED`, `SEED_PASSWORD_FILE`. O seed é recusado com `NODE_ENV=production` (seção 9).

Variáveis **do bootstrap da conta inicial** (seção 9.1). Só são usadas pelo perfil `bootstrap`, e devem ser **removidas** depois do sucesso:

| Variável | Onde preencher | Descrição |
|---|---|---|
| `DOCTORSALE_BOOTSTRAP_PASSWORD` | **Aba secreta** do serviço | Senha da conta Master inicial. Mínimo de 24 caracteres. Montada como `/run/secrets/initial_admin_password`. |
| `DOCTORSALE_BOOTSTRAP_ADMIN_EMAIL` | Environment | E-mail de login do administrador inicial autorizado para o cliente. Não registre esse valor em arquivos versionados, logs ou prompts. |
| `DOCTORSALE_BOOTSTRAP_ADMIN_NAME` | Environment | Nome real da pessoa administradora inicial. Obrigatório somente para um banco vazio em modo `customer`; nomes genéricos como `Master` ou `Administrador` são recusados. |
| `DOCTORSALE_BOOTSTRAP_CONFIRM` | Environment | Deve ser exatamente `CREATE_INITIAL_MASTER`. |
| `DOCTORSALE_BOOTSTRAP_ORG_SLUG` | Environment | Em modo `customer`, slug exclusivo, 3–40 caracteres minúsculos/números com hífens internos. O login usará esse código. |
| `DOCTORSALE_BOOTSTRAP_ORG_NAME` | Environment | Em modo `customer`, nome de 3–120 caracteres. |
| `DOCTORSALE_BOOTSTRAP_ORG_TYPE` | Environment | Em modo `customer`, exatamente `saude` ou `negocios`, conforme a classificação aprovada para o cliente. |
| `COMPOSE_PROFILES` | Environment | Ative com `bootstrap` **somente** na primeira inicialização. Deixe vazio depois. |

Se um segredo obrigatório estiver ausente, o Compose não recusa na renderização (ele aceita o valor vazio). A falha é **observável em tempo de execução**: o `db` ou o `migrate` param com `Segredo ausente: ...` no log, e a API não inicia. `PUBLIC_ORIGIN` ausente é recusado pelo Compose com mensagem explícita; isso foi verificado por `validate-compose.sh` com ambiente vazio, não no EasyPanel.

### Falhas vistas durante a instalação no EasyPanel (2026-12-12)

Use estas mensagens para localizar a etapa; não reutilize os valores apresentados na UI e não publique logs que possam conter configurações:

| Sinal observado | O que demonstra | Verificação segura |
|---|---|---|
| `required variable PUBLIC_ORIGIN is missing a value` antes do build | A variável não chegou ao processo de interpolação do Compose. | Corrija a origem e confirme `docker compose config`/read-back do painel no projeto de avaliação. Salvar apenas na UI não comprova que o Compose leu o valor. |
| `environment variable "DOCTORSALE_POSTGRES_PASSWORD" required by secret ... is not set` | A fonte `secrets.*.environment` não encontrou a variável no ambiente do Compose, ainda que o formulário visual possa exibi-la. | Confira, sem revelar o conteúdo, se as variáveis requeridas estão na fonte de ambiente lida pelo Compose; confirme os nomes com o secret correspondente e rode apenas em projeto descartável. |
| `db` unhealthy junto com `Segredo ausente: DOCTORSALE_POSTGRES_PASSWORD` | O Postgres não chegou à inicialização normal; o healthcheck é consequência. | Corrija a entrega do segredo e leia o log novo do banco. Preserve volumes existentes; não remova nem reinicialize dados para tentar corrigir variável. |
| `LOGIN_THROTTLE_KEY` exige 64 caracteres hexadecimais | A API recebeu chave em formato/tamanho incorreto. | Gere uma chave independente com `openssl rand -hex 32`; confirme somente comprimento e formato, sem imprimir a chave. |
| `bootstrap_skipped` com `skipped_users_present` | A organização já tem usuário; o job não criou nem redefiniu a conta. | Não interprete como criação concluída. Não repita bootstrap nem use reset sem procedimento aprovado e controlado. |
| Container `web` responde `/healthz` internamente, mas o domínio dá HTTP 502 | O Nginx interno está vivo; a rota externa do proxy ainda não alcança o serviço. No incidente observado, faltava o alias da rede externa usada pelo Traefik. | Verifique o domínio apontando para `web:8080` e a ligação/alias na rede de proxy. O healthcheck interno, sozinho, não valida TLS nem tráfego externo. |

No read-back desta tentativa, `api` e `web` iniciaram e o healthcheck interno de `web` respondeu `200`, mas o navegador ainda mostrou HTTP 502. Não houve confirmação de login funcional nem de disponibilidade externa; esta tentativa não é aceite nem go-live.

## 5. Segredos

Gere cada segredo em uma máquina de confiança, **um valor exclusivo por ambiente**. Não copie valores de outro ambiente, não grave em arquivo versionado e não cole em chat.

```sh
openssl rand -base64 48   # para cada senha (três valores)
openssl rand -hex 32      # para DOCTORSALE_LOGIN_THROTTLE_KEY (64 caracteres hexadecimais)
```

Como o pacote lê segredos: o Compose monta cada valor como arquivo em `/run/secrets/<nome>` dentro do container, a partir da variável de ambiente indicada. Nenhum valor entra na imagem, no `compose.yaml` ou no log de build.

**Rotação.** As senhas dos papéis `doctorsale_migrator` e `doctorsale_app` são reaplicadas pelo `migrate` a cada deploy. Trocar `DOCTORSALE_DB_APP_PASSWORD` e reimplantar atualiza o papel da API. A senha do superusuário `postgres` **não** é trocada por este fluxo: ela é fixada na inicialização do volume `pgdata`. Trocar `DOCTORSALE_POSTGRES_PASSWORD` depois da primeira inicialização faz o `migrate` falhar na autenticação como superusuário, enquanto o `db` segue com a senha original gravada no volume `pgdata`. Para trocá-la, altere primeiro a senha dentro do banco e só depois a variável, em janela aprovada. Trocar `DOCTORSALE_LOGIN_THROTTLE_KEY` invalida os contadores do limite de login em andamento; isso é aceitável em avaliação.

## 6. Volumes e persistência

| Volume | Montado em | Conteúdo | Perda |
|---|---|---|---|
| `pgdata` | `db:/var/lib/postgresql/data` | Banco PostgreSQL 16 (todos os dados e o histórico de migrações). | Perde todos os dados de avaliação. |
| `product_files` | `api:/var/lib/doctorsale/product-files` | Bytes de arquivos anexados ao módulo de Produtos (sintéticos na avaliação). | Os anexos ficam órfãos sem o banco correspondente. |

Os volumes não têm nome global: o EasyPanel prefixa o nome do projeto, assim vários projetos não se misturam. **Não** use `docker compose down -v`, `docker volume rm` ou a opção de apagar volumes ao remover o serviço sem backup verificado (seção 10).

Faça backup dos dois volumes **juntos**, com a API parada, para manter o banco e os arquivos coerentes.

## 7. Serviços, redes e portas internas

| Serviço | Imagem | Portas internas | Redes | Recebe domínio? |
|---|---|---|---|---|
| `db` | `postgres:16-alpine` | 5432 | `backend` (interna) | Não |
| `migrate` | build de `backend/` | — (sai após executar) | `backend` (interna) | Não |
| `bootstrap-admin` | build de `backend/` (só com `COMPOSE_PROFILES=bootstrap`) | — (sai após executar) | `backend` (interna) | Não |
| `api` | build de `backend/` | 3000 | **somente `backend` (interna)** | Não |
| `web` | build de `frontend/` (nginx, usuário 101, `read_only`: escrita só em tmpfs `/tmp` e `/var/cache/nginx`) | 8080 (`expose`) | `edge`, `backend` e rede externa `easypanel` | **Sim: único serviço público** |

Nenhum `ports:` publicado. Topologia exata da rede, como o Compose renderiza:

- `backend` (`internal: true`): `db`, `migrate`, `bootstrap-admin`, `api` e `web`. Por ser interna, não tem rota para fora do host do Docker. Dentro dela, `web` alcança a API pelo nome `api:3000`, e a API alcança o banco pelo nome `db:5432`.
- `edge` (rede comum): **somente `web`**. Nenhum outro serviço entra em `edge`; o `validate-compose.sh` verifica isso.
- `api` não participa de `edge`. Outro container na mesma rede de borda não consegue abrir conexão com a API, e a API não aparece na rede de entrada do domínio.
- `web` faz proxy de `/api/` para `api:3000` pela rede `backend` e serve `/healthz`.
- O proxy Traefik do EasyPanel nesta instalação usa a rede overlay `easypanel` e o destino `hermes_doctorsale_web:8080` no projeto atual. O `web` entra nessa rede com esse alias por padrão; `api` e `db` não entram. `DOCTORSALE_EASYPANEL_WEB_ALIAS` permite definir um alias exclusivo ao validar outro projeto em paralelo, evitando que o proxy resolva o serviço errado. A rede overlay precisa existir e ser `attachable` antes do deploy. A ausência dessa ligação causou HTTP 502 no domínio apesar de `/healthz` responder dentro do container, confirmado no servidor em 2026-12-12. A ligação manual feita para diagnóstico não persiste quando o container é recriado; o Compose versionado mantém a ligação.

**Limites de alcance (não verificados no EasyPanel real).** A validação desta seção prova só a renderização do arquivo (nomes de rede, participação por serviço, ausência de `ports:`). Ela não prova: que o EasyPanel publica o domínio apenas no `web:8080`; que o proxy do EasyPanel não exige alcance direto à `api` pela rede `edge`; que a resolução de nomes `api` e `db` funciona em tempo de execução; e que os containers recebem os endereços esperados. Antes do primeiro deploy, confirme no painel: (a) o domínio aponta para `web`, porta `8080`; (b) o acesso público a `https://<domínio>/api/health/live` responde pelo `web` (proxy), e não por um caminho direto à API. Se o painel exigir outra topologia, a mudança precisa ser decidida no coordenador e refeita no `compose.yaml`, não aplicada só no painel. Domínio, TLS e painel não foram testados nesta entrega.

## 8. Health checks e verificação pós-deploy

| Serviço | Verificação | Critério |
|---|---|---|
| `db` | `pg_isready -h 127.0.0.1 -p 5432 -U postgres -d doctorsale` | Conexão TCP local em `127.0.0.1:5432` aceita. Durante a inicialização do volume o servidor temporário do entrypoint não escuta TCP, então o serviço só fica saudável com o servidor final. |
| `migrate` | Código de saída | `0` = migrações aplicadas. Log: `{"event":"migrate_ok","applied":[...]}`. Falha: `migrate_failed` e código `1`; a API não inicia. |
| `api` | `GET /api/health/live` (interno) | `200 {"status":"ok"}`. |
| `web` | `GET /healthz` (interno) | `200 ok`. |

Verificação pelo domínio público, depois do deploy:

1. `https://<domínio>/healthz` deve responder `ok`.
2. `https://<domínio>/api/health/ready` deve responder `{"status":"ready","schema":"<última migração>"}`. Se responder `503` com `{"error":{"code":"unavailable","message":"Serviço indisponível"}}`, há uma de duas causas: o banco está indisponível (não conecta ou não responde em 3 s; verifique o serviço `db` e o log do `migrate`) ou o schema do banco não corresponde ao código (verifique se o `migrate` terminou com `migrate_ok`). A resposta é genérica por desenho e não informa qual das duas causas ocorreu.
3. Login Customer: depois do bootstrap (seção 9.1), a conta Master inicial entra com o slug da organização informada pelo operador, e-mail e senha cadastrados. Antes do bootstrap, não há usuário e o login é recusado.

## 9. Limites operacionais e de produção

- **Sem seed de dados.** O seed existente (`backend/src/seed.ts`) continua recusando `NODE_ENV=production` e exige `DOCTORSALE_SEED=1`; este pacote não o executa e não carrega clientes, contatos, canais nem conversas de demonstração.
- **Primeira conta por bootstrap, com risco de credencial Master.** O job da seção 9.1 cria **uma** conta `Master` em **uma** organização, somente em banco vazio. A senha inicial fica na aba secreta do EasyPanel e quem tiver acesso ao painel pode lê-la. A conta `Master` tem controle integral do tenant. O procedimento exige confirmação, falha fechado e remoção das variáveis depois. A seção 9.2 descreve recuperação break-glass local para uma conta existente; não há troca de senha pela interface/API nesta entrega.
- **Evaluation não é implantável por este Compose.** O Compose EasyPanel fixa Customer em API, bootstrap e web. A organização/conta sintética pertence aos fluxos locais/CI isolados; não cadastre dados de clientes ou pacientes nesses ambientes de avaliação. A conta Customer criada aqui não tem canal nem fila vinculados.
- **Sem integração externa.** Canais, IA, ERP, calendário, pagamentos e envio de e-mail não estão configurados e não são chamados.
- **Sem prontidão de produção.** Hosting, TLS real, identidade, política de senha, backups validados, observabilidade e gates pendentes estão listados em `docs/readiness/2026-12-10-easypanel-package.md`.

### 9.1 Conta Master inicial (bootstrap)

Este procedimento cria a primeira conta. Em `customer`, use o nome real da pessoa autorizada; o pacote não inventa um nome de usuário. Não há seed e não há outra forma de criar usuário neste pacote.

**O que o job Customer cria, e só isso:** a organização informada explicitamente pelo operador e a primeira conta Customer. Cria também os nove perfis padrão e um evento de auditoria `bootstrap_initial_master` sem e-mail, nome ou senha. O usuário recebe exatamente o nome real informado pelo operador e ligado ao perfil Master canônico. O fluxo de criação do tenant sintético Evaluation não é usado por este Compose. Não cria contatos, pacientes, canais, filas ou conversas, não altera perfis existentes e não altera a matriz de permissões.

**Regras do job (`backend/dist/bootstrap-admin.js`, serviço `bootstrap-admin`):**

- Roda só com `COMPOSE_PROFILES=bootstrap`. Não é rota HTTP, não publica porta e a API não depende dele.
- O Compose base fixa `DOCTORSALE_BOOTSTRAP_MODE=customer`; confira o Compose mesclado/override do painel antes do deploy. O job usa os dados da organização informados pelo operador; slug, nome e tipo válidos são obrigatórios, sem valores de cliente presumidos. O modo Evaluation permanece disponível no código para fluxos locais/CI isolados, fora deste pacote EasyPanel.
- Exige `DOCTORSALE_BOOTSTRAP_CONFIRM=CREATE_INITIAL_MASTER`. Sem essa confirmação exata, não lê a senha e não conecta ao banco.
- Lê e valida o e-mail e a senha **somente** no ramo de banco vazio, depois da confirmação, da conexão, do bloqueio, da verificação de schema e da contagem de usuários e organizações. Senha mínima de 24 caracteres, máxima de 200 (o mesmo limite do endpoint de login). Com usuário presente, nem o e-mail nem o arquivo da senha são lidos, e nenhum hash é calculado. A mensagem de erro nunca mostra o valor recebido.
- Em um banco vazio `customer`, também lê `DOCTORSALE_BOOTSTRAP_ADMIN_NAME` somente após as verificações do banco. Exige de 2 a 120 caracteres e recusa nomes genéricos; com usuário existente, não lê esse campo. A avaliação mantém `Master` sintético.
- Usa o papel `doctorsale_migrator`, com as mesmas variáveis de banco do `migrate`. Não usa superusuário nem o segredo da API.
- Adquire um bloqueio consultivo não bloqueante. Se outra execução estiver em andamento, falha sem alterar nada.
- Se **qualquer usuário já existir**, sai com código `0` e evento `bootstrap_skipped`. Não altera nada e não lê nem redefine a credencial existente.
- Se existir **organização sem usuário**, falha com código `1` e pede investigação. Não apague linhas manualmente sem aprovação do coordenador.
- Cria tudo em **uma única transação**: ou tudo é criado, ou nada é.

**Procedimento de primeira inicialização:**

1. Confirme que o serviço `migrate` terminou com código `0` (seção 8) e que o `db` está saudável.
2. Na **aba secreta** do serviço, defina `DOCTORSALE_BOOTSTRAP_PASSWORD` com uma senha exclusiva de 24 a 200 caracteres, gerada fora do repositório (por exemplo, `openssl rand -base64 36`). Não cole a senha em chat nem em arquivo versionado.
3. Na aba **Environment**, defina `DOCTORSALE_BOOTSTRAP_ADMIN_EMAIL`, `DOCTORSALE_BOOTSTRAP_ADMIN_NAME` com o nome real do administrador autorizado, `DOCTORSALE_BOOTSTRAP_CONFIRM=CREATE_INITIAL_MASTER` e os campos `DOCTORSALE_BOOTSTRAP_ORG_*` conferidos com o cadastro/contrato aprovado. O Compose base define Customer para API/bootstrap/web; não defina um modo Evaluation neste projeto. Antes do deploy, confira o Compose mesclado do EasyPanel e seu override para assegurar que API, bootstrap, web e tags das imagens continuam Customer. Ative `COMPOSE_PROFILES=bootstrap` somente para essa execução.
4. Faça o deploy. `db`, `migrate`, `api` e `web` sobem normalmente, e o job `bootstrap-admin` roda uma vez depois de `db` e `migrate`.
5. **Verifique o job.** O log deve conter `{"event":"bootstrap_ok","state":"created"}` e o **código de saída deve ser `0`**. Se for `1`, leia a mensagem (ela não contém valores), corrija a causa e só então repita o deploy com o perfil ativo.
6. **Desative o perfil:** remova `COMPOSE_PROFILES` da aba Environment (ou deixe-o vazio).
7. **Remova as variáveis do bootstrap:** `DOCTORSALE_BOOTSTRAP_PASSWORD` (aba secreta), `DOCTORSALE_BOOTSTRAP_ADMIN_EMAIL`, `DOCTORSALE_BOOTSTRAP_ADMIN_NAME`, `DOCTORSALE_BOOTSTRAP_CONFIRM` e todos os `DOCTORSALE_BOOTSTRAP_ORG_*` (Environment). O Compose permanece fixado em Customer.
8. **Container one-shot:** em Compose local, desligar `COMPOSE_PROFILES` e redeployar manteve o container `bootstrap-admin` parado com saída `0`; o Compose não o removeu automaticamente. Se o EasyPanel o mantiver listado, remova somente o container parado desse serviço pelo painel. Não remova o projeto nem os volumes. Se a interface não permitir remover um container isolado, deixá-lo parado não impede a operação normal.

**Verificação local do fluxo publicado.** No clone limpo do commit `5f05a84`, a execução Compose com override temporário limitado a `127.0.0.1` confirmou `db`, `migrate`, `bootstrap-admin`, `api` e `web`: migrations concluídas, bootstrap saída `0`, health/readiness `200` e login sintético `200`. O perfil foi desativado e login/readiness continuaram `200`. Os containers, redes e volumes temporários foram removidos depois. Isso prova o Compose no Docker local, não a configuração do EasyPanel real.
8. Faça um novo deploy normal. O job não deve aparecer nem rodar.
9. Teste o login pelo domínio usando o slug do modo escolhido, o e-mail do passo 3 e a senha do passo 2.

O endpoint real `POST /api/auth/login` foi exercitado por teste focal com `buildApp`, banco PostgreSQL descartável, cookie Secure e senha de 200 caracteres (relatório r3 em `artifacts/qa/easypanel-package-20261210/bootstrap-report-20261210-r3.md`). Esse teste não abriu porta TCP e não substitui a validação no EasyPanel real.

Se o job rodar de novo com a conta já criada, ele sai com código `0` e `bootstrap_skipped`, sem efeito. Por isso o passo 6 e o passo 7 são obrigatórios depois do sucesso, mesmo que o job seja inofensivo em reexecução.

### 9.2 Conversão in-place do bootstrap Evaluation antigo

Use somente na instalação existente que falha com `Organização reservada de avaliação encontrada`. Mantém o mesmo projeto EasyPanel, banco, volume `pgdata` e volume `product_files`; não crie outro projeto e não remova volumes. A conversão preserva o hash de senha do Master, atualiza slug/nome da organização e identidade do Master, revoga as sessões e registra auditoria. O `org_type` existente é imutável e precisa coincidir com o valor informado.

O job recusa a conversão se houver mais organizações/usuários que o bootstrap inicial, se existir conflito de slug/e-mail, ou se detectar registros nas tabelas operacionais do tenant. Catálogos padrão, sessões, auditoria e `agent_presence` são tratados como estado de bootstrap/runtime; no momento da conversão as sessões são revogadas e a presença dos usuários é colocada offline. Nessa recusa, a transação é revertida e os logs mostram somente nomes de tabelas e contagens, sem conteúdo pessoal. Não remova a guarda Customer para contornar essa validação. O código não apaga dados; registros encontrados precisam ser revisados e tratados antes de repetir.

1. No serviço Compose **existente**, preserve o projeto e os volumes. Remova `COMPOSE_PROFILES=bootstrap` para que o job de bootstrap não rode neste deploy. Confirme que a imagem é Customer e que o serviço `migrate` usa o código que contém `customerPromotion`.
2. Na aba Environment, defina uma única vez:

   | Variável | Valor deste tenant |
   |---|---|
   | `DOCTORSALE_CUSTOMER_PROMOTION_CONFIRM` | `PROMOTE_EXISTING_EVALUATION_TO_CUSTOMER` |
   | `DOCTORSALE_CUSTOMER_ORG_SLUG` | `doctorsale` |
   | `DOCTORSALE_CUSTOMER_ORG_NAME` | `DoctorSale` |
   | `DOCTORSALE_CUSTOMER_ORG_TYPE` | `saude` (tipo atual; a conversão não muda classificação) |
   | `DOCTORSALE_CUSTOMER_ADMIN_EMAIL` | e-mail real de login do Master atual |
   | `DOCTORSALE_CUSTOMER_ADMIN_NAME` | nome real do Master autorizado |

   Esses valores identificam a organização e o administrador; não são segredos. Não coloque senha nesta etapa. A senha atual é preservada.
3. Faça deploy. O log de `migrate` deve terminar com `customerPromotion.state="promoted"`; `migrate` recusa atomicamente caso as precondições não sejam atendidas. O serviço `bootstrap-admin` pode aparecer por causa do perfil antigo, mas deve registrar `bootstrap_skipped` porque o Master existente foi preservado.
4. Confira que `api` e `web` ficam saudáveis. Tente o login com o slug `doctorsale`, o e-mail configurado e a senha atual. A conversão revoga sessões anteriores.
5. Depois do sucesso, remova `DOCTORSALE_CUSTOMER_PROMOTION_CONFIRM` e os cinco campos `DOCTORSALE_CUSTOMER_*` da aba Environment; remova também o perfil `bootstrap` e seus campos, se já não forem necessários. Faça um deploy normal e leia os logs de volta para confirmar `customerPromotion.state="not_requested"`.

Se a conta atual não autenticar depois da conversão, use o fluxo break-glass da seção 9.3; não repita a promoção nem apague o volume.

### 9.3 Recuperação break-glass de uma conta Master existente

Este procedimento é uma ferramenta operacional de último recurso, não um fluxo de rotina nem uma troca de senha pela interface. O job `reset-master-password` fica ausente no deploy normal e só é renderizado com `COMPOSE_PROFILES=account-recovery`. Ele aceita somente uma conta `Master` ativa identificada por e-mail exato e inequívoco, incrementa a versão da credencial, revoga todas as sessões daquela conta e registra `master_password_reset` sem e-mail ou senha. O campo de auditoria `by` recebe o identificador do operador informado no painel; ele é uma referência declarada, não uma autenticação independente do operador. Senhas novas são armazenadas com Argon2id; hashes scrypt legados continuam verificáveis.

**Não execute em produção sem janela autorizada, backup atual verificado e acesso aprovado ao EasyPanel.** Não executar este procedimento neste ambiente: a direção proibiu alterações no servidor. A ferramenta foi adicionada ao código e precisa chegar a uma versão revisada/publicada antes de estar disponível no painel.

1. Em uma janela aprovada, confirme o backup e o procedimento de restauração, identifique a conta Master pelo canal seguro e gere uma senha exclusiva de 24 a 200 caracteres fora do repositório.
2. Na aba secreta do serviço Compose, defina `DOCTORSALE_MASTER_RESET_PASSWORD`. Na aba Environment, defina `DOCTORSALE_MASTER_RESET_EMAIL` com o e-mail exato, `DOCTORSALE_MASTER_RESET_CONFIRM=RESET_MASTER_PASSWORD`, `DOCTORSALE_MASTER_RESET_OPERATOR` com o ID do operador/aprovador já registrado na mudança e `COMPOSE_PROFILES=account-recovery`.
3. Execute o job one-shot `reset-master-password` e confira saída `master_password_reset_ok` e código 0. A execução não revela os valores secretos. Em qualquer falha, não repita às cegas: preserve o erro sanitizado, confirme se a transação foi revertida e investigue.
4. Remova imediatamente `DOCTORSALE_MASTER_RESET_PASSWORD`, `DOCTORSALE_MASTER_RESET_EMAIL`, `DOCTORSALE_MASTER_RESET_CONFIRM`, `DOCTORSALE_MASTER_RESET_OPERATOR` e `COMPOSE_PROFILES`; volte ao deploy normal. Remova somente o container one-shot parado se o painel mantiver o job listado.
5. Entre com a nova senha e confirme que as sessões anteriores foram encerradas. Guarde o registro de auditoria; não registre a senha nem o e-mail em ticket, chat ou log.

O job não cria usuário, não muda permissões e não recupera uma conta ausente/inativa/ambígua. Se a pessoa perder acesso novamente, investigue o processo de identidade e operação em vez de reutilizar uma credencial compartilhada.

**Saídas possíveis do job** (nenhuma exibe senha ou e-mail):

| Situação | Código | Evento ou mensagem | Efeito no banco |
|---|---|---|---|
| Criada a conta Master | `0` | `bootstrap_ok` | 1 organização, 1 Master, 4 perfis padrão, 0 contatos |
| Já existe usuário (com ou sem e-mail e senha de bootstrap) | `0` | `bootstrap_skipped` | nenhum; nenhuma credencial lida |
| Confirmação ausente ou diferente | `1` | `bootstrap_refused`: confirmação ausente ou inválida | nenhum |
| E-mail ausente ou inválido (banco vazio) | `1` | `bootstrap_refused`: e-mail inicial ausente ou inválido | nenhum |
| Senha fora de 24–200 caracteres, ou segredo ausente (banco vazio) | `1` | `bootstrap_refused`: senha inicial ausente ou fora do tamanho, ou segredo ilegível | nenhum (transação revertida) |
| Organização sem usuário | `1` | `bootstrap_refused`: investigação necessária | nenhum |
| Schema não migrado ou desatualizado | `1` | `bootstrap_refused`: execute o `migrate` | nenhum |
| Outro bootstrap em andamento | `1` | `bootstrap_refused`: concorrente em andamento | nenhum |
| Falha de banco | `1` | `bootstrap_failed` com o código SQL | nenhum (transação revertida) |

**Riscos e pontos a confirmar no painel real:**

- **Credencial Master.** A senha inicial fica na aba secreta. Quem administra o painel pode lê-la. A conta tem controle integral do tenant de avaliação. Trate-a como descartável: use senha exclusiva e encerre a avaliação com a remoção do projeto (seção 11).
- **Sem troca de senha nesta entrega.** Nenhuma rota do produto altera a senha de um usuário. Qualquer rotação exige procedimento operacional separado.
- **Interpolação do Compose (ponto a confirmar, seção 4).** Se o EasyPanel não repassar a aba Environment à interpolação do Compose, `COMPOSE_PROFILES` e `DOCTORSALE_BOOTSTRAP_CONFIRM` ficam vazios. O job não roda ou recusa com código `1`, sem criar nada. Confirme no painel antes do passo 4.
- **Segredo montado.** Se o EasyPanel não repassar `DOCTORSALE_BOOTSTRAP_PASSWORD`, o arquivo `initial_admin_password` fica vazio. Em banco vazio, o job recusa com código `1`, sem criar nada. Em reexecução com usuário presente, o job sai com código `0`, porque não lê o segredo. Não há guarda de shell no serviço: a validação ocorre só no CLI.

**Estado da verificação.** O comportamento do job foi verificado em PostgreSQL 16 descartável (testes de integração) e em containers `node:22-alpine` com o build compilado, com saídas `0` e `1` como descrito acima. O fluxo **não** foi executado no EasyPanel real. Relatórios e hashes estão em `artifacts/qa/easypanel-package-20261210/`.

## 10. Atualização, backup, restore e rollback

### 10.1 Atualização (deploy de nova versão)

1. Faça backup (10.2) antes de qualquer deploy.
2. Confirme o commit a implantar no repositório e a branch no painel.
3. Dispare o deploy. O `migrate` roda antes da API: aplica apenas migrações ainda não registradas em `schema_migrations`, sob bloqueio consultivo (`pg_advisory_lock`), e sai com erro se alguma falhar.
4. Verifique os logs de `migrate` (`migrate_ok` ou `migrate_failed`) e o `/api/health/ready`.

As migrações são **somente para frente**: não há script de desfazer. Por isso o backup antes do deploy é obrigatório.

### 10.2 Backup (somente leitura no banco)

Dump lógico do banco (formato custom, com dono e grants), executado dentro do serviço `db`:

```sh
pg_dump -U postgres -d doctorsale -Fc
```

A saída deve ir para um **destino externo ao container e ao volume `pgdata`**. Gravar `doctorsale-<data>.dump` no diretório de trabalho do container não serve: o sistema de arquivos do container é efêmero e o arquivo some ao recriar o serviço. Um caminho possível é redirecionar a partir de um host de confiança do operador: `docker exec -i <container-do-db> pg_dump -U postgres -d doctorsale -Fc > doctorsale-<data>.dump`. **Não verificado no EasyPanel:** o acesso ao container, a autenticação local do `pg_dump` (padrão da imagem oficial) e o redirecionamento dependem do ambiente. Guarde o arquivo fora do host de trabalho, em local com acesso restrito. **O dump contém dados pessoais e de saúde (mesmo que sintéticos na avaliação). Trate-o como dado sensível.** O `.gitignore` ignora `*.dump`, mas isso não impede cópia manual.

Backup dos arquivos de Produtos (com a API parada): copie o conteúdo do volume `product_files` (montado somente na API, em `/var/lib/doctorsale/product-files`) para destino externo, pelo mecanismo de backup de volume aprovado pelo operador. **Não validado no EasyPanel.** Faça o backup do banco e dos arquivos na mesma janela, com a API parada.

### 10.3 Restore (teste em projeto separado, não validado)

Não restaure por cima do banco em uso. Faça o teste em **outro projeto EasyPanel**, com volumes novos e segredos próprios. **Este procedimento não foi executado nesta entrega.** A sequência abaixo é uma proposta a validar no projeto de teste antes de qualquer uso real.

Regras de integridade:

- **Não use `--no-owner` nem `--no-acl`.** Eles descartam o dono dos objetos (`doctorsale_migrator`) e os grants para `doctorsale_app`. O `migrate` cria esses papéis, transfere o dono do banco e do schema e concede `CONNECT` ao papel da API (`backend/src/migrate.ts`); um restore sem dono e sem grants deixa o schema incompatível com o código.
- **Os papéis precisam existir antes do `pg_restore`**, senão os `OWNER TO` e `GRANT` falham. O `migrate` cria os papéis, mas também aplica migrações. Por isso a ordem é o principal ponto a validar. Uma sequência candidata: (a) `db` com volume vazio; (b) `migrate` uma vez, criando papéis e schema; (c) `pg_restore --clean --if-exists --exit-on-error` com dono e grants do próprio dump. A opção `--clean` apaga objetos existentes do banco de teste, por isso só vale em projeto de teste vazio.
- Restaure como superusuário `postgres`, sem `--no-owner`, com `--exit-on-error` para parar no primeiro erro. A autenticação local do container é padrão da imagem oficial e não foi verificada aqui.
- O arquivo de dump deve estar **fora do container**: por exemplo, enviado a partir do host de confiança com `docker exec -i <container-do-db> pg_restore ... < doctorsale-<data>.dump`. Não copie o dump para o volume `pgdata` nem para o sistema de arquivos do container.

Verificação obrigatória antes de qualquer uso:

1. Compare dono e grants do banco restaurado com a origem (`\dn+`, `\dt+` e `\dp` no `psql`). Registre a comparação sem colar dados em chat.
2. Rode `migrate` de novo: deve sair com código `0` e não reaplicar migrações já registradas em `schema_migrations`.
3. `/api/health/ready` deve responder com a última migração do código.
4. Só depois de validado, decida em janela aprovada se o restore substitui o ambiente original.

Não há RPO/RTO definidos.

### 10.4 Rollback

- **Código:** volte o serviço para o commit anterior no EasyPanel e redeploy.
- **Banco:** como as migrações não têm reversão, um rollback de código que já aplicou migração nova **exige restaurar o backup feito antes do deploy** (10.3, procedimento não validado). Código antigo sobre schema novo não é garantido.
- Se o `migrate` falhar, a API não sobe. Corrija a causa (segredo, conectividade, migração) e redeploy; migrações já aplicadas não são repetidas.

## 11. Remoção segura

1. Faça backup completo (10.2 e arquivos) e guarde-o.
2. Pare o serviço `web` e a `api` primeiro, para bloquear escrita.
3. Remova o domínio do serviço `web` no EasyPanel.
4. Remova o serviço Compose. **Antes de apagar volumes**, confirme com o coordenador: apagar `pgdata` e `product_files` é irreversível.
5. Só depois da confirmação, remova os volumes do projeto (`pgdata`, `product_files`) pelo painel, e não por comando amplo.
6. Revogue o acesso do EasyPanel ao repositório privado, se ele for descontinuado.

Remover o projeto sem backup perde os dados de avaliação.

## 12. Validação sintática deste pacote

```sh
sh deploy/easypanel/validate-compose.sh [caminho-do-compose]
```

O script valida o `compose.yaml` com valores sintéticos gerados em memória, sem gravar em disco e sem criar containers, redes ou volumes. Ele checa o caso feliz, a ausência de `PUBLIC_ORIGIN` (que precisa aparecer na mensagem do Compose), as regras estáticas e o healthcheck TCP do `db`. Também lê, sem criar nada, os serviços e perfis renderizados (`bootstrap-admin` só com `COMPOSE_PROFILES=bootstrap`) e os volumes `pgdata` e `product_files`. Por fim, confere a topologia de rede no render com perfil `bootstrap`: `api` só em `backend`; `web` em `edge` e `backend`; só `web` em `edge`; `backend` com `internal: true`. Requer o Docker Compose v2 e o `openssl` locais. Recusa com código 1 se o `openssl` estiver ausente ou não gerar os valores sintéticos, e se os Dockerfiles de `backend/` e `frontend/` não existirem ao lado do arquivo, porque o `config` os renderiza mesmo inexistentes. Não testa a interpolação do EasyPanel. Os guardas de QA (`scripts/verify-local.sh` e `backend/scripts/init-qa-db.js`) têm testes negativos isolados em `sh scripts/test-release-guards.sh`. Cada falha é registrada e o código de saída é 1; o script não depende de `set -e`. O argumento opcional serve apenas para testes de falha forçada, com cópias fora do repositório.

O script isoladamente não prova build, execução, migração, deploy no EasyPanel, nem prontidão de produção. Build oficial e smoke de execução local foram verificados separadamente e registrados em [`2026-12-11-easypanel-github-validation.md`](../../docs/readiness/2026-12-11-easypanel-github-validation.md). O painel EasyPanel real continua sem teste.
