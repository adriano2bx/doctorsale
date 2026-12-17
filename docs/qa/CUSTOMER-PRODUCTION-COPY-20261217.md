# Textos de interface para uso Customer

Data: 2026-12-17  
Status: revisão estática; CI dos ajustes de código aprovado; CI da reconciliação documental pendente. Sem alteração no servidor.

## Achados e correções

- A dica acessível e o `title` da seção Canais em builds Customer herdavam o texto de avaliação “configuração local simulada”. Agora a dica orienta consultar o estado dos provedores na própria seção, sem afirmar uma conexão ou desconexão estática.
- A nota de estoque dizia que ERP e baixa automática não existiam “neste ambiente local”. Agora informa que ainda não estão disponíveis nesta versão.
- O erro de rede de Flows mencionava “API local”. O texto agora é válido tanto em desenvolvimento quanto em produção.

CI push/PR `50088551993`/`50088565677`: 5/5 jobs cada. As limitações de integração continuam explícitas. Nenhum dado de negócio foi criado ou modificado. Revisão estática; nenhum teste ou build executado localmente.

## Aditivo · textos de produção e escopo do inventário

- CONFIG/Atividades/Flows/Contatos não descrevem registros persistidos como “locais” nem chamam a aplicação de “MVP local”; limitações de integrações e ações ainda indisponíveis seguem declaradas como limitações desta versão.
- Módulos ainda não implementados informam que não exibem nem alteram dados; removida da tela a referência interna a `docs/product`.
- Listas Inteligentes agora descreve corretamente o comportamento observado no código: publicação congela uma revisão, o link público é emitido separadamente e nenhuma mensagem é enviada. A implementação possui a rota `/oferta` e endpoint público com bearer no fragmento; o texto anterior dizia incorretamente que não havia página pública.
- A busca estática por contatos sintéticos encontrou-os em `backend/src/seed.ts`; `seed()` recusa `NODE_ENV=production`, modo customer e execução sem `DOCTORSALE_SEED=1`. O bootstrap reserva a organização sintética para modo evaluation e exige nome/identidade informados em customer. Isso confirma as guardas observadas no código, mas não substitui varredura dinâmica nem prova do estado publicado.
- Escopo deste aditivo: strings de interface nos módulos consultados e ocorrências sintéticas pesquisáveis no frontend/backend. Auditoria integral de dados sintéticos, execução completa em customer e validação do deploy continuam abertas. Não houve alteração em registros, servidor ou no mockup preservado.
- CI do código commit `793d077`: push `50090936774` e PR `50090945780` passaram 5/5 jobs cada (frontend customer/evaluation, backend/PostgreSQL, Compose, secret scan e OCI/SBOM). Isso não cobre o escopo da auditoria dinâmica nem o ambiente publicado.
- Complemento de cópia em `95125bf`: substitui “nesta fatia” em Flows por “nesta versão” e informa o requisito de provedor homologado em campanhas customer. Push CI `50092371425` passou 5/5; PR `50092394472` falhou um de 1000 testes por uma colisão do teste de exportação: o SKU baseado em `Date.now()` podia conter os dígitos `4321` procurados globalmente pela asserção de ausência do custo. Não era falha da exportação.
- Correção do teste em `8e39c0f`: asserção procura o valor CSV exato `"4321"`, evitando confundir parte do SKU com o campo de custo. CI push/PR `50093174992`/`50093191741` passou 5/5 jobs cada. Nenhuma regra de produção foi alterada nesse ajuste.
