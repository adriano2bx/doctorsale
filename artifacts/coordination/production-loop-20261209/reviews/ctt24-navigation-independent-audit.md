# CTT-24 · Auditoria independente

**PARCIAL.** Há PASS histórico para a ida ao card da empresa e o retorno ao mesmo contato no navegador com respostas simuladas, além de PASS para criação e vínculo por chamadas diretas à API local. O cadastro inline tem falhas demonstráveis por leitura do código, e a jornada completa no build atual com API real segue **NÃO VERIFICADA**. O mapa marca CTT-24 como PRONTO, embora ressalve a navegação. CTT-23 segue PARCIAL por lacunas próprias, incluindo Flows e Documentos. [Mapa de gaps, CTT-23/24](../../../../docs/qa/PRODUCTION-READINESS-GAP-MAP.md#L140)

## Requisito e referência

CTT-24 consta como **Validado** no inventário. Transcrição do detalhamento.

> - No card do contato, o campo Empresa tem **Ver card**, que abre o card da empresa com **Voltar ao contato**.
> - Se a empresa ainda não existir, oferece **Cadastrar empresa** ali mesmo, já com o nome preenchido, em vez de só avisar.

[Inventário e requisito](../../../../docs/product/recursos-e-configuracoes.md#L159) · [Detalhamento](../../../../docs/product/recursos-e-configuracoes.md#L841)

No HTML, a implementação efetiva de `A.empcard` procura pelo nome informado no próprio card, guarda o ID do contato em `CT.back` e abre a empresa encontrada. Se houver nome, mas faltar cadastro, oferece **Cadastrar empresa** em modal, e `A.uemnew` abre o rascunho com o nome preenchido. `emDrawer` mostra **Voltar ao contato** quando existe essa origem, e `A.ctback` usa o ID guardado. `A.emsave` adiciona a empresa à coleção do mockup e volta à lista de Empresas. Essa comparação descreve o protótipo, cujo MK-35 tem status **Aplicado no mockup (v1.2.0)**. [HTML, navegação](../../../../docs/references/DoctorSale_v2.6.1.html#L1787) · [HTML, cadastro](../../../../docs/references/DoctorSale_v2.6.1.html#L3245) · [MK-35](../../../../docs/product/recursos-e-configuracoes.md#L1397)

## Caminhos no código atual

| Caminho | Leitura estática |
|---|---|
| Contato vinculado → empresa → contato | `Contatos.open` busca `GET /api/contacts/:id`. `CardView` mostra **Ver card** quando há `professional.companyId`. O callback passa o ID a `Empresas.initialCompanyId`, cujo efeito chama `open(id)` e busca `GET /api/companies/:id`. A ação de retorno apenas limpa a navegação e revela o drawer do contato mantido sob `hidden`. |
| Empresa → contato por atalho | `CompanyContacts` e `CompanyTimeline` passam o ID clicado a `onOpenContact`; `Contatos` fecha Empresas e busca aquele contato. A continuação da lista usa `GET /api/companies/:id/contacts?cursor=`. |
| Empresa ausente → criação → vínculo | Em visualização sem `companyId`, `CardView` mostra somente o nome ou “—”, sem CTA. Em **Novo contato** e **Editar contato**, `ProfessionalFields` abre o subformulário com o nome digitado, faz `POST /api/companies` e guarda o ID no rascunho. O vínculo só é persistido no `POST /api/contacts` (após checagem de similaridade) ou `PATCH /api/contacts/:id` (edição). |
| Permissões | **GATED** por `contact.read` nas leituras e pela combinação de `contact.read` e `contact.write` para a criação inline na UI. O contrato exige `contact.write` para as gravações. Leitura com perfil de consulta tem evidência histórica na API. A negação por sessão persistida sem `contact.read` segue **NÃO VERIFICADA**. |

[Contatos, abertura e retorno](../../../../frontend/src/Contatos.tsx#L425) · [Drawer oculto](../../../../frontend/src/Contatos.tsx#L266) · [Campo Empresa no card](../../../../frontend/src/Contatos.tsx#L848) · [ProfessionalFields](../../../../frontend/src/Contatos.tsx#L659) · [Novo contato](../../../../frontend/src/Contatos.tsx#L596) · [Edição](../../../../frontend/src/Contatos.tsx#L750) · [Empresas, detalhe](../../../../frontend/src/Empresas.tsx#L96) · [Atalhos](../../../../frontend/src/Empresas.tsx#L27) · [Contrato HTTP](../../../../docs/contracts/MVP-LOCAL-HTTP.md#L179)

## Cobertura registrada

| Resultado | O que foi efetivamente coberto |
|---|---|
| **PASS · API local, histórico** | `company-professional.test.mjs:9–42` usa duas sessões Master e chama a API diretamente. Afirma CNPJ inválido (400), criação (201), CNPJ repetido (409), empresa de outro tenant (404), vínculo por `companyId`, contato no card da empresa, recusa de vínculo cruzado e desvinculação. O roteiro anterior CTT-23, API-03, verifica a leitura dos contatos também com Consulta. Os TAPs de paginação registram 3/3 na API e 2/2 na regressão. O 403 sem `contact.read` passa em Fastify inject com principal sintético e foi pulado para perfil persistido. |
| **PASS · ida e volta, navegador histórico com mock** | B-07 do pacote de paginação CTT-23 abre o contato por uma linha da empresa, aciona **Ver card**, verifica o título exato da empresa e confirma o mesmo título de contato após **Voltar ao contato**. Usou Master, Saúde, 1440×900. `makeMock` reaproveita respostas de empresa capturadas e monta o card do contato; não há backend ao vivo. B-04/B-05 (390×844, Saúde/Negócios) cobrem a seção de contatos da empresa, inclusive zero contatos em B-04. O erro e retry de B-06 são de paginação da seção, não do detalhe da empresa. O hash de `Empresas.tsx` no manifesto histórico difere do arquivo atual. As checagens E3/E4/E5 do drawer também registram ida/retorno desktop com fixtures após a regressão inicial E4. |
| **PASS · falha da lista, navegador histórico com mock** | `contact-ui-resilience.test.mjs:275–288` usa Agente sintético em Saúde, com leitura/escrita e viewport padrão do harness. Prova que o erro da lista desabilita o vínculo e suprime o CTA de criação. O caso 9 salva pelo módulo Empresas e simula falha ao recarregar a lista. Nenhum deles demonstra sucesso do cadastro inline, erro no POST inline ou retomada pelo retry. |
| **NÃO VERIFICADO · jornada completa no build atual** | O QA inicial relata uso manual do Orca Browser para navegação, retorno e criação com nome preenchido. A captura histórica de 1604×884 mostra o formulário inline preenchido e “Sem vínculo” naquele momento. O relato e a captura deixam sem prova automatizada o POST pelo formulário, o vínculo persistido após salvar e recarregar o mesmo contato, o percurso em 390×844, o perfil somente leitura no navegador e a recuperação de erros do detalhe ou da criação com API real. |

[Teste focal de API](../../../../tests/e2e/company-professional.test.mjs#L9) · [CTT-23 anterior, API-03](../../../qa/2026-12-07-ctt23-company-contacts-run-8c06d8510992/report.md#L20) · [Manifesto de paginação e TAPs](../../../qa/2026-12-07-ctt23-pagination-run-8c06d8510992/manifest.md#L15) · [Roteiro B-07](../../../qa/2026-12-07-ctt23-pagination-run-8c06d8510992/scripts/browser-ctt23-pagination.test.mjs#L257) · [Retorno do drawer, E3–E5](../../../qa/2026-12-07-ctt-drawer-fields-order-run-8c06d8510992/reports/run.log) · [Resiliência](../../../../tests/e2e/contact-ui-resilience.test.mjs#L256) · [TAP de resiliência](../../../qa/2026-12-08-ctt02-contact-drawer-run-8c06d8510992-r3/reports/contact-ui-resilience.txt#L50) · [QA inicial](../../../../docs/qa/COMPANIES-PROFESSIONAL-QA.md#L15) · [Captura do preenchimento](../../../qa/2026-12-07-ctt07-11-companies-professional/screenshots/contact-prefilled-company-registration.png)

## Gaps reproduzíveis pelo código

1. **A ausência é decidida pela primeira página.** Com uma empresa existente na posição 101 ou depois, digitar seu nome oferece **Cadastrar empresa** e o seletor não permite achá-la. `ProfessionalFields` chama `GET /api/companies` sem `q`, lê só `items` e usa `some` sobre essa lista; o contrato limita a primeira página a 100. Mesmo para empresas carregadas, escolher pelo `datalist` só preenche texto e limpa o ID anterior; é preciso selecionar de novo em **Vínculo existente**. [Componente](../../../../frontend/src/Contatos.tsx#L668) · [Contrato da lista](../../../../docs/contracts/MVP-LOCAL-HTTP.md#L179)
2. **Criação e salvamento do contato podem se sobrepor.** Com os dados de contato e empresa preenchidos, atrase a resposta do POST da empresa e clique **Salvar alterações** ou duplique o clique em **Cadastrar e vincular**. `create` não tem trava de reentrada. Os botões de salvar o contato e de criar a empresa permanecem habilitados. O contato pode gravar o `companyId` anterior ou vazio antes do 201. Uma submissão repetida pode emitir outro POST. Cancelar o contato após um 201 também deixa a empresa já gravada e sem o novo vínculo. O contrato usa duas gravações. [Criação](../../../../frontend/src/Contatos.tsx#L671) · [Salvar novo](../../../../frontend/src/Contatos.tsx#L626) · [Salvar edição](../../../../frontend/src/Contatos.tsx#L909)
3. **O botão promete um contato mesmo sem origem, e o erro do detalhe perde o alvo de retry.** Abra **Empresas** pela lista de contatos com o drawer fechado. **Voltar ao contato** é exibido, mas só revela a lista. Na ida a partir de um contato vinculado, se o GET do detalhe falhar, há alerta e o retorno continua disponível, porém o painel não oferece nova tentativa pelo mesmo ID. O retry existente é da lista, e reabrir pelo resultado depende de a empresa estar acessível nessa lista. [Retorno e entrada independente](../../../../frontend/src/Contatos.tsx#L451) · [Abertura do detalhe](../../../../frontend/src/Empresas.tsx#L96) · [Renderização do erro](../../../../frontend/src/Empresas.tsx#L135)

## Próxima task mínima recomendada

Ajustar `frontend/src/Contatos.tsx` e `frontend/src/Empresas.tsx` com o contrato atual. Acrescentar cobertura focal de navegação e cadastro inline em `tests/e2e/`, reaproveitando `contact-ui-resilience.test.mjs` para falhas simuladas e `company-professional.test.mjs` para assertions de API, com evidência da jornada integrada em QA isolado.

- Por contato existente, abrir o ID correto e voltar ao mesmo ID em 1440×900 e 390×844. Sem contato de origem, a ação deve indicar retorno à lista. Falha do detalhe deve permitir retry no mesmo ID ou retorno ao contato.
- Detectar empresa existente além da primeira página e vinculá-la sem POST. Com nome informado e cadastro ausente, oferecer a criação com o nome preenchido no próprio fluxo do card. Cobrir contato sem empresa, edição e novo contato.
- Durante o POST inline, impedir repetição e salvamento prematuro do contato. Em falha de consulta ou cadastro, preservar o rascunho, manter o erro visível e permitir nova tentativa apropriada. Após 201, gravar o ID devolvido no contato e confirmar o vínculo reabrindo os dois cards com API real em ambiente descartável.
- Verificar leitura e retorno com sessão de consulta e criação com sessão autorizada. Registrar separadamente qualquer gate de perfil indisponível. Aplicar essa evidência à revisão do CTT-24.

## Integridade

SHA-256 do HTML observado no início e no fim da inspeção: `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`. O arquivo também está sem diff contra HEAD. A auditoria consultou código e evidência existentes, sem executar testes, navegador ou serviços e sem gerar cópia do HTML.
