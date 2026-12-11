# QA local · CTT-14 consentimento promocional

## Resultado

Implementação local do registro manual de consentimento e revogação, com opt-in por padrão, histórico append-only e escopo por organização. Não há coleta automática de aceite de WhatsApp/chatbot, campanhas nem bloqueio de envio promocional porque os módulos e provedores correspondentes ainda não existem neste recorte.

## Evidências

- PostgreSQL 16 descartável em tmpfs: migrations `0001`–`0020` e seed sintético concluídos.
- E2E `contact-marketing-consent.test.mjs`: 1/1; estado inicial sem consentimento, canal obrigatório, concessão, operação idempotente, revogação, histórico, atualizações concorrentes, usuário sem escrita (403) e acesso cross-tenant (404).
- `db-checks`: 19/19; RLS habilitado e runtime sem privilégio `UPDATE`/`DELETE` na tabela de eventos.
- Unitários backend: 17/17; builds backend e frontend aprovados.
- Chrome headless em 1440×900: estado inicial, ação pela UI e estado concedido/histórico revisados; sem overflow horizontal. Capturas e manifesto em `artifacts/qa/2026-12-07-ctt14-visual/`.
- Compose principal não recebeu migration ou restart; schema continua 0003.

## Limites e segurança

- O ator declara que confirmou o consentimento fora do sistema; não se grava texto livre ou prova documental.
- Sem evento, o contato não tem consentimento. Campanhas reais ainda não estão disponíveis para aplicar o filtro de público elegível.
- Canal guardado no evento é o canal declarado para a coleta (`WhatsApp`, `Chatbot` ou registro manual); não prova recebimento pelo provedor.
- Eventos registram ator, data, canal e estado; a aplicação pode inserir e ler, sem alterar ou apagar o histórico.
