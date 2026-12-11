# Mapa de Interface de Listas Inteligentes

**Projeto:** DoctorSale  
**Versão:** MVP Local  
**Data:** 2026-12-09  
**Hash do mockup:** `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`  
**Arquivo:** `docs/references/DoctorSale_v2.6.1.html`

---

## Resumo

Este documento mapeia a interface de Listas Inteligentes (módulo `spark`/`listas`) extraída do mockup preservado, separando:
- **Evidência direta:** estruturas, componentes e controles vistos no HTML
- **Interpretação/decisão:** o que deve ser implementado, desabilitado ou marcado
- **Rastreabilidade:** âncoras no HTML permitindo verificação sem editar o arquivo

---

## Telas e Estados

### 1. **Página de Listagem (view='list')**

**Localização no HTML:** Linhas 2903-2910 (`lsList()`)

**Propósito:** Exibir todas as listas criadas com status, canal, validade e métricas de envio.

**Componentes observados:**

| Componente | Tipo | Observação | HTML Âncora |
|---|---|---|---|
| Título | h1 | "Listas Inteligentes" | ln 2904 |
| Descrição | p | "Listas de promoções enviadas aos clientes por link ou botão..." | ln 2904 |
| Botão Nova | button | `+ Nova lista` com ícone spark | ln 2904, `data-act="lsnew"` |
| Cards | grid 3-col | Um card por lista com informações | ln 2905-2910 |
| Badge Status | span | "Enviada", "Rascunho", "Agendada" | ln 2906, classes `ok`, `blue` |
| Badge Canal | span | Ícone + nome: WhatsApp, Telegram, E-mail | ln 2906, `dchi(L.ch)` |
| Validade | muted text | "Válida até DD/MM/YYYY" | ln 2906 |
| Thumbnails Produtos | img | 4 primeiros itens em círculos sobrepostos | ln 2908, `-6px margin` |
| Métricas | row | Enviados, Acessos, Pedidos (se enviada) | ln 2909 |
| Botão Visualizar | btn sm | "Ver landpage" | ln 2910, `data-act="lsprev"` |
| Botão Editar/Duplicar | btn sm | "Editar" (rascunho) ou "Duplicar" (enviada) | ln 2910, `data-act="lsedit"` |
| Botão Ver Disparo | btn sm ghost | Link para Central de Disparos | ln 2910, `data-act="lsgoc"` |

**Dados de exemplo no mockup:**

```javascript
// Linha 2884-2887
const LISTAS = [
  {id:'l1', nome:'Natal Saudável · suplementos e check-up', 
   titulo:'Ofertas de Natal Doctorbot', msg:'Preparamos...', 
   ch:'wa', val:'20/12/2026', st:'Enviada', cr:'09/11/2026', 
   camp:'dl1', items:[...], cross:[...], f:{...}, 
   ef:{...}, pedidos:14},
  {id:'l2', ...}
];
```

**Decisões e implementação local:**

- ✅ **IMPLEMENTAR:** Listar todas as listas do banco com estado persistido
- ✅ **IMPLEMENTAR:** Botão "Nova lista" abre formulário de criação
- ✅ **IMPLEMENTAR:** Cards com badges de status (Rascunho, Enviada, Agendada)
- 🔒 **DESABILITAR:** Botão "Ver disparo" → marca como "desabilitado" ou remove até Central de Disparos existir
- 🏷️ **MARCAR:** Métricas (enviados, acessos, pedidos) mostram valores 0 até persistência de envio estar completa
- 🔗 **NOTA:** Link para Central de Disparos é navegação futura; não confirma envio real

---

### 2. **Página de Criação/Edição (view='build')**

**Localização no HTML:** Linhas 2916-2938 (`lsBuild()`)

**Propósito:** Montar oferta, definir público-alvo, configurar design e disparar ou salvar como rascunho.

**Layout:** Grid 2 colunas (1.5fr | 1fr, sticky direita)

#### Coluna 1: Configuração

**2a. Dados da lista**

