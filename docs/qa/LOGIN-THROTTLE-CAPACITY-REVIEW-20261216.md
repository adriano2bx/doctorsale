# GATE-03 · revisão de capacidade do limitador de login

Data: 2026-12-16  
Status: bloqueador de release identificado; exige homologação/configuração no hosting confiável.

## Evidência no candidato

- Migration `0041_login_throttle.sql` define `max_failures=5`, janela de 900.000 ms e `max_keys=10.000`.
- `/api/auth/login` calcula digest HMAC de slug/e-mail e chama `login_throttle_reserve` antes de consultar se organização ou conta existem. Isso protege identidade contra enumeração, mas cria uma chave para cada combinação sintaticamente válida.
- Ao atingir `max_keys`, a função retorna `saturated`; a API converte para 503 fail-closed sem verificar senha. Assim, pedidos sem conta real podem preencher a capacidade e negar login a todos os clientes até a limpeza recuperar espaço.
- O código tem quatro vagas de verificação de senha por processo, mas não há limitação confiável por origem observada na aplicação/Nginx. `X-Forwarded-For`/IP recebido não deve ser confiado sem validação do proxy confiável. O limite por conta também permite bloqueio direcionado após cinco senhas incorretas por 15 minutos.

## Decisão de segurança

GATE-03 deve permanecer bloqueado até homologar um limite por origem no edge/proxy que identifique o cliente real, confirmar que o origin não pode ser contornado com cabeçalhos forjados e definir alerta/monitoramento de saturação. Pode-se então calibrar capacidade/retention do throttle com carga real e comportamento de recuperação. Não alterei Cloudflare, Nginx, servidor ou regra de senha sem evidência do proxy e da infraestrutura. Não relaxar o fail-closed: isso poderia permitir bypass do controle de senha.

## Limites

Esta é revisão estática; nenhum teste de carga ou leitura autenticada foi executado. `backend/test/login-throttle.test.ts` já cobre concorrência com `max_keys=2`, prova que o teto é aplicado (2 reservas aceitas, 10 saturadas) e restaura a fixture; essa proteção confirma o comportamento de fail-closed, mas não mitiga o uso por atacante nem cobre limitação por origem. O finding está confirmado por código/configuração e migração, sem tentativa de saturar serviço. O domínio continua em avaliação e o servidor deve permanecer intocado conforme instrução expressa. Primeiro cliente NÃO LIBERADO.
