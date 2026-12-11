Objetivo: revisão independente e read-only do backend DoctorSale para localizar outros caminhos de escalada de privilégios além das rotas `/api/access/profiles` e `/api/access/users`, considerando a decisão local PRM-R6 em `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md`.

Escopo de leitura: `backend/src/`, `backend/migrations/`, testes `backend/test/` e decisões/documentos de permissão pertinentes. Não editar arquivos.

Entregável: relatório conciso com cada rota/função suspeita, permissões exigidas, como um chamador poderia ampliar suas permissões/dados, condição de exploração, evidência por caminho/linha e correções/validações propostas. Diferencie vulnerabilidade confirmada de hipótese e de regra ainda pendente.

Aceite: revisar todos os endpoints mutáveis que alteram perfis, usuários, grupos, canais, filas ou relações de escopo; confirmar se tenant/RLS, Master-only, grants e caches de sessão impedem ou permitem bypass; não declarar cobertura completa sem listar os caminhos revisados.

Proibições: sem edição, testes, SQL, Docker/runtime ou acesso ao volume principal; sem dados reais; sem alterar documentos/labels, APIs, integração, credenciais, deploy ou remotos. Nenhuma conclusão pode converter proposta normativa em requisito sem verificar decisão delegada.

Placement: this machine (local), motivo: o usuário autorizou desenvolvimento e coordenação local neste projeto.