| Campo | Tipo | Obrigatório | Observação | Âncora |
|---|---|---|---|---|
| Nome interno | input | ✓ | "Ex: Promoção de Natal" | ln 2920, `id="ls-nome"` |
| Título landpage | input | ✓ | "Ex: Ofertas de Natal" | ln 2920, `id="ls-titulo"` |
| Mensagem apresentação | textarea | ✓ | 2 linhas, default fornecido | ln 2921, `id="ls-msg"` |
| Oferta válida até | input | ✓ | DD/MM/YYYY | ln 2921, `id="ls-val"` |

**Âncora:** `<div class="card card-p col" style="gap:12px"><div class="h-sec">📝 Dados da lista</div>`

**2b. Design da lista**

**Localização:** Linha 2922 → `${lsDesign(L)}` → Linhas 3377-3385

| Componente | Tipo | Customizável | Observação | Âncora |
|---|---|---|---|---|
| Visualização hero | section | - | Preview em tempo real com cores | ln 3380-3381 |
| Fundo (bg) | color | ✓ | Cor primária do gradiente | ln 3382, `data-k="bg"` |
| Degradê | toggle | ✓ | Ativa/desativa degradê linear 160deg | ln 3382, `data-act="lsdgrad"` |
| Fundo final (bg2) | color | ✓ (se degradê on) | Cor final do gradiente | ln 3382 |
| Cores de texto | color | ✓ | Validade, título, apresentação, preço, botão | ln 3382-3384 |
| Título cross-selling | text | ✓ | Default: "Quem leva, também costuma levar" | ln 3384 |
| Botão "Restaurar padrão" | button | - | Redefine todas as cores para `LSDEF` | ln 3379, `data-act="lsdreset"` |

**Padrão:** Linhas 3374-3375
```javascript
const LSDEF={bg:'#1D5FE0',grad:true,bg2:'#7C3AED',...};
const lsDs=L=>L.ds||(L.ds={...LSDEF});
```

**2c. Produtos da oferta**

**Localização:** Linha 2923-2925

| Item | Tipo | Campos | Observação | Âncora |
|---|---|---|---|---|
| Produto adicionado | row | SKU, nome, preço original, preço com desconto | Card expansível com thumbnail | ln 2924 |
| Desconto % | input number | 0-90 | Desconto aplicado ao preço | ln 2924, `data-lsit` |
| Condição especial | input text | Frete grátis, 6x sem juros | Texto livre exibido na landpage | ln 2924 |
| Remover | button | - | Ícone X, remove produto | ln 2924, `data-act="lsdel"` |
| Adicionar | select | Produtos ativos não adicionados | Dropdown carregado dinamicamente | ln 2925 |

**Lógica observada:**
- Cross-sell vinculado ao catálogo (linhas 2885)
- Preço com desconto calculado: `lsPrice(it)` → `p.val*(1-it.pct/100)` (ln 2899)

**2d. Forma de pagamento**

**Localização:** Linha 2926 → `${lsPayCard(L)}` → Linhas 4144-4149

| Opção | Tipo | Comportamento | Observação | Âncora |
|---|---|---|---|---|
| Usar regras de pagamento | button | On por default | Lê tabela de regras conforme valor total | ln 4146 |
| Escolher formas | button | Manual | Permite seleção de PIX, Cartão, Boleto | ln 4146 |
| Preview | div | Read-only | Exibe formas disponíveis para total atual | ln 4149 |

**Fórmula:** Linhas 4137-4142 (`lsPayLines()`)
- Desconto à vista (PIX/TED)
- Parcelamento sem juros (Cartão)
- Boleto à vista
- Ajusta conforme valor total

**2e. Cross-selling**

**Localização:** Linha 2927 → `${lsCrossCard(L)}` → Linhas 4159-4164

| Seção | Função | Observação | Âncora |
|---|---|---|---|---|
| Produtos/Serviços associados | Sugestão automática | Lê vínculos do cadastro de produtos | ln 4161, `lsAssoc(L)` |
| Incluir todos | button | Toggle automático | Adiciona todos os associados de uma vez | ln 4161 |
| Incluir produtos | search | Busca por nome/SKU | Campo livre com dropdown de resultados | ln 4163 |
| Incluídos manualmente | row | Tags removíveis | Produtos adicionados manualmente | ln 4164 |

