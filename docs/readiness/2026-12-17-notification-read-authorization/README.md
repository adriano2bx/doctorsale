# Autorização da caixa de notificações de atividades · 2026-12-17

Status: revalidação de grants implementada para a leitura sensível; CI push/PR passou; revisão semântica global continua aberta.

## Conteúdo

- [`reports/NOTIFICATION-INBOX-AUTH-REVIEW.md`](reports/NOTIFICATION-INBOX-AUTH-REVIEW.md): achado, correção, evidência e limites.
- [`evidence/MANIFEST.md`](evidence/MANIFEST.md): revisão de origem e recibos de CI.

O GET continua limitado ao destinatário da notificação, tenant e `contact_view`. A resposta sem `contact.sensitive.read` continua vazia. A revisão não altera o estado de CTT-21 ou PRM-R5 e não certifica outros tipos de notificação.
