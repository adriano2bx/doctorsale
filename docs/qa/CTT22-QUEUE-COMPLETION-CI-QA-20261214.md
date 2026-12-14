# CTT-22 · sincronização do teste de compensação · 2026-12-14

O CI do commit documental `237c39b` teve uma execução de backend com 963/964: o teste `enfileira e apaga objeto parcial após falha do provider put` observava o mock registrar `delete()` antes de `complete_private_object_deletion()` remover a linha da fila no PostgreSQL. A execução paralela de PR no mesmo commit passou; o comportamento observado identifica uma corrida de sincronização do teste, não falha confirmada do código de compensação.

Ajustei `backend/test/contact-documents-s3-integration.test.ts` para aguardar ambos os sinais: a exclusão no object store falso e ausência do item correspondente na fila. Mantido timeout de 15 s e asserts explícitos em caso de expiração. Nenhum código de runtime foi alterado.

No commit `7cd3f359f95db01155b763822129d6e80620105b`, CI push run 49335105181 e CI PR run 49335119293 passaram cinco jobs; backend Node 22 + PostgreSQL 16: **964/964**, zero falhas e zero skips em cada execução. Frontend, secret scan, OCI/SBOM e EasyPanel Compose guards também passaram.