#### Coluna 2: Público-alvo (Sticky)

**Localização:** Linhas 2929-2933

**2f. Público (Contatos)**

| Filtro | Tipo | Valores | Observação | Âncora |
|---|---|---|---|---|
| Categoria | buttons | Cliente, Lead, Parceiro | Toggle em chips | ln 2931, `LSCF` |
| Relacionamento | buttons | Ativo, Inativo, Novo, Encerrado | Conforme tipo de contato | ln 2931 |
| Conversa | buttons | Com conversa, Sem conversa | Baseado em histórico | ln 2931 |
| Gerente | buttons | Nomes de agentes | Atribuído ao contato | ln 2931 |
| Tags | buttons | Todas as tags criadas | Rótulos do contato | ln 2931 |
| Especialidade profissional | buttons | Conforme setor saúde | Se preenchido no contato | ln 2931 |

**2g. Público (Empresas)**

| Filtro | Tipo | Valores | Observação | Âncora |
|---|---|---|---|---|
| Categoria empresa | buttons | Cliente, Lead, Parceiro | Classificação da empresa | ln 2932 |
| Gerente empresa | buttons | Nomes de agentes | Responsável pela empresa | ln 2932 |
| Porte | buttons | 0-10, 10-20, 20-50, ... +1000 | Faixas de funcionários | ln 2932, `EPORTE` |

**Cálculo de audiência:** Linhas 2893-2898 (`lsMatch()`, `lsAud()`)
- Filtra contatos que atendem a **todos** critérios de contato
- Se há filtros de empresa, valida categoria/gerente/porte da empresa vinculada
- Resultado: `{m: contatos_match, n: estimativa_universo}`
- Exibido: "X de Y contatos de exemplo atendem aos filtros"

**Decisão local:**
- 🔒 **DESABILITAR:** Envio real via e-mail/WhatsApp até integração estar pronta
- 🏷️ **MARCAR:** Contador de contatos é local/simulado, sem sincronização com base

---

### 3. **Visualização da Landpage (Preview)**

**Localização:** Linhas 2960-2983 (`lsLand()`, `lsLpDraw()`)

**Propósito:** Pré-visualização como cliente vê a oferta (interativa).

**Overlay:** `#lpov` (div flutuante)

**Estrutura da landpage observada:**

| Seção | Componentes | HTML Âncora |
|---|---|---|
| Cabeçalho (header) | Logo + botão "Baixar PDF" | ln 2968, `<header>` |
| Hero | Título, mensagem, badge de validade (estilos dinâmicos) | ln 2969, `lp-hero` |
| Produtos | Cards com thumbnail, nome, preço, desconto, condição, qty/botão | ln 2970, `lp-g` |
| Total e botão | "Quero esta oferta", formas de pagamento | ln 2971, `lp-tot` |
| Cross-selling (opcional) | 50% menor que produtos, mesmo layout | ln 2972, `lp-xa` |
| Footer | "Doctorbot · Condições válidas enquanto durar o estoque" | ln 2973 |
| Chat (opcional) | Painel flutuante com ícone FAB | ln 2974-2975, `lp-chat` |

**Interatividade:**

| Ação | Resultado | Âncora |
|---|---|---|
| Aumentar/diminuir qty | Atualiza total | ln 2978, `data-act="lpq"` |
| Adicionar ao carrinho (cross) | Marca item como added | ln 2979, `data-act="lpadd"` |
| "Quero esta oferta" | Toast simulado (toasts nunca confirmam envio) | ln 2981, `data-act="lpbuy"` |
| Baixar PDF | Toast simulado | ln 2980, `data-act="lppdf"` |
| Abrir chat | Alterna painel de chat | ln 2982, `data-act="lpchat"` |

**Decisões e avisos:**

