/**
 * Catálogo de permissões (GAP) e níveis de visão. Fonte: REC §11.1 a §11.4 e PROP C-01, C-12, C-14, C-15.
 * O perfil (access_profiles) guarda o conjunto de permissões; o escopo (canais e filas) é verificado em cada consulta.
 * Só entram permissões com comportamento implementado nesta fatia. Itens do catálogo sem implementação ficam fora.
 */

export const PERMISSIONS = [
  'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.close_in_queue', 'conv.simulate', 'conv.transfer', 'conv.chat',
  'contact.read', 'contact.write', 'contact.sensitive.read',
  'requisition.read', 'requisition.write',
  'queues.view_all', 'channels.view_all',
  'access.view', 'access.manage', 'channels.manage', 'queues.manage',
  'org.view', 'org.manage',
  'dashboard.view',
  'products.view', 'products.create', 'products.edit', 'products.inactivate',
  'products.stock.view', 'products.stock.adjust',
  'products.categories.manage', 'products.files.manage', 'products.cost.view',
  'products.payment.manage', 'products.discount.manage', 'products.discount.approve', 'products.export', 'products.delete',
  'lst.view', 'lst.manage', 'lst.publish',
  'dsp.view', 'dsp.manage', 'dsp.launch', 'dsp.pause', 'dsp.end', 'dsp.report', 'dsp.approve_volume', 'dsp.recipients.view',
  'flow.view', 'flow.view_group', 'flow.view_global', 'flow.create', 'flow.edit', 'flow.assign', 'flow.move', 'flow.close',
  'flow.config.manage', 'flow.task.manage', 'flow.task.assign', 'flow.value.view',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export function isPermission(value: unknown): value is Permission {
  return typeof value === 'string' && (PERMISSIONS as readonly string[]).includes(value);
}

/** Rótulos do catálogo (REC §11.4, nomes do mockup), agrupados por módulo. */
export const PERMISSION_CATALOG: Record<Permission, { module: string; label: string }> = {
  'conv.view': { module: 'Conversas e atendimento', label: 'Ver conversas' },
  'conv.accept': { module: 'Conversas e atendimento', label: 'Aceitar conversa da fila' },
  'conv.message': { module: 'Conversas e atendimento', label: 'Responder conversa' },
  'conv.close': { module: 'Conversas e atendimento', label: 'Encerrar conversa' },
  // CONV-39 (REC §11.4 · PROP §3.5 ✔): encerrar sem aceitar, só na Entrada de fila de entrada. Negada por padrão; Master recebe na migração 0046.
  'conv.close_in_queue': { module: 'Conversas e atendimento', label: 'Encerrar na Fila de Entrada (sem aceitar)' },
  'conv.simulate': { module: 'Conversas e atendimento', label: 'Simular entrada no canal (ambiente local)' },
  'conv.transfer': { module: 'Conversas e atendimento', label: 'Transferir conversa' },
  // Chat interno (CHT-01): proposta ➕ mantida no rótulo; negada por padrão, Master recebe na migração 0038.
  'conv.chat': { module: 'Conversas e atendimento', label: 'Usar chat interno ➕' },
  'contact.read': { module: 'Contatos e Empresas', label: 'Ver contatos' },
  'contact.write': { module: 'Contatos e Empresas', label: 'Criar e editar contatos' },
  'contact.sensitive.read': { module: 'Contatos e Empresas', label: 'Ver dados sensíveis (CPF e dados de Saúde)' },
  'requisition.read': { module: 'Requisição e Orçamento', label: 'Ver requisição' },
  'requisition.write': { module: 'Requisição e Orçamento', label: 'Criar e editar requisição' },
  'queues.view_all': { module: 'Escopo (exceções)', label: 'Ver todas as filas (PRM-R2)' },
  'channels.view_all': { module: 'Escopo (exceções)', label: 'Ver todos os canais (PRM-R1)' },
  'access.view': { module: 'Usuários e Acesso', label: 'Ver perfis, grupos e usuários' },
  'access.manage': { module: 'Usuários e Acesso', label: 'Gerenciar perfis, grupos e vínculos' },
  'org.view': { module: 'Sobre a Empresa', label: 'Ver dados da empresa, unidades e departamentos' },
  'org.manage': { module: 'Sobre a Empresa', label: 'Editar nome, unidades e departamentos' },
  'dashboard.view': { module: 'Dashboards', label: 'Ver dashboards (Atendimento e Conversão)' },
  'channels.manage': { module: 'Canais', label: 'Configurar canais e seu acesso' },
  'queues.manage': { module: 'Atendimento', label: 'Configurar filas, distribuição e horários' },
  'products.view': { module: 'Produtos e Serviços', label: 'Ver catálogo' },
  'products.create': { module: 'Produtos e Serviços', label: 'Criar produtos e serviços' },
  'products.edit': { module: 'Produtos e Serviços', label: 'Editar produtos e serviços' },
  'products.inactivate': { module: 'Produtos e Serviços', label: 'Inativar e reativar itens' },
  'products.stock.view': { module: 'Produtos e Serviços', label: 'Ver estoque e capacidade' },
  'products.stock.adjust': { module: 'Produtos e Serviços', label: 'Ajustar estoque e capacidade' },
  'products.categories.manage': { module: 'Produtos e Serviços', label: 'Gerenciar categorias e famílias' },
  'products.files.manage': { module: 'Produtos e Serviços', label: 'Gerenciar arquivos de itens' },
  'products.cost.view': { module: 'Produtos e Serviços', label: 'Ver custo e margem' },
  'products.payment.manage': { module: 'Produtos e Serviços', label: 'Gerenciar regras de pagamento' },
  'products.discount.manage': { module: 'Produtos e Serviços', label: 'Gerenciar políticas de desconto' },
  'products.discount.approve': { module: 'Produtos e Serviços', label: 'Aprovar descontos acima do limite' },
  'products.export': { module: 'Produtos e Serviços', label: 'Exportar catálogo' },
  'products.delete': { module: 'Produtos e Serviços', label: 'Excluir itens nunca utilizados' },
  // LST/DSP (PROP §13 e §3.2): ✔ = aprovado; ➕ = proposta, rótulo mantido com a marcação.
  'lst.view': { module: 'Listas Inteligentes', label: 'Visualizar listas ativas ✔' },
  'lst.manage': { module: 'Listas Inteligentes', label: 'Criar e editar rascunhos (editar e duplicar ➕)' },
  'lst.publish': { module: 'Listas Inteligentes', label: 'Criar e disparar listas; encerrar oferta ✔' },
  'dsp.view': { module: 'Central de Disparos', label: 'Visualizar módulo e detalhes dos disparos ✔' },
  'dsp.manage': { module: 'Central de Disparos', label: 'Criar campanhas ✔' },
  'dsp.launch': { module: 'Central de Disparos', label: 'Lançar campanha (simulação local; não envia) · decisão delegada' },
  'dsp.pause': { module: 'Central de Disparos', label: 'Pausar e retomar campanha ➕' },
  'dsp.end': { module: 'Central de Disparos', label: 'Encerrar campanha · decisão delegada' },
  'dsp.report': { module: 'Central de Disparos', label: 'Ver resultados e métricas ➕' },
  'dsp.approve_volume': { module: 'Central de Disparos', label: 'Aprovar campanha acima do limite ➕' },
  'dsp.recipients.view': { module: 'Central de Disparos', label: 'Ver lista de destinatários ➕' },
  // Flows e tarefas (FLW): matriz local do aditivo de 2026-12-09. Negadas por padrão; só o Master as recebe.
  'flow.view': { module: 'Flows e Tarefas', label: 'Ver flows (visão Minhas)' },
  'flow.view_group': { module: 'Flows e Tarefas', label: 'Ver flows do meu grupo' },
  'flow.view_global': { module: 'Flows e Tarefas', label: 'Ver visão Global' },
  'flow.create': { module: 'Flows e Tarefas', label: 'Criar flow' },
  'flow.edit': { module: 'Flows e Tarefas', label: 'Editar flow e aplicar tags do flow' },
  'flow.assign': { module: 'Flows e Tarefas', label: 'Alterar responsável e atribuições' },
  'flow.move': { module: 'Flows e Tarefas', label: 'Mover etapa e concluir ou reabrir itens do checklist' },
  'flow.close': { module: 'Flows e Tarefas', label: 'Marcar Ganho, Perdido, Cancelado ou Finalizado' },
  'flow.config.manage': { module: 'Flows e Tarefas', label: 'Configurar funis, processos, etapas, checklists e motivos' },
  'flow.task.manage': { module: 'Flows e Tarefas', label: 'Criar, concluir e reabrir tarefas' },
  'flow.task.assign': { module: 'Flows e Tarefas', label: 'Atribuir tarefa a outra pessoa' },
  'flow.value.view': { module: 'Flows e Tarefas', label: 'Ver e informar valor de oportunidade' },
};

/** Níveis de visão de conversas (REC §11.1). */
export const CONVERSATION_VIEWS = ['none', 'mine', 'group', 'scope', 'all'] as const;
export type ConversationView = (typeof CONVERSATION_VIEWS)[number];

export const CONVERSATION_VIEW_LABELS: Record<ConversationView, string> = {
  none: 'Sem acesso',
  mine: 'Só os meus',
  group: 'Do meu grupo',
  scope: 'Das minhas filas/canais',
  all: 'Todos',
};

export function isConversationView(value: unknown): value is ConversationView {
  return typeof value === 'string' && (CONVERSATION_VIEWS as readonly string[]).includes(value);
}
