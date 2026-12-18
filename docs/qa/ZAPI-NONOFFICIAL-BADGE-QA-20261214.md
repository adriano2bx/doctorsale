# C-16 · aviso de integração Z-API · 2026-12-14

## Resultado local

A linha Z-API no catálogo de provedores mostra o selo acessível **“Não oficial”** e um aviso de risco. O aviso não oferece ativação ou conexão. Meta Cloud não recebe esse selo/aviso. O teste usa respostas sintéticas e não faz chamadas a provedores, backend ou banco.

## Evidência

- `tests/e2e/zapi-not-official-ui.test.mjs`: Chrome headless/CDP, 1/1 aprovado.
- Build do frontend em Node 22: aprovado.
- Logs, hashes de fontes e manifesto: `artifacts/qa/20261214T104500Z-c16-zapi-ui/`.

C-16 fica **PRONTO localmente**. Isso valida apenas o aviso visual e a ausência de ação na linha Z-API. A integração real, seus termos, segurança e homologação permanecem GATED em BL-08. Não houve acesso ou escrita em produção, servidor, EasyPanel, DNS ou GitHub remoto.