- 🔴 **CRÍTICO:** Nenhum botão desta preview envia dados reais
- 🏷️ **MARCAR:** "Quero esta oferta" → Toast: "Pedido enviado ao seu gerente de contas" (simulado)
- 🏷️ **MARCAR:** "Baixar PDF" → Toast: "PDF da oferta gerado para download" (simulado, não baixa)
- 🏷️ **MARCAR:** Chat → "Olá! Como posso ajudar com esta oferta?" (mockup de conversa)
- 🔗 **NOTA:** Ferramenta de chat usa `Fale com a gente` real somente após integração

---

### 4. **Modal de Confirmação de Disparo**

**Localização:** Linhas 2951-2956 (`lsCommit()`, `lssendok()`)

**Propósito:** Confirmar disparo para Base de Disparos (Central de Disparos).

**Modal observado:**

| Campo | Tipo | Valor | Observação | Âncora |
|---|---|---|---|---|
| Título | h2 | "Disparar lista" + nome | - | ln 2953 |
| Badge contatos | span | "XXXX contatos" | Formatado com locale pt-BR | ln 2953 |
| Badge canal | span | Canal: WhatsApp/Telegram/E-mail | - | ln 2953 |
| Badge agendamento (opcional) | span | "Agendado DD/MM/YYYY HH:MM" | Se sched definido | ln 2953 |
| Aviso | p muted | "O disparo será registrado na Central de Disparos..." | Explica rastreabilidade | ln 2953 |
| Botão Cancelar | button | "Cancelar" | Fecha modal sem ação | ln 2953 |
| Botão Confirmar | button pri | "Confirmar disparo" | Executa ação | ln 2953, `data-act="lssendok"` |

**Ação ao confirmar (lssendok):**

1. Cria registro em `CAMP` (campanha) com:
   - ID: `dl` + número sequencial
   - Tipo: "Promoção"
   - Frequência: "Pontual"
   - Status: "Ativa" ou "Agendada" (conforme `L.sched`)
   - Destinatários: `a.n` (audiência total)

2. Atualiza `L.camp` com referência criada

3. Altera status da lista para "Enviada" ou "Agendada"

4. Fecha modal e volta à listagem

**Âncora completa:**
```javascript
// Linhas 2954-2956
A.lssendok=()=>{
  const L=LS.L, a=lsAud(L), id='dl'+(CAMP.filter(c=>c.id[1]==='l').length+1);
  CAMP.unshift(mk(id,'Lista inteligente · '+L.nome, L.ch, 'Promoção', 
                  'Pontual', L.sched?'Agendada':'Ativa', a.n, ...));
  ...
};
```

**Decisões local:**

- 🔴 **CRÍTICO:** O botão "Confirmar disparo" NÃO envia para fila real de e-mail/WhatsApp
- 🏷️ **MARCAR:** Toast final: "Lista disparada e registrada na Central de Disparos" (simulado)
- ✅ **IMPLEMENTAR:** Persistir registro em `campaigns` ou `smart_lists` com status/timestamps
- 🔒 **DESABILITAR:** Integração com provedores até autorização

---

### 5. **Estados Especiais**

**Localização:** Linhas 3796-3802 (`lsStatus()`)

#### Estado: Enviada
- Exibida na listagem com badge "Enviada" (verde)
- Botão "Editar" muda para "Duplicar" (cria cópia com `st='Rascunho'`)
- Métricas (enviados, acessos, pedidos) visíveis
- Link para Central de Disparos ativo

#### Estado: Agendada
- Badge azul "Agendada"
- Exibe data/hora do agendamento
- Aguarda trigger de envio (não implementado localmente)

#### Estado: Rascunho
- Badge sem cor (ou cinza)
- Permite edição direta
- Botão "Editar" abre modo edição
- Sem métricas

#### Estado: Expirada
- Calculado automaticamente se `val < TODAY_D` e `st !== 'Rascunho'`
- Função: `lsStatus(L)` → compara data de validade com data de hoje
- Comportamento na landpage: **remove seção de formas de pagamento** (linha 4167)
- Âncora: `lsStatus()` ln 3796

#### Estado: Encerrada
- Status manual (não implementado em mockup básico)
- Calculado por `lsStatus()` como terminação de campanha
- Mantém histórico mas não aceita novos disparos

