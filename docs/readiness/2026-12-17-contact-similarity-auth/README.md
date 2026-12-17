# Autorização da busca de contatos semelhantes · 2026-12-17

Status: correção e regressão focal enviadas à branch; validação CI em andamento. A auditoria semântica global continua aberta.

## Conteúdo

- [`reports/CONTACT-SIMILARITY-ACCESS-REVIEW.md`](reports/CONTACT-SIMILARITY-ACCESS-REVIEW.md): achado, correção, evidência e limites.
- [`evidence/MANIFEST.md`](evidence/MANIFEST.md): origem da revisão e hashes.

A alteração revalida grants e `contact_view` atuais sob lock antes de comparar dados. Ela não altera grants aprovados, regras de correspondência ou decisões REC/PROP.
