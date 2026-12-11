# QA local — similaridade de contatos (EML-14)

**Data:** 2026-12-07 (America/Sao_Paulo)  
**Escopo:** alerta de similaridade para nome, e-mail, celular e CPF durante cadastro manual e entrada simulada; segurança de dados sensíveis, isolamento por organização e corridas concorrentes.  
**Ambiente:** PostgreSQL 16 descartável em tmpfs, migrations 0001–0014, seed sintético e API isolada na porta 13001. O Compose principal não foi usado nem alterado.

## Evidências

- `backend/`: build aprovado e unitários **17/17**.
- `frontend/`: typecheck e build Vite aprovados.
- Migrations `0001`–`0014` aplicadas do zero e seed concluído. A migration 0014 habilita `pg_trgm`, cria índices GIN para os campos pesquisados e função de normalização de nomes.
- E2Es focais de EML-14, filtros, e-mail Individual/Coletivo, primeiro contato, opções CTT-09 e jornada de atendimento: **20/20 aprovados**.
- Cobertura EML-14: quatro motivos em um único candidato; nenhum e-mail, CPF ou telefone integral na resposta; organização isolada; bloqueio antes do cadastro; confirmação explícita; concorrência (uma criação vence e a seguinte recebe aviso); entrada simulada com opção de vincular candidato ou criar outro contato após confirmação.
- Telefone/CPF só são candidatos quando têm o mesmo comprimento e diferem em um dígito; CPF só entra na comparação com `contact.sensitive.read`. ID, nome e telefone mascarado do candidato só aparecem com `contact.read`.
- Revisão visual em Chrome headless com seed sintético: Configurações › Listas de contatos e alerta de cadastro semelhante em 1600×1000; alerta também conferido em viewport compacto 760×900. A inspeção encontrou nomes de opções comprimidos em colunas; CSS corrigido para linhas de largura total e revisto nas capturas posteriores. Sem exceções JavaScript no fluxo capturado. Manifesto e screenshots em `artifacts/qa/2026-12-07-eml14-visual/`.
- O alerta inbound da entrada simulada foi revisado visualmente em Chrome headless nos viewports 1600×1000 e 760×900: causas, telefone mascarado e ações “Vincular a este contato”/“Criar contato separado mesmo assim” ficaram legíveis, sem sobreposição. Capturas e manifesto em `artifacts/qa/2026-12-07-eml14-visual/`. A integração com recebimento real de Meus E-mails continua ausente.
- `git diff --check`, `sh -n scripts/verify-local.sh` e hashes normativos verificados. Compose principal segue saudável em schema `0003_supervisao_role`; não recebeu migrations nem reinício.

## Comportamento implementado e limites

- Cadastro manual executa preflight, mostra os candidatos e as razões, e o servidor repete a verificação sob lock por organização antes de gravar. O usuário pode abrir o candidato (com permissão) ou confirmar a criação separada. O sistema nunca mescla registros automaticamente.
- A entrada simulada retorna `409 similar_contact`; a pessoa pode associar a conversa a um contato encontrado ou confirmar um novo cadastro.
- Limiares locais: nome por trigrama ≥0,82; e-mail ≥0,70; celular/CPF com uma diferença numérica. Esses limiares servem para sugerir revisão; não são decisão de produto nem política de deduplicação definitiva.
- O fluxo de recebimento e identificação de remetente no módulo real Meus E-mails não existe ainda. Portanto, a parcela de EML-14 ligada ao e-mail de entrada continua pendente.
- `pg_trgm` é requisito técnico da migration local. Como banco e arquitetura de produção não foram aprovados, sua disponibilidade/operacionalização no banco-alvo continua gate; nenhuma extensão foi instalada no Compose principal.
O objetivo amplo de funcionamento de nível de produção continua aberto; estes testes comprovam apenas os caminhos cobertos com dados sintéticos.