**Decisão local:**

- ✅ **IMPLEMENTAR:** Estados Rascunho, Enviada, Agendada
- 🏷️ **MARCAR:** Estados Expirada, Encerrada como read-only (sem edição)
- 🔒 **DESABILITAR:** Reagendamento até Central de Disparos implementada

---

## Validações e Regras Observadas

### Requisitos de Envio (lsSync + lssend)

Linhas 2914-2952

| Validação | Trigger | Comportamento | Âncora |
|---|---|---|---|
| Nome obrigatório | Ao disparar | Toast: "Dê um nome à lista" | ln 2952 |
| Produtos obrigatórios | Ao disparar | Toast: "Adicione ao menos um produto" | ln 2952 |
| Público não vazio | Ao disparar | Toast: "Nenhum contato atende aos filtros" | ln 2952 |

### Lógica de Sincronização (lsSync)

Linha 2914

Popula `LS.L` com valores de inputs:
- `nome`, `titulo`, `msg`, `val`, `sched` de `#ls-nome`, `#ls-titulo`, etc.
- Descontos e condições especiais dos itens via `data-lsit`
- Canais selecionados via radio buttons

---

## Estruturas de Dados

### Objeto Lista Inteligente (LISTAS[])

```javascript
{
  id:          string,           // 'l1', 'l2', ...
  nome:        string,           // Nome interno (obrigatório)
  titulo:      string,           // Título da landpage
  msg:         string,           // Mensagem de apresentação
  ch:          string,           // 'wa' | 'tg' | 'mail'
  val:         string,           // 'DD/MM/YYYY'
  st:          string,           // 'Rascunho' | 'Enviada' | 'Agendada'
  cr:          string,           // 'DD/MM/YYYY' data criação
  camp:        string | null,    // ID da campanha (criada ao disparar)
  items:       Array<{
    sku:       string,           // SKU do produto
    pct:       number,           // Desconto 0-90%
    cond:      string            // Condição especial (texto livre)
  }>,
  cross:       Array<string>,    // SKUs de cross-selling
  f:           {                 // Filtros de contato
    cat:       Array<string>,    // Categoria
    rel:       Array<string>,    // Relacionamento
    conv:      Array<string>,    // Conversa
    ger:       Array<string>,    // Gerente
    tag:       Array<string>,    // Tags
    sprof:     Array<string>     // Especialidade prof.
  },
  ef:          {                 // Filtros de empresa
    ecat:      Array<string>,    // Categoria empresa
    eger:      Array<string>,    // Gerente empresa
    eporte:    Array<string>     // Porte
  },
  pedidos:     number,           // Total de pedidos gerados
  pag:         {                 // (opcional) Formas de pagamento
    modo:      'regras' | 'manual',
    sel:       Object            // Formas selecionadas
  },
  ds:          {                 // (opcional) Design customizado
    bg:        string,           // Cor fundo (#HEX)
    grad:      boolean,          // Degradê ativo
    bg2:       string,           // Cor fundo 2 (se degradê)
    ... (10 campos de cor)
  },
  sched:       string,           // (opcional) 'DD/MM/YYYY HH:MM'
  isNew:       boolean,          // Flag temporária durante edição
}
```

---

## IDs e Âncoras para Verificação

### Funções Chave

| Função | Propósito | Linha |
|---|---|---|
| `drawLS()` | Renderiza view list ou build | 2901-2902 |
| `lsList()` | Retorna HTML listagem | 2903-2910 |
| `lsBuild()` | Retorna HTML criação/edição | 2916-2938 |
| `lsDesign()` | Retorna painel design | 3377-3385 |
| `lsPayCard()` | Retorna painel formas pagamento | 4144-4149 |
| `lsCrossCard()` | Retorna painel cross-selling | 4159-4164 |
| `lsLand()` | Renderiza preview landpage | 2960-2961 |
| `lsLpDraw()` | Atualiza overlay landpage | 2962-2976 |
| `lsStatus()` | Calcula status atual (Enviada/Expirada/etc) | 3796 |
| `lsMatch()` | Filtra contatos por critérios | 2893-2897 |
| `lsAud()` | Retorna audiência estimada | 2898 |
| `lsCommit()` | Persiste lista em LISTAS[] | 2949 |

