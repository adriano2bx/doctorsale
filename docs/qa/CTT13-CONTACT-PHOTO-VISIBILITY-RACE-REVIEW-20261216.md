# CTT-13 · concorrência entre escopo e foto privada

Data: 2026-12-16  
Status: correção candidata; CI pendente.

## Achado

`GET /api/contacts/:contactId/photo` validava `contact_view`, encerrava a transação e só depois lia os bytes da foto. A troca do responsável nesse intervalo poderia revogar a visibilidade durante uma leitura já autorizada.

## Alteração candidata

A rota mantém `FOR UPDATE` na linha do contato durante a consulta da foto, leitura do provider/arquivo e verificação do tamanho. O lock é liberado antes do envio HTTP; a resposta continua com `Cache-Control: no-store`.

## Limites

Nenhum teste local foi executado. A validação automatizada do CI está pendente. Não foram usados dados reais nem alterados servidor, EasyPanel, DNS ou serviços. O primeiro cliente continua NÃO LIBERADO.
