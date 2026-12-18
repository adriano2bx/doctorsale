# CTT-22 · concorrência entre escopo e download privado

Data: 2026-12-16  
Status: correção validada pelo CI em Node 22 + PostgreSQL 16.

## Achado

`GET /api/documents/:id/content` lia os metadados sob o escopo de `contact_view`, encerrava a transação e só depois obtinha os bytes do provider/arquivo. Nesse intervalo, o responsável do contato poderia mudar e retirar a visibilidade do solicitante enquanto o download já autorizado ainda prosseguia.

## Alteração candidata

O handler agora bloqueia a linha do contato/empresa com `FOR UPDATE` usando a mesma regra de visibilidade e mantém a transação até concluir a leitura e validar o tamanho dos bytes. O envio HTTP ocorre após liberar o bloqueio. A leitura do provider S3 possui timeout configurado de até 15 segundos.

## Limites da evidência

Nenhum teste foi executado localmente nesta revisão. O CI de push `49698684358` e PR `49698692265` passou 5/5 jobs em cada, incluindo typecheck/build e suíte backend completa em PostgreSQL; os dois builds/scans OCI e o runtime smoke também passaram. Não houve dados reais, acesso ou alteração de servidor, EasyPanel, DNS, serviços ou domínio público. A prontidão global do primeiro cliente continua aberta.