### Classes CSS e Seletores

| ID/Classe | Contexto | Âncora |
|---|---|---|
| `#ls-nome` | Input nome interno | ln 2920 |
| `#ls-titulo` | Input título | ln 2920 |
| `#ls-msg` | Textarea mensagem | ln 2921 |
| `#ls-val` | Input validade | ln 2921 |
| `#ls-sched` | Input agendamento | ln 2938 |
| `[data-lsit]` | Itens produtos (filtro) | ln 2924 |
| `[data-act]` | Ações gerais | linhas varias |
| `.lp-hero` | Seção hero landpage | ln 2969 |
| `.lp-tot` | Total + botão landpage | ln 2971 |
| `.lp-pay` | Formas pagamento landpage | ln 4143 |
| `#lpov` | Overlay preview | ln 2962 |

### Status e Enumerações

```javascript
// Estados de lista
st: 'Rascunho' | 'Enviada' | 'Agendada' | 'Expirada' | 'Encerrada'

// Canais
ch: 'wa' (WhatsApp Oficial) | 'tg' (Telegram) | 'mail' (E-mail)

// Categorias de contato
cat: 'Cliente' | 'Lead' | 'Parceiro'

// Portes de empresa
EPORTE: ['0 a 10 funcionários', '10 a 20', '20 a 50', '50 a 100', 
         '100 a 200', 'Acima de 200', 'Acima de 1000']

// Formas de pagamento
PAGF: ['PIX', 'TED', 'Cartão de crédito', 'Cartão de débito', 'Boleto']
```

---

## Integração com Outros Módulos

### Central de Disparos (Disparos)
- Liga: Botão "Ver disparo" na listagem
- Referência: `L.camp` → procura em `CAMP[]` → abre drawer em `disparos`
- Status: **DESABILITADO** localmente (módulo não implementado)
- Âncora: `A.lsgoc()` ln 2913

### Conversas & Atendimentos (Atendimento)
- Liga: Contexto do chat via `c.lista` (ID da lista)
- Exibe: Banner com link "Ver oferta" se conversa tem lista associada
- Âncora: ln 3830-3831, intercepta `renderChat()`

### Copilot (IA)
- Liga: Ação rápida "Lista Inteligente" no painel de Copilot
- Permite: Enviar lista pelo chat para contato
- Status: **DESABILITADO** localmente (Copilot não integrado)
- Âncora: `copListas()` ln 4311

### Flows
- Liga: Card de oportunidade com seção "Listas Inteligentes ativas"
- Permite: Selecionar lista para enviar como proposta alternativa
- Status: **DESABILITADO** localmente (Flows não implementado)
- Âncora: ln 4312-4315

---

## O Que Não Deve Ser Implementado/Desabilitado Localmente

| Item | Motivo | Âncora |
|---|---|---|
| Envio real de e-mail/WhatsApp | Requer integração com provedores | ln 2953-2956 |
| Central de Disparos (módulo completo) | Não está no escopo do MVP local | ln 2913 |
| Registros em fila de disparo real | Requer infraestrutura de filas | ln 2954-2955 |
| PDF gerado real | Pode exigir serviço externo | ln 2980 |
| Chat em tempo real | Requer WebSocket/integração | ln 2974-2975 |
| Agendamento de disparos real | Requer scheduler | ln 2938, `lssend()` |
| Métricas de envio reais | Requer rastreamento de e-mails | ln 2909 |
| Integração Copilot real | Copilot não implementado | ln 4311-4315 |
| Integração Flows | Flows não implementado | ln 4312-4315 |

---

## O Que Deve Estar Marcado/Indicado Localmente

