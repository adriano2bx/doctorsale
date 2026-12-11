OBJETIVO
Auditar se os fluxos de interface implementados estão funcionais e fiéis ao HTML de referência preservado, apontando lacunas visíveis e fluxos sem ação real.

ESCOPO DE LEITURA
docs/references/DoctorSale_v2.6.1.html (leitura apenas), frontend/src/, frontend/package.json, tests/e2e/, docs/product/, docs/qa/ e capturas/manifestos de QA existentes.

ENTREGÁVEL
Relatório na resposta da Task com matriz módulo/tela/fluxo/controles/estado de backend/evidência visual existente, desvios concretos da referência e defeitos de usabilidade acessíveis/reprodutíveis. Indicar separadamente placeholders aprovados e funcionalidades que aparentam ativas mas não concluem ação.

ACEITE
Cobrir os módulos do menu atual, citar arquivo/linha ou evidência por achado e preservar estados normativos. Não apresentar avaliação estática como teste de navegador; marcar lacunas que exigem inspeção interativa.

PROIBIÇÕES
Somente leitura: não alterar o HTML de referência ou código, não criar capturas, não iniciar browser/servidores/containers, não instalar dependências, não testar credenciais, não usar dados reais, não fazer deploy/commit/push/PR.
