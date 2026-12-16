# CTT-13 · revogação concorrente no acesso a fotos privadas

Data: 2026-12-16  
Escopo: `backend/src/contact-photos.ts` — leitura, preParsing/upload, pré-varredura, reserva, finalização e exclusão.

## Resultado

As rotas agora adquirem o lock compartilhado de acesso dentro da transação, recarregam usuário/perfil/grants/`contact_view` e revalidam `contact.read` ou `contact.write` antes de consultar o contato/objeto. Upload repete a validação antes do parse, scanner, reserva e finalização depois do storage externo. A leitura mantém lock e transação durante a obtenção/validação dos bytes, liberando antes de enviar a resposta. As verificações de tenant e escopo do contato continuam aplicadas. Nenhum grant foi alterado.

## Limites da evidência

Revisão estática; `git diff --check` passou. Nenhum teste foi adicionado/executado localmente. Fixtures existentes de upload receberam dados sintéticos para modelar o acesso efetivo. CI do código `3c2cc6a` passou 5/5 no push `49742199710` e PR `49742206532`; os testes existentes não demonstram especificamente a interleaving de revogação. CTT-13 conserva seu status no mapa e primeiro cliente permanece NÃO LIBERADO. Servidor/EasyPanel/DNS/banco/volumes intocados.
