# CTT-22 · revogação concorrente no acesso a documentos privados

Data: 2026-12-16  
Escopo: tipos documentais, listagens, preflight do upload, finalização e rotas de metadados/bytes/exclusão em `backend/src/contact-documents.ts`.

## Resultado

Rotas de leitura e gravação agora tomam o lock compartilhado de acesso dentro da transação, recarregam usuário/perfil/grants/`contact_view` e revalidam `contact.read`, `contact.sensitive.read` e, para alterações, `contact.write`. A visibilidade efetiva é usada para proprietário de contato/empresa e para localizar o documento.

No upload, o hook `preParsing` continua barrando antes de materializar o payload e agora usa acesso atual; preflight após parsing, criação de registro pendente S3 e finalização após scanner/storage revalidam sob lock novamente. Se o grant/perfil/visão for revogado durante scanner ou escrita externa, não há finalização visível; o caminho de compensação já existente remove arquivo local ou enfileira a limpeza do objeto pendente. A leitura de bytes segura o lock e a transação até obter o conteúdo. Exclusão continua usando quarentena local ou fila de remoção S3. Nenhuma permissão/grant foi alterado.

## Limites da evidência

Revisão estática dos caminhos de acesso, lock, compensação de storage e escopo. `git diff --check` passou. Nenhum teste foi adicionado nem executado localmente. A fixture existente foi completada com usuário/perfil/grants sintéticos para exercitar o contrato da revalidação. CI do código `3c2cc6a` passou 5/5 no push `49742199710` e PR `49742206532`; cobre regressões existentes, mas não prova especificamente a interleaving entre revogação e upload/download. `semantic_authorization_reviewed:false`; CTT-22 permanece PARCIAL por armazenamento/antimalware comercial, OCR/alertas, retenção e gates de privacidade. Primeiro cliente NÃO LIBERADO. Nenhuma alteração em servidor/EasyPanel/DNS/banco/volumes.