| Item | Indicação | Exemplo |
|---|---|---|
| Botão "Disparar lista" | Toast: "Simulado - disparo registrado localmente" | ln 2956 |
| Botão "Baixar PDF" | Toast: "Simulado - PDF não baixado" | ln 2980 |
| Botão "Quero esta oferta" (landpage) | Toast: "Simulado - pedido não enviado" | ln 2981 |
| Chat (landpage) | Rótulo "CHAT DE SIMULAÇÃO" ou similar | ln 2974 |
| Central de Disparos | Botão desabilitado com tooltip "Em construção" | ln 2913 |
| Métricas de envio | Exibir 0 até persistência de envio | ln 2909 |
| Contatos match | Rótulo "contatos de exemplo" | ln 2933 |

---

## Referências de Implementação

### Componentes Frontend a Criar

1. **ListasInteligentes.tsx** → Wrapper/router
2. **ListasListagem.tsx** → Tabela/grid de listas (view='list')
3. **ListasEditar.tsx** → Formulário com abas (view='build')
   - Aba Dados
   - Aba Design (picker de cores, preview)
   - Aba Produtos
   - Aba Pagamento
   - Aba Cross-selling
4. **ListasPublico.tsx** → Painel de filtros (sticky)
5. **ListasPreview.tsx** → Overlay landpage (interativa)
6. **ListasCanal.tsx** → Selector WhatsApp/Telegram/E-mail
7. **ListasDesign.tsx** → Color picker + preview hero

### APIs Necessárias

- `GET /api/listas` → Listar todas
- `POST /api/listas` → Criar rascunho
- `GET /api/listas/:id` → Detalhe
- `PATCH /api/listas/:id` → Atualizar
- `POST /api/listas/:id/disparar` → Registrar disparo
- `DELETE /api/listas/:id` → Remover (se rascunho)

### Tabelas de Banco (sugestão)

```sql
CREATE TABLE smart_lists (
  id UUID PRIMARY KEY,
  org_id UUID REFERENCES organizations,
  name VARCHAR NOT NULL,
  title VARCHAR,
  message TEXT,
  channel VARCHAR CHECK (channel IN ('wa', 'tg', 'mail')),
  valid_until DATE,
  status VARCHAR CHECK (status IN ('draft', 'sent', 'scheduled', 'expired', 'closed')),
  created_at TIMESTAMP,
  created_by UUID,
  campaign_id UUID, -- FK para campaigns
  items JSONB,      -- [{sku, pct, cond}, ...]
  cross_sell JSONB, -- [sku, ...]
  filters JSONB,    -- {contact: {...}, company: {...}}
  design JSONB,     -- {bg, grad, bg2, ...}
  scheduled_for TIMESTAMP,
  total_orders INT DEFAULT 0,
  updated_at TIMESTAMP,
  updated_by UUID
);

CREATE TABLE smart_list_campaigns (
  id UUID PRIMARY KEY,
  org_id UUID,
  smart_list_id UUID,
  campaign_id UUID, -- FK campaigns
  sent_count INT,
  sent_at TIMESTAMP
);
```

---

## Pontos Críticos de Aceitação Local

| Critério | Status | Evidência |
|---|---|---|
| Separação de evidência direta vs interpretação | ✓ | Este documento |
| Destaque de que botões não confirmam envio real | ✓ | Seção "O Que Não Deve Ser Implementado" |
| Nenhum link local equivale a publicação externa | ✓ | Avisos em cada preview/botão |
| Métricas são 0 até persistência de fatos | ✓ | Marcações de DESABILITAR/MARCAR |
| IDs/âncoras/classes rastreáveis sem editar HTML | ✓ | Coluna Âncora em todas as tabelas |
| Hash do mockup registrado | ✓ | `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de` |

---

## Conclusão

Este mapa fornece base rastreável para implementar a tela de Listas Inteligentes localmente, respeitando o mockup, desabilitando integrações reais e marcando claramente o que é simulado. Cada componente, validação e ação está identificada com âncora no HTML, permitindo conferência sem alterar o arquivo de referência.

**Próximas ações:**
1. Revisar decisões delegadas sobre persistência e permissões
2. Implementar camada de persistência no banco local
3. Criar componentes React seguindo estrutura observada
4. Testar fluxos principais (criar, editar, visualizar, salvar rascunho)
5. Marcar claramente simulações de envio
