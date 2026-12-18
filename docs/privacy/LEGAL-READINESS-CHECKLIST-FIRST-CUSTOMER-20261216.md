# Checklist de prontidão legal e privacidade · primeiro cliente

**Estado:** GATED. Checklist de preparação baseado em fontes oficiais; não é parecer jurídico, não escolhe base legal e não autoriza dados reais.
**Aplicação:** preencher por operação de tratamento e organização cliente; não presumir que “Saúde” ou “Negócios” determina sozinho finalidade, papel ou base legal.
**Sem dados reais:** exemplos e verificações permanecem sintéticos. Este documento não altera requisitos/propostas do produto.

## Checklist antes de qualquer dado real

| Gate | Evidência mínima a registrar | Estado atual |
|---|---|---|
| L-01 — Papéis por operação | Identificar controlador, operador e eventuais suboperadores para cada fluxo; documentar quem decide finalidade e quem trata por instrução. | ABERTO — cliente e operações não identificados. |
| L-02 — Registro e finalidade | Para cada fluxo/módulo, registrar finalidade específica, categorias de titulares/dados, origem, destinatários, sistema/localidade, duração e justificativa de necessidade. Separar cadastro, atendimento, campanha, documento, auditoria e analytics. | ABERTO — inventário técnico existe, mas falta registro aprovado por cliente/operação. |
| L-03 — Base legal e dados de saúde | O controlador deve documentar hipótese aplicável por finalidade para dados pessoais (LGPD art. 7) e, separadamente, para dados sensíveis (art. 11). Não assumir consentimento, tutela da saúde ou legítimo interesse sem análise da operação concreta. | ABERTO — sem cliente, finalidade aprovada ou decisão jurídica. |
| L-04 — Transparência | Preparar aviso claro com controlador, contato, finalidade, forma/duração, compartilhamentos, responsabilidades e direitos; se houver consentimento, associá-lo a finalidades determinadas e registrar prova/revogação quando aplicável. | ABERTO — aviso/contrato e fluxos do primeiro cliente não definidos. |
| L-05 — Direitos e término | Definir canal, autenticação do solicitante, triagem, busca, correção, acesso, bloqueio/eliminação quando aplicável, exceções de conservação e resposta; demonstrar cobertura de dados primários, histórico, arquivos, exportações e fornecedores. | ABERTO — não há rotina de operação/retention aceita; API não prova atendimento ponta a ponta. |
| L-06 — Retenção e descarte | Aprovar prazo e evento de início por categoria/tabela/objeto/log, justificativa de conservação, rotina de eliminação, evidência e tratamento de réplicas/versões no fornecedor. | ABERTO — política não definida; dispensa de backup não decide retenção ou descarte. |
| L-07 — Fornecedores e transferência | Inventariar subprocessadores, local de armazenamento/acesso, instruções, controles, termos, exclusão e eventual transferência internacional; formalizar responsabilidades e autorização aplicáveis antes de configurar credenciais. | ABERTO — storage/antimalware comercial e provedores não selecionados. |
| L-08 — Segurança e incidente | Registrar medidas técnicas/administrativas, contatos e rota de escalonamento; definir quem preserva evidência e quem decide/comunica. O controlador avalia a comunicação conforme LGPD e Resolução CD/ANPD 15/2024; a ANPD informa prazo de três dias úteis para casos cobertos, ressalvado prazo legal específico. | ABERTO — plano/contatos do cliente e operação não homologados. |
| L-09 — Encarregado/canal | Determinar se a indicação de encarregado se aplica ao controlador no caso concreto ou se cabe hipótese regulamentar de dispensa; manter canal de direitos/incidentes efetivo e divulgado conforme aplicável. | ABERTO — identidade, porte e enquadramento do cliente desconhecidos. |
| L-10 — RIPD e risco | Avaliar risco por operação; produzir RIPD se determinado pela ANPD ou se necessário como controle de risco, especialmente dado o conteúdo potencial de saúde e os arquivos privados. | ABERTO — análise de risco específica do cliente não feita. |
| L-11 — Liberação técnica | Associar as decisões acima ao escopo de módulos, perfis, ambientes, subprocessadores, evidências de segurança e critérios de aceite; manter bloqueio técnico de funções/fornecedores sem autorização registrada. | ABERTO — lançamento e runtime públicos não correspondem ao candidato. |

## Fontes oficiais consultadas em 2026-12-16

- [Lei nº 13.709/2018 — texto compilado no Planalto](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm): arts. 5–6 (dados sensíveis, agentes e princípios), 7 e 11 (hipóteses legais, incluindo tratamento de dados sensíveis), 9 e 18–19 (transparência/direitos), 15–16 (término/eliminação), 37–41 (registro, instruções do operador e encarregado), 46–48 (segurança/incidentes).
- [ANPD — Comunicação de Incidente de Segurança](https://www.gov.br/anpd/pt-br/anpd/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis): orientação sobre Resolução CD/ANPD nº 15/2024 e prazo de três dias úteis nos casos abrangidos.
- [ANPD — Guia Orientativo de Agentes de Tratamento e Encarregado](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/Segunda_Versao_do_Guia_de_Agentes_de_Tratamento_retificada.pdf/%40%40display-file/file): distingue controlador/operador por operação; descreve instruções ao operador e recomendações para relações contratuais.

## Limites e leitura para este produto

- O inventário técnico em `TECHNICAL-DATA-INVENTORY-FIRST-CUSTOMER.md` mostra conteúdo que pode incluir dado de saúde em campos estruturados e texto livre; o rótulo/código do campo não determina a classificação jurídica do conteúdo.
- A classificação “Negócios” tampouco garante ausência de dado pessoal/sensível. Aplicar análise de finalidade e conteúdo a cada fluxo que o cliente pretende habilitar.
- Termos, base legal, papéis, retenção e avisos não podem ser preenchidos por suposição do fornecedor do software; dependem da operação e das instruções reais do controlador. Até haver evidência aprovada, manter dados sintéticos e nenhuma habilitação para uso de dados reais.
- Revisar a legislação e orientações oficiais novamente na data de qualquer decisão de lançamento; esta captura reflete consulta em 2026-12-16.
