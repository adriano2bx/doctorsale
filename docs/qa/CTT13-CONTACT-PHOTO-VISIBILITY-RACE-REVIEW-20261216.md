# CTT-13 · concorrência entre escopo e foto privada

Data: 2026-12-16  
Status: correção validada no CI em Node 22 + PostgreSQL 16.

## Achado

`GET /api/contacts/:contactId/photo` validava `contact_view`, encerrava a transação e só depois lia os bytes da foto. A troca do responsável nesse intervalo poderia revogar a visibilidade durante uma leitura já autorizada.

## Alteração candidata

A rota mantém `FOR UPDATE` na linha do contato durante a consulta da foto, leitura do provider/arquivo e verificação do tamanho. O lock é liberado antes do envio HTTP; a resposta continua com `Cache-Control: no-store`.

## Limites

Nenhum teste local foi executado. CI de push `49699370537` e PR `49699379353` passou 5/5 jobs em cada, incluindo typecheck/build e suíte backend PostgreSQL completa, Compose, scans OCI e proxy smoke. Não foram usados dados reais nem alterados servidor, EasyPanel, DNS ou serviços. O primeiro cliente continua NÃO LIBERADO.
