# GATE-03 · Cloudflare e EasyPanel: rate limit e proteção da origem

**Status:** procedimento preparado para homologação pelo responsável pelo deploy. Não aplicado na conta Cloudflare, no EasyPanel, no firewall, no host ou em outros serviços.

## Fatos confirmados no candidato

- O login público é `POST /api/auth/login`; credenciais inválidas retornam HTTP 401. O endpoint pode retornar 429 por limite interno de conta ou capacidade.
- O limite interno persistente é por HMAC de organização/e-mail. A migration 0094 reduz exaustão por identidades inexistentes, mas não limita por endereço de origem.
- Fastify configura `trustProxy: false`. O Nginx do container `web` encaminha `/api/` para `api:3000`, e somente `web` está conectado à rede `easypanel`.
- O IP `2.25.146.62` respondeu diretamente fora da Cloudflare em verificações somente de leitura de 2026-12-17. Portanto uma regra somente na Cloudflare não protege contra bypass direto.
- O host é compartilhado com outras aplicações. Uma regra de firewall ou TLS aplicada globalmente ao proxy/host pode afetá-las.

## 1. Configurar o rate limit sem cruzar para outros hosts

No painel Cloudflare, confirmar a zona, o plano e que `doctorsale.com.br` está proxied. Criar a regra no escopo desta zona/hostname, com expressão equivalente a:

```text
http.host eq "doctorsale.com.br" and
http.request.uri.path eq "/api/auth/login" and
http.request.method eq "POST"
```

Usar `IP` (ou `IP with NAT support` quando disponível) como característica de contagem. Nunca usar somente `X-Forwarded-For` ou outro cabeçalho controlado pelo cliente como identidade.

A disponibilidade das partes da expressão depende do plano Cloudflare: Free permite `Path`, Pro permite `Host`/`URI`/`Path`, e Business inclui `Method` e `Source IP`. No Free, a expressão não pode isolar host/método; como a zona pode conter outros serviços, não criar uma regra de caminho genérico até confirmar que ela não afeta outros hosts. Consultar a matriz atual de [disponibilidade de campos e características](https://developers.cloudflare.com/waf/rate-limiting-rules/).

Se o plano permitir uma expressão de contagem, contar respostas HTTP 401 para `/api/auth/login` em vez de todos os requests. Isso reduz falsos positivos de usuários que entram com sucesso. Se o plano não permitir contar status de resposta, a regra contará requests do endpoint; escolher o limite somente após analisar tráfego legítimo, inclusive usuários atrás de NAT compartilhado. Não adotar automaticamente os números dos exemplos da Cloudflare.

Homologar primeiro em modo de log, se disponível, e observar pelo menos um ciclo representativo de uso. Em seguida ativar mitigação curta e progressiva. Como o cliente é uma API, preferir `Block` com resposta JSON HTTP 429 (formato default documentado) em vez de Managed Challenge, que pode retornar um desafio incompatível com `fetch`/JSON. Verificar no navegador que a interface interpreta 429 de forma compreensível e oferece nova tentativa após o período de mitigação. Ajustar o limite com base nos eventos e no uso real; não inferir um limiar de produção sem essa linha de base.

A Cloudflare informa que rate limiting não é um contador exato: pode haver alguns segundos de atraso e requests excedentes podem chegar à origem antes da mitigação. Tratar esta regra como defesa de borda, junto com o limite de conta existente, e não como o único controle.

## 2. Bloquear bypass ao origin sem interromper outras aplicações

Escolher uma barreira que alcance somente `doctorsale.com.br` ou comprovar que a regra global cobre corretamente todos os serviços do host:

1. **Opção preferencial para isolamento:** Cloudflare Tunnel dedicado ao hostname DoctorSale, roteado ao upstream interno correto. Requer serviço/configuração no servidor e mudança de rota; validar o hostname sem interromper a rota atual antes de qualquer corte.
2. **Authenticated Origin Pulls (AOP):** habilitar verificação mTLS no terminador TLS. Preferir certificado por zona/hostname e validar a cadeia/identidade exata. O certificado global AOP confirma tráfego da rede Cloudflare, mas não que a requisição passou pela zona desta conta. O EasyPanel pode terminar TLS em proxy compartilhado; não habilitar AOP global sem comprovar seu impacto nas outras aplicações.
3. **Allowlist dos IPs Cloudflare no firewall:** aceitar somente se o inventário confirmar que todos os serviços que usam as portas afetadas passam pela Cloudflare e existe procedimento de reversão testado. Como o IP/host é compartilhado, uma regra de entrada ampla pode derrubar serviços que usam DNS direto ou outro proxy. A allowlist de IP sozinha também não autentica a zona Cloudflare.

As opções e limitações acima seguem a documentação Cloudflare sobre [proteção de origin](https://developers.cloudflare.com/fundamentals/security/protect-your-origin-server/) e [AOP](https://developers.cloudflare.com/ssl/origin-configuration/authenticated-origin-pull/explanation/). Este documento não autoriza aplicar regras no host; preservar a restrição de não tocar nos serviços existentes.

## 3. Critérios de aceite depois da configuração

Executar somente durante uma janela de homologação aprovada e com requests sintéticos:

- Pelo domínio público, `GET /api/health/ready` responde e identifica a migration da candidata; TLS, HSTS, CSP, cookies e proxy correspondem ao candidato.
- Pelo IP público com SNI/Host DoctorSale, acesso externo direto não obtém a aplicação nem readiness; a rota normal via Cloudflare continua funcional.
- Um pequeno lote de tentativas com identificador/e-mail sintéticos no endpoint de login produz eventos para a regra correta e bloqueio HTTP 429 no limiar configurado; tentativas bem-sucedidas não contam se a regra tiver contagem por 401.
- O rate limit não captura outros hostnames da zona; as outras aplicações hospedadas permanecem acessíveis por suas rotas habituais.
- A equipe registra a regra, expressão, característica, limiar, mitigação, plano Cloudflare, evidência dos eventos, comportamento 429, teste de acesso direto e read-back das outras rotas.
- Alertas de eventos da regra e de indisponibilidade/reinício do container DoctorSale têm um destino operacional confirmado. Eventos sem destinatário ou apenas métricas não fecham o requisito de resposta.

## Estado

GATE-03 continua aberto até os critérios acima serem lidos de volta no ambiente publicado. A execução deste runbook requer configuração do hosting e não é provada por CI. Não foi feito login, tráfego de teste, escrita remota, alteração de DNS/firewall/EasyPanel/containers/volumes, nem mudança nos outros serviços.
