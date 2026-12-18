import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ApiError, api, can, type Me } from './api';
import { isEvaluationBuild } from './deployment-mode';
import { EmptyState, Icon, type IconName } from './shell';

/*
 * Listas Inteligentes (LST) e Central de Disparos (DSP), fatia local sem provedor.
 * Contrato: docs/contracts/LOCAL-DSP-LST.md. A API é a autoridade: ações ocultas ou desabilitadas aqui são só
 * comodidade de tela. Nenhuma tela desta área envia mensagem; não há botão de envio real.
 */

const PAGE = 20;
const CHANNELS = ['whatsapp', 'telegram', 'email'] as const;
type Channel = (typeof CHANNELS)[number];
const CHANNEL_LABEL: Record<string, string> = { whatsapp: 'WhatsApp', telegram: 'Telegram', email: 'E-mail em massa' };
const AUDIENCE_STATUSES = ['Ativo', 'Inativo', 'Perdido', 'Encerrado', 'Cancelado'] as const;
// LST-05: valores do cadastro de empresas (schema existente). Não são categorias novas.
const COMPANY_RELATIONSHIPS = ['Cliente potencial', 'Cliente', 'Parceiro', 'Prestador', 'Fornecedor'] as const;
const COMPANY_SIZES = [
  '0 a 10 funcionários', '10 a 20 funcionários', '20 a 50 funcionários', '50 a 100 funcionários',
  '100 a 200 funcionários', 'Acima de 200 funcionários', 'Acima de 1000 funcionários',
] as const;
const LIST_STATUS_LABEL: Record<string, string> = { draft: 'Rascunho', published: 'Publicada', ended: 'Encerrada', expired: 'Vencida' };
const CAMPAIGN_STATUS_LABEL: Record<string, string> = {
  draft: 'Rascunho',
  scheduled: 'Agendada (não dispara)',
  simulated: 'Simulada · não enviada',
  paused: 'Pausada',
  ended: 'Encerrada',
  cancelled: 'Cancelada',
  failed: 'Falhou',
};
const BLOCK_LABEL: Record<string, string> = {
  consentimento_canal_destino_nao_comprovado: 'Consentimento do canal de destino não comprovado',
  janela_7_dias_real_nao_comprovavel: 'Janela real de 7 dias não comprovável',
  aprovacao_volume_nao_configurada: 'Aprovação de volume não configurada',
  envio_externo_nao_configurado: 'Envio externo não configurado',
  email_em_massa_fase_2: 'E-mail em massa é fase 2 (C-03)',
  telegram_conversa_com_bot_nao_comprovavel: 'Telegram: conversa com o bot não comprovável',
  canal_nao_definido: 'Canal não definido',
};
const PROOF_LABEL: Record<string, string> = {
  consentForDestinationChannel: 'Consentimento do canal de destino',
  realSevenDayWindow: 'Janela real de 7 dias',
  realVolumeApproval: 'Aprovação de volume',
  externalDispatch: 'Envio externo',
  localCandidateRule: 'Regra de candidato local',
};
const PROOF_VALUE: Record<string, string> = { unproven: 'não comprovado', unavailable: 'indisponível', not_configured: 'não configurado', local_only: 'somente local' };
const EXCLUDED_LABEL: Record<string, string> = {
  withoutPromotionalConsent: 'Sem consentimento promocional',
  inactiveOrLostStatus: 'Status inativo, perdido, encerrado ou cancelado',
  localCooldown7d: 'Já simulado neste canal nos últimos 7 dias (local)',
};
const MISSING_LABEL: Record<string, string> = { title: 'título público', validUntil: 'validade futura', channel: 'canal', items: 'ao menos um item', activeItems: 'itens ativos' };
const UNAVAILABLE_METRICS: Array<[keyof Metrics, string]> = [
  ['delivered', 'Entregues'],
  ['read', 'Lidas'],
  ['clicks', 'Cliques'],
  ['responses', 'Respostas'],
  ['conversions', 'Conversões'],
  ['failures', 'Falhas'],
  ['costCents', 'Custo'],
];
const AGENDA_NOTE = 'Agendamento é metadado local: não dispara automaticamente. Esta instalação ainda não tem provedor de envio conectado.';

interface Flash { kind: 'ok' | 'error' | 'info'; text: string }

interface ListSummary { id: string; name: string; status: string; channel: Channel | null; validUntil: string | null; itemCount: number; revision: number; updatedAt: string; publishedAt: string | null; endedAt: string | null }
interface ListItem { id: string; productId: string; name: string; type: string; active: boolean; position: number; priceCents: number; discountPercent: number; offerPriceCents: number; specialCondition: string | null }
interface ListDetail {
  id: string; name: string; title: string | null; presentation: string | null; validUntil: string | null; channel: Channel | null;
  audience: { statuses: string[]; companies: CompanyFilter }; status: string; revision: number; updatedAt: string; publishedAt: string | null; endedAt: string | null;
  items: ListItem[]; totalOfferCents: number;
}
type CompanyDim = keyof CompanyFilter;
interface CompanyFilter { relationships: string[]; accountManagerIds: string[]; sizes: string[] }
/** Gerente de conta: somente id e nome, vindos de GET /api/contact-assignment-options. */
interface Manager { id: string; name: string }
interface AudiencePreview {
  listId: string; channel: Channel | null; matched: number; excluded: Record<string, number>; localCandidates: number | null; companyFilterActive?: boolean;
  simulationBlockedBy: string | null; realSendBlockedBy: string[]; proofs: Record<string, string>;
}
interface Product { id: string; name: string; type: string; active: boolean; defaultValueCents?: number }
interface Campaign {
  id: string; name: string; channel: Channel; kind: string; source: string; status: string; audienceSize: number; listId: string | null;
  sourceCampaignId: string | null; scheduleType: ScheduleType; recurrenceFrequency: RecurrenceFrequency | null;
  scheduledAt: string | null; revision: number; createdAt: string; simulatedAt: string | null; endedAt: string | null;
  notSent?: boolean; automaticDispatch?: boolean; message?: string;
}
/** DSP-07: tipo de campanha. Permanente existe só para cobrança por integração (indisponível localmente). */
type ScheduleType = 'pontual' | 'recorrente' | 'permanente';
type RecurrenceFrequency = 'semanal' | 'quinzenal' | 'mensal';
const SCHEDULE_LABEL: Record<string, string> = { pontual: 'Pontual', recorrente: 'Recorrente', permanente: 'Permanente' };
const FREQUENCY_LABEL: Record<string, string> = { semanal: 'semanal', quinzenal: 'quinzenal', mensal: 'mensal' };
function scheduleText(c: Pick<Campaign, 'scheduleType' | 'recurrenceFrequency'>): string {
  const base = SCHEDULE_LABEL[c.scheduleType] ?? c.scheduleType;
  return c.scheduleType === 'recorrente' && c.recurrenceFrequency ? `${base} · ${FREQUENCY_LABEL[c.recurrenceFrequency] ?? c.recurrenceFrequency}` : base;
}
interface Metrics {
  campaignId: string; channel: string; notSent: boolean; simulatedRuns: number; audienceSize: number; candidateStates: Record<string, number>;
  delivered: number | null; read: number | null; clicks: number | null; responses: number | null; conversions: number | null;
  failures: number | null; costCents: number | null; unavailableReason: string;
}
interface ChannelMetrics {
  channel: Channel; campaigns: number; simulatedCampaigns: number; simulatedRuns: number; simulatedAudienceNotSent: number;
  delivered: null; read: null; clicks: null; responses: null; conversions: null; failures: null; costCents: null;
}
interface ChannelMetricsResponse {
  scope: 'organization_all_time'; notSent: true; items: ChannelMetrics[]; unavailableReason: string;
}
interface Recipient { phoneMasked: string | null; category: string | null; channel: string; state: string }

interface FormItem { productId: string; name: string; discountPercent: string; specialCondition: string }
interface ListForm { name: string; title: string; presentation: string; validUntil: string; channel: string; statuses: string[]; companies: CompanyFilter; items: FormItem[] }
interface CampaignForm { listId: string; name: string; scheduleType: ScheduleType; recurrenceFrequency: RecurrenceFrequency | '' }
interface ListFilters { status: string; channel: string; q: string }
interface CampaignFilters { bucket: 'active' | 'ended'; status: string; channel: string; q: string }

const money = (cents: number | null | undefined) => (cents == null ? '—' : (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const dateTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
/** Validade vem como AAAA-MM-DD: formata sem passar por Date, para não deslocar o dia pelo fuso. */
const dateOnly = (ymd: string | null | undefined) => (ymd ? ymd.split('-').reverse().join('/') : '—');
const excludedText = (excluded: Record<string, number> | undefined) =>
  Object.entries(excluded ?? {}).map(([k, v]) => `${EXCLUDED_LABEL[k] ?? k}: ${v}`).join('; ');

/** Converte ISO em valor de datetime-local no fuso deste computador. */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Texto de erro: a mensagem da API é a fonte; códigos conhecidos recebem explicação curta. Nunca apaga rascunhos. */
function errorText(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Não foi possível concluir a operação. Verifique a conexão e tente de novo.';
  const d = err.details ?? {};
  switch (err.code) {
    case 'version_conflict':
      return 'Conflito de revisão: outra pessoa alterou este registro. Seu rascunho continua na tela; confira antes de salvar de novo.';
    case 'forbidden':
      return 'Sem permissão para esta ação. O servidor recusou a operação.';
    case 'unauthenticated':
      return 'Sua sessão expirou. Entre de novo para continuar.';
    case 'list_incomplete':
      return `Lista incompleta para publicação. Falta: ${((d.missing as string[] | undefined) ?? []).map((m) => MISSING_LABEL[m] ?? m).join(', ')}.`;
    case 'channel_blocked':
      return `Canal bloqueado. ${BLOCK_LABEL[String(d.reason)] ?? String(d.reason ?? err.message)}.`;
    case 'audience_empty':
      if (d.matched === 0) return 'Nenhum contato atende ao público escolhido, incluindo os filtros de empresa. Nada foi gravado.';
      return `Nenhum candidato local após as exclusões (${excludedText(d.excluded as Record<string, number> | undefined) || 'sem detalhes'}). Nada foi gravado.`;
    default:
      return err.message;
  }
}

/** LST-07: salvar rascunho exige somente o nome. Canal, público, validade, título e itens podem faltar. */
function validateDraft(f: ListForm): string | null {
  const name = f.name.trim();
  if (name.length < 2 || name.length > 120) return 'Nome interno: use de 2 a 120 caracteres.';
  if (f.title.trim().length > 120) return 'Título público: no máximo 120 caracteres.';
  if (f.presentation.trim().length > 500) return 'Apresentação: no máximo 500 caracteres.';
  if (f.items.length > 50) return 'A lista aceita até 50 itens.';
  for (const it of f.items) {
    const d = Number(it.discountPercent || '0');
    if (!Number.isInteger(d) || d < 0 || d > 90) return `Desconto de "${it.name}": use um número inteiro de 0 a 90.`;
    if (it.specialCondition.trim().length > 200) return `Condição de "${it.name}": no máximo 200 caracteres.`;
  }
  return null;
}

/** Pendências para publicar, calculadas sobre o detalhe salvo. A API continua sendo a autoridade (list_incomplete). */
function publishGaps(d: ListDetail): string[] {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const gaps: string[] = [];
  if (!d.title) gaps.push('título público');
  if (!d.validUntil || d.validUntil < today) gaps.push('validade futura');
  if (!d.channel) gaps.push('canal');
  if (d.items.length === 0) gaps.push('ao menos um item');
  if (d.items.some((i) => !i.active)) gaps.push('itens ativos');
  return gaps;
}

const NO_COMPANY_FILTER = (): CompanyFilter => ({ relationships: [], accountManagerIds: [], sizes: [] });

const listBody = (f: ListForm) => {
  const statuses = AUDIENCE_STATUSES.filter((s) => f.statuses.includes(s));
  // Listas de empresa seguem a ordem do catálogo; gerentes mantêm a ordem escolhida. Vazio = sem filtro.
  const companies: CompanyFilter = {
    relationships: COMPANY_RELATIONSHIPS.filter((x) => f.companies.relationships.includes(x)),
    sizes: COMPANY_SIZES.filter((x) => f.companies.sizes.includes(x)),
    accountManagerIds: f.companies.accountManagerIds,
  };
  return {
    name: f.name.trim(),
    title: f.title.trim(),
    presentation: f.presentation.trim(),
    validUntil: f.validUntil || null,
    channel: f.channel || null,
    // Sem status marcados, o campo é omitido e a API usa o padrão (Ativo).
    audience: { ...(statuses.length > 0 ? { statuses } : {}), companies },
    items: f.items.map((i) => ({ productId: i.productId, discountPercent: Number(i.discountPercent || '0'), specialCondition: i.specialCondition.trim() || null })),
  };
};

const emptyListForm = (): ListForm => ({ name: '', title: '', presentation: '', validUntil: '', channel: '', statuses: ['Ativo'], companies: NO_COMPANY_FILTER(), items: [] });
const formFromDetail = (d: ListDetail): ListForm => ({
  name: d.name,
  title: d.title ?? '',
  presentation: d.presentation ?? '',
  validUntil: d.validUntil ?? '',
  channel: d.channel ?? '',
  statuses: d.audience.statuses,
  companies: { relationships: [...d.audience.companies.relationships], accountManagerIds: [...d.audience.companies.accountManagerIds], sizes: [...d.audience.companies.sizes] },
  items: d.items.map((i) => ({ productId: i.productId, name: i.name, discountPercent: String(i.discountPercent), specialCondition: i.specialCondition ?? '' })),
});

/** Resumo do filtro por empresa para o detalhe. Mostra nomes de gerentes quando a lista de opções está disponível. */
function companySummary(c: CompanyFilter, managers: Manager[] | null): string {
  if (c.relationships.length + c.sizes.length + c.accountManagerIds.length === 0) {
    return 'Sem filtro por empresa: todos os contatos do público, inclusive os que não têm empresa.';
  }
  const parts: string[] = [];
  if (c.relationships.length > 0) parts.push(`Relacionamento: ${c.relationships.join(', ')}`);
  if (c.sizes.length > 0) parts.push(`Porte: ${c.sizes.join(', ')}`);
  if (c.accountManagerIds.length > 0) {
    const names = managers
      ? c.accountManagerIds.map((id) => managers.find((m) => m.id === id)?.name ?? 'indisponível').join(', ')
      : `${c.accountManagerIds.length} selecionado(s)`;
    parts.push(`Gerente: ${names}`);
  }
  return `${parts.join(' · ')}. Só entram contatos vinculados a empresas que atendam às dimensões escolhidas; contatos sem empresa ficam de fora.`;
}

function Notice({ kind, children }: { kind: 'ok' | 'error' | 'info'; children: ReactNode }) {
  return <div className={`notice ${kind === 'ok' ? 'ok' : kind === 'error' ? 'error' : 'info'}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

function Badge({ tone, children }: { tone?: 'ok' | 'warn' | 'bad'; children: ReactNode }) {
  return <span className={tone ? `badge ${tone}` : 'badge'}>{children}</span>;
}

function ModuleHead({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <header className="dsp-head">
      <span className="cfg-page-icon"><Icon name={icon} size={20} /></span>
      <div>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
    </header>
  );
}

// hasMore vem do servidor quando disponível (informa se existe página seguinte, sem página vazia).
function Pager({ offset, count, hasMore, busy, onChange }: { offset: number; count: number; hasMore?: boolean; busy: boolean; onChange: (off: number) => void }) {
  const next = hasMore ?? count >= PAGE;
  return (
    <nav className="dsp-pager" aria-label="Paginação">
      <button className="ghost" disabled={busy || offset === 0} onClick={() => onChange(Math.max(0, offset - PAGE))}>Anterior</button>
      <span className="small muted">{count === 0 ? 'Sem itens' : `Itens ${offset + 1}–${offset + count}`}</span>
      <button className="ghost" disabled={busy || !next} onClick={() => onChange(offset + PAGE)}>Próxima</button>
    </nav>
  );
}

function ErrorWithRetry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="dsp-stack">
      <Notice kind="error">{message}</Notice>
      <button onClick={onRetry}>Tentar de novo</button>
    </div>
  );
}

/** Prévia de público: contagens agregadas, sem nomes, telefones ou e-mails. */
function AudienceBlock({ a, showSimulation }: { a: AudiencePreview; showSimulation: boolean }) {
  return (
    <section className="dsp-section" aria-labelledby="aud-title">
      <h3 id="aud-title">Prévia de público (agregada)</h3>
      <p className="small muted">Contagem agregada: somente números, sem nomes, telefones ou e-mails.{showSimulation ? ' Candidatos locais são a fotografia de uma simulação, não destinatários de envio. Apenas contato Ativo vira candidato; os demais status aparecem como excluídos.' : ' A contagem não representa destinatários de envio; nenhum provedor está conectado.'}</p>
      {a.companyFilterActive && (
        <Notice kind="info">Filtro por empresa ativo: a contagem considera só contatos vinculados às empresas selecionadas. Campanhas alcançam apenas esses contatos; contatos sem empresa ficam de fora.</Notice>
      )}
      <dl className="ctx-kv">
        <dt>Contatos que atendem ao filtro</dt><dd>{a.matched}</dd>
        {showSimulation && <>
          <dt>Candidatos locais</dt><dd>{a.localCandidates ?? 'Não se aplica a este canal'}</dd>
          <dt>Simulação local</dt>
          <dd>
            {a.simulationBlockedBy
              ? <Badge tone="bad">Bloqueada: {BLOCK_LABEL[a.simulationBlockedBy] ?? a.simulationBlockedBy}</Badge>
              : <Badge tone="ok">Possível · registra "não enviado"</Badge>}
          </dd>
        </>}
      </dl>
      <h4 className="dsp-h4">Excluídos</h4>
      <ul className="plain small">
        {Object.entries(a.excluded).filter(([k]) => showSimulation || k !== 'localCooldown7d').map(([k, v]) => <li key={k}>{EXCLUDED_LABEL[k] ?? k}: {v}</li>)}
      </ul>
      <h4 className="dsp-h4">Envio real</h4>
      <p><Badge tone="bad">Bloqueado</Badge></p>
      <ul className="plain small" aria-label="Razões de bloqueio do envio real">
        {a.realSendBlockedBy.map((r) => <li key={r}>{BLOCK_LABEL[r] ?? r}</li>)}
      </ul>
      <h4 className="dsp-h4">Provas</h4>
      <ul className="plain small">
        {Object.entries(a.proofs).filter(([k]) => showSimulation || k !== 'localCandidateRule').map(([k, v]) => <li key={k}>{PROOF_LABEL[k] ?? k}: {PROOF_VALUE[v] ?? v}</li>)}
      </ul>
    </section>
  );
}

/** LST-05: filtros de empresa (relacionamento, porte e gerente). Contagem agregada; não cria destinatário de empresa. */
function CompanyFilterFieldset({ value, onToggle, available, managers, managersBusy, managersError, onRetryManagers }: {
  value: CompanyFilter;
  onToggle: (dim: CompanyDim, v: string, on: boolean) => void;
  available: boolean;
  managers: Manager[] | null;
  managersBusy: boolean;
  managersError: string | null;
  onRetryManagers: () => void;
}) {
  // Gerentes já escolhidos que não aparecem na lista ativa (inativos ou de outro estado) continuam visíveis para desmarcar.
  const unknown = managers ? value.accountManagerIds.filter((id) => !managers.some((m) => m.id === id)) : [];
  return (
    <fieldset className="dsp-company-filter">
      <legend>Público por empresa (opcional)</legend>
      <p id="company-filter-help" className="small muted">
        Campanhas alcançam somente contatos vinculados às empresas selecionadas. Dentro de cada grupo basta uma opção; entre grupos, todas as escolhidas precisam valer. Sem filtro, entram todos os contatos do público.
      </p>
      <div className="dsp-company-grid">
        <fieldset className="dsp-subfieldset" aria-describedby="company-filter-help">
          <legend>Relacionamento da empresa</legend>
          {COMPANY_RELATIONSHIPS.map((v) => (
            <label key={v} className="dsp-check">
              <input type="checkbox" checked={value.relationships.includes(v)} onChange={(e) => onToggle('relationships', v, e.target.checked)} />
              {v}
            </label>
          ))}
        </fieldset>
        <fieldset className="dsp-subfieldset" aria-describedby="company-filter-help">
          <legend>Porte da empresa</legend>
          {COMPANY_SIZES.map((v) => (
            <label key={v} className="dsp-check">
              <input type="checkbox" checked={value.sizes.includes(v)} onChange={(e) => onToggle('sizes', v, e.target.checked)} />
              {v}
            </label>
          ))}
        </fieldset>
        <fieldset className="dsp-subfieldset" aria-describedby="company-filter-help">
          <legend>Gerente de contas da empresa</legend>
          {!available && <p className="small muted">Sem permissão para listar gerentes (contact.read). Este filtro não pode ser editado aqui.</p>}
          {available && managersBusy && <p className="small muted" role="status">Carregando gerentes…</p>}
          {available && managersError && <ErrorWithRetry message={managersError} onRetry={onRetryManagers} />}
          {available && managers && managers.length === 0 && unknown.length === 0 && <p className="small muted">Nenhum gerente de contas ativo cadastrado.</p>}
          {available && managers && (managers.length > 0 || unknown.length > 0) && (
            <div className="dsp-check-list">
              {managers.map((m) => (
                <label key={m.id} className="dsp-check">
                  <input type="checkbox" checked={value.accountManagerIds.includes(m.id)} onChange={(e) => onToggle('accountManagerIds', m.id, e.target.checked)} />
                  {m.name}
                </label>
              ))}
              {unknown.map((id) => (
                <label key={id} className="dsp-check">
                  <input type="checkbox" checked onChange={(e) => onToggle('accountManagerIds', id, e.target.checked)} />
                  Gerente indisponível (desmarque para remover)
                </label>
              ))}
            </div>
          )}
        </fieldset>
      </div>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// Listas Inteligentes
// ---------------------------------------------------------------------------

export function ListasInteligentes({ me }: { me: Me }) {
  const canView = can(me, 'lst.view');
  const canManage = can(me, 'lst.manage');
  const canEdit = can(me, 'lst.edit');
  const canPublish = can(me, 'lst.publish');
  const canAudience = canView && can(me, 'contact.read');
  const canProducts = can(me, 'products.view');

  const [filters, setFilters] = useState<ListFilters>({ status: '', channel: '', q: '' });
  const [qDraft, setQDraft] = useState('');
  const [offset, setOffset] = useState(0);
  const [lists, setLists] = useState<ListSummary[] | null>(null);
  const [listsHasMore, setListsHasMore] = useState(false);
  const [listsError, setListsError] = useState<string | null>(null);
  const [listsBusy, setListsBusy] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedRef = useRef<string | null>(null);
  const [detail, setDetail] = useState<ListDetail | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [audience, setAudience] = useState<AudiencePreview | null>(null);
  const [audienceError, setAudienceError] = useState<string | null>(null);

  const [products, setProducts] = useState<Product[] | null>(null);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [productToAdd, setProductToAdd] = useState('');

  const [managers, setManagers] = useState<Manager[] | null>(null);
  const [managersError, setManagersError] = useState<string | null>(null);
  const [managersBusy, setManagersBusy] = useState(false);

  const [mode, setMode] = useState<'new' | 'edit' | null>(null);
  const [form, setForm] = useState<ListForm>(emptyListForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);

  const [confirmAction, setConfirmAction] = useState<'publish' | 'end' | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [publicLink, setPublicLink] = useState<string | null>(null);

  const loadLists = useCallback(async (f: ListFilters, off: number) => {
    setListsBusy(true);
    setListsError(null);
    const qs = new URLSearchParams({ limit: String(PAGE), offset: String(off) });
    if (f.status) qs.set('status', f.status);
    if (f.channel) qs.set('channel', f.channel);
    if (f.q.trim().length >= 2) qs.set('q', f.q.trim());
    try {
      const res = await api<{ items: ListSummary[]; hasMore: boolean }>('GET', `/api/lst/lists?${qs}`);
      setLists(res.items);
      setListsHasMore(res.hasMore);
    } catch (err) {
      setListsError(errorText(err));
    } finally {
      setListsBusy(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setPublicLink(null);
    setDetailBusy(true);
    setDetailError(null);
    setAudienceError(null);
    try {
      const d = await api<ListDetail>('GET', `/api/lst/lists/${id}`);
      if (selectedRef.current !== id) return;
      setDetail(d);
      setAudience(null);
      if (canAudience) {
        try {
          const a = await api<AudiencePreview>('GET', `/api/lst/lists/${id}/audience`);
          if (selectedRef.current === id) setAudience(a);
        } catch (err) {
          if (selectedRef.current === id) setAudienceError(errorText(err));
        }
      }
    } catch (err) {
      if (selectedRef.current === id) {
        setDetail(null);
        setDetailError(errorText(err));
      }
    } finally {
      if (selectedRef.current === id) setDetailBusy(false);
    }
  }, [canAudience]);

  useEffect(() => {
    if (canView) void loadLists(filters, offset);
  }, [canView, filters, offset, loadLists]);

  useEffect(() => {
    if (!canManage || !canProducts) return;
    api<{ items: Product[] }>('GET', '/api/products?status=active')
      .then((r) => setProducts(r.items.filter((p) => p.active)))
      .catch((err) => setProductsError(errorText(err)));
  }, [canManage, canProducts]);

  /** Gerentes para o filtro: somente id e nome do endpoint existente de atribuição (exige contact.read). */
  const loadManagers = useCallback(async () => {
    setManagersBusy(true);
    setManagersError(null);
    try {
      const r = await api<{ items: Manager[] }>('GET', '/api/contact-assignment-options');
      setManagers(r.items.map((m) => ({ id: m.id, name: m.name })));
    } catch (err) {
      setManagersError(errorText(err));
    } finally {
      setManagersBusy(false);
    }
  }, []);

  useEffect(() => {
    if (canAudience) void loadManagers();
  }, [canAudience, loadManagers]);

  const select = (id: string) => {
    selectedRef.current = id;
    setSelectedId(id);
    setDetail(null);
    setMode(null);
    setConfirmAction(null);
    setConflict(false);
    void loadDetail(id);
  };

  const startNew = () => {
    selectedRef.current = null;
    setSelectedId(null);
    setDetail(null);
    setDetailError(null);
    setAudience(null);
    setForm(emptyListForm());
    setFormError(null);
    setConflict(false);
    setConfirmAction(null);
    setFlash(null);
    setMode('new');
  };

  const startEdit = (d: ListDetail) => {
    setForm(formFromDetail(d));
    setFormError(null);
    setConflict(false);
    setFlash(null);
    setMode('edit');
  };

  const cancelEdit = () => {
    setMode(null);
    setFormError(null);
    setConflict(false);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage || saving) return;
    const problem = validateDraft(form);
    if (problem) {
      setFormError(problem);
      return;
    }
    setSaving(true);
    setFormError(null);
    setConflict(false);
    try {
      if (mode === 'new') {
        const created = await api<ListDetail>('POST', '/api/lst/lists', listBody(form));
        setMode(null);
        setFlash({ kind: 'ok', text: 'Rascunho criado. Ele não foi publicado nem enviado.' });
        select(created.id);
        void loadLists(filters, offset);
      } else if (mode === 'edit' && detail) {
        await api('PUT', `/api/lst/lists/${detail.id}`, { ...listBody(form), expectedRevision: detail.revision });
        setMode(null);
        setFlash({ kind: 'ok', text: 'Rascunho atualizado. Nada foi publicado nem enviado.' });
        await Promise.all([loadDetail(detail.id), loadLists(filters, offset)]);
      }
    } catch (err) {
      setFormError(errorText(err));
      setConflict(err instanceof ApiError && err.code === 'version_conflict');
    } finally {
      setSaving(false);
    }
  };

  /** Conflito: busca a revisão atual e mantém o texto digitado. Salvar de novo substitui a versão atual, por escolha explícita. */
  const keepDraftAndRefresh = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      const latest = await api<ListDetail>('GET', `/api/lst/lists/${detail.id}`);
      setDetail(latest);
      setConflict(false);
      setFormError(latest.status === 'draft'
        ? 'Revisão atual carregada. Seu texto foi mantido: confira os dados e salve de novo para substituir a versão atual.'
        : 'A lista não está mais em rascunho e não pode ser salva. Seu texto foi mantido aqui; duplique a lista para criar uma nova edição.');
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    if (!detail) return;
    setBusy(true);
    setFlash(null);
    try {
      const r = await api<{ publication: { revision: number } }>('POST', `/api/lst/lists/${detail.id}/publish`);
      setConfirmAction(null);
      setPublicLink(null);
      setFlash({ kind: 'ok', text: `Oferta publicada (revisão ${r.publication.revision}). Ela ainda não está compartilhada; emita um link público quando estiver pronta.` });
      await Promise.all([loadDetail(detail.id), loadLists(filters, offset)]);
    } catch (err) {
      setConfirmAction(null);
      setFlash({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  const issuePublicLink = async () => {
    if (!detail) return;
    setBusy(true); setFlash(null); setPublicLink(null);
    try {
      const r = await api<{ publicToken: string }>('POST', `/api/lst/lists/${detail.id}/public-link`);
      const link = `${window.location.origin}/oferta/#${r.publicToken}`;
      setPublicLink(link);
      try {
        await navigator.clipboard.writeText(link);
        setFlash({ kind: 'ok', text: 'Novo link emitido e copiado. O link anterior, se existia, foi revogado.' });
      } catch {
        setFlash({ kind: 'info', text: 'Novo link emitido. Copie-o no campo abaixo; o link anterior, se existia, foi revogado.' });
      }
    } catch (err) {
      setFlash({ kind: 'error', text: errorText(err) });
    } finally { setBusy(false); }
  };

  const endOffer = async () => {
    if (!detail) return;
    setBusy(true);
    setFlash(null);
    try {
      await api('POST', `/api/lst/lists/${detail.id}/end`);
      setConfirmAction(null);
      setFlash({ kind: 'ok', text: 'Oferta encerrada. A lista continua registrada e não pode ser editada.' });
      await Promise.all([loadDetail(detail.id), loadLists(filters, offset)]);
    } catch (err) {
      setConfirmAction(null);
      setFlash({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  const duplicate = async (id: string) => {
    setBusy(true);
    setFlash(null);
    try {
      const copy = await api<ListDetail>('POST', `/api/lst/lists/${id}/duplicate`);
      setFlash({ kind: 'ok', text: 'Cópia criada como rascunho. A lista original não foi alterada.' });
      select(copy.id);
      void loadLists(filters, offset);
    } catch (err) {
      setFlash({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  const addItem = () => {
    const p = products?.find((x) => x.id === productToAdd);
    if (!p || form.items.some((i) => i.productId === p.id) || form.items.length >= 50) return;
    setForm((f) => ({ ...f, items: [...f.items, { productId: p.id, name: p.name, discountPercent: '0', specialCondition: '' }] }));
    setProductToAdd('');
  };
  const updateItem = (index: number, patch: Partial<FormItem>) =>
    setForm((f) => ({ ...f, items: f.items.map((it, i) => (i === index ? { ...it, ...patch } : it)) }));
  const moveItem = (index: number, delta: -1 | 1) =>
    setForm((f) => {
      const items = [...f.items];
      const j = index + delta;
      if (j < 0 || j >= items.length) return f;
      [items[index], items[j]] = [items[j], items[index]];
      return { ...f, items };
    });
  const removeItem = (index: number) => setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== index) }));
  const toggleStatus = (s: string, on: boolean) =>
    setForm((f) => ({ ...f, statuses: on ? AUDIENCE_STATUSES.filter((x) => x === s || f.statuses.includes(x)) : f.statuses.filter((x) => x !== s) }));
  const toggleCompany = (dim: CompanyDim, v: string, on: boolean) =>
    setForm((f) => {
      const rest = f.companies[dim].filter((x) => x !== v);
      return { ...f, companies: { ...f.companies, [dim]: on ? [...rest, v] : rest } };
    });

  if (!canView) {
    return (
      <div className="dsp">
        <ModuleHead icon="spark" title="Listas Inteligentes">Ofertas e rascunhos registrados nesta organização.</ModuleHead>
        <Notice kind="info">Sem permissão para visualizar listas (lst.view). Peça acesso à administração da organização.</Notice>
      </div>
    );
  }

  const editing = mode !== null;
  const offerTotal = form.items.reduce((sum, it) => {
    const p = products?.find((x) => x.id === it.productId);
    const price = p?.defaultValueCents ?? 0;
    const d = Number(it.discountPercent || '0');
    return sum + Math.round((price * (100 - (Number.isFinite(d) ? d : 0))) / 100);
  }, 0);

  return (
    <div className="dsp">
      <ModuleHead icon="spark" title="Listas Inteligentes">
        Ofertas e rascunhos registrados nesta organização. Publicar congela uma revisão; um link público pode ser emitido separadamente. Nenhuma mensagem é enviada.
      </ModuleHead>
      <Notice kind="info">{isEvaluationBuild
        ? 'Ambiente de avaliação com dados fictícios. Esta tela não envia mensagens nem publica ofertas externamente.'
        : 'Nenhum provedor de envio está conectado. Esta tela não envia mensagens nem publica ofertas externamente.'}</Notice>
      {flash && <Notice kind={flash.kind}>{flash.text}</Notice>}

      {/* Sem lista aberta, a coluna da lista ganha largura e o painel de detalhe ocioso fica estreito (apresentação apenas). */}
      <div className={!editing && !selectedId ? 'dsp-layout dsp-idle' : 'dsp-layout'}>
        <section className="card dsp-col" aria-labelledby="lists-title">
          <div className="dsp-bar">
            <h2 id="lists-title" className="dsp-h2">Listas</h2>
            {canManage && <button className="primary" onClick={startNew} disabled={busy || saving}>Nova lista</button>}
          </div>

          <form className="dsp-filters" role="search" onSubmit={(e) => { e.preventDefault(); setOffset(0); setFilters((f) => ({ ...f, q: qDraft })); }}>
            <label>Situação
              <select value={filters.status} onChange={(e) => { setOffset(0); setFilters((f) => ({ ...f, status: e.target.value })); }}>
                <option value="">Todas</option>
                <option value="draft">Rascunho</option>
                <option value="published">Publicada</option>
                <option value="expired">Vencida</option>
                <option value="ended">Encerrada</option>
              </select>
            </label>
            <label>Canal
              <select value={filters.channel} onChange={(e) => { setOffset(0); setFilters((f) => ({ ...f, channel: e.target.value })); }}>
                <option value="">Todos</option>
                {CHANNELS.map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>)}
              </select>
            </label>
            <label>Buscar por nome
              <input type="search" value={qDraft} maxLength={100} placeholder="Mínimo de 2 letras" onChange={(e) => setQDraft(e.target.value)} />
            </label>
            <button className="ghost" type="submit">Buscar</button>
          </form>

          {listsBusy && (lists ? <p className="muted small" role="status">Atualizando…</p> : <EmptyState tone="loading" compact title="Carregando listas…" />)}
          {listsError && <ErrorWithRetry message={listsError} onRetry={() => void loadLists(filters, offset)} />}
          {lists && lists.length === 0 && !listsError && (
            <EmptyState icon="spark" compact title={filters.status || filters.channel || filters.q ? 'Nenhuma lista com estes filtros' : 'Nenhuma lista cadastrada'}>
              {filters.status || filters.channel || filters.q ? 'Ajuste a situação, o canal ou a busca.' : canManage ? 'Use “Nova lista” para criar o primeiro rascunho.' : 'As listas criadas pela sua equipe aparecem aqui.'}
            </EmptyState>
          )}
          {lists && lists.length > 0 && (
            <ul className="dsp-list" aria-label="Listas inteligentes">
              {lists.map((l) => (
                <li key={l.id}>
                  <button className="dsp-item" aria-current={l.id === selectedId ? 'true' : undefined}
                    onClick={() => { setFlash(null); select(l.id); }}>
                    <span className="dsp-item-top">
                      <span className="dsp-item-name">{l.name}</span>
                      <Badge tone={l.status === 'published' ? 'ok' : l.status === 'expired' ? 'warn' : undefined}>{LIST_STATUS_LABEL[l.status] ?? l.status}</Badge>
                    </span>
                    <span className="dsp-meta">{l.channel ? CHANNEL_LABEL[l.channel] : 'Canal não definido'} · {l.itemCount} item(ns) · validade {dateOnly(l.validUntil)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {lists && <Pager offset={offset} count={lists.length} hasMore={listsHasMore} busy={listsBusy} onChange={setOffset} />}
        </section>

        <section className="card dsp-col" aria-labelledby="list-detail-title">
          {editing && (
            <form className="dsp-form" onSubmit={save} aria-labelledby="list-detail-title" noValidate>
              <h2 id="list-detail-title" className="dsp-h2">{mode === 'new' ? 'Nova lista (rascunho)' : 'Editar rascunho'}</h2>
              {!canProducts && <Notice kind="info">Sem permissão para ver o catálogo (products.view): não é possível adicionar produtos agora.</Notice>}
              {productsError && <Notice kind="error">Catálogo indisponível: {productsError}</Notice>}
              <label>Nome interno
                <input value={form.name} minLength={2} maxLength={120} required onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              </label>
              <label>Título público (obrigatório para publicar)
                <input value={form.title} maxLength={120} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
              </label>
              <label>Apresentação (até 500 caracteres)
                <textarea rows={3} value={form.presentation} maxLength={500} onChange={(e) => setForm((f) => ({ ...f, presentation: e.target.value }))} />
              </label>
              <div className="dsp-grid-2">
                <label>Validade (data)
                  <input type="date" value={form.validUntil} onChange={(e) => setForm((f) => ({ ...f, validUntil: e.target.value }))} />
                </label>
                <label>Canal (obrigatório só para publicar)
                  <select value={form.channel} onChange={(e) => setForm((f) => ({ ...f, channel: e.target.value }))}>
                    <option value="">Definir depois</option>
                    {CHANNELS.map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>)}
                  </select>
                </label>
              </div>
              {form.channel && form.channel !== 'whatsapp' && (
                <Notice kind="info">{isEvaluationBuild
                  ? `${CHANNEL_LABEL[form.channel]} não pode ser simulado: ${BLOCK_LABEL[form.channel === 'email' ? 'email_em_massa_fase_2' : 'telegram_conversa_com_bot_nao_comprovavel']}.`
                  : `Provedor de ${CHANNEL_LABEL[form.channel]} não conectado nesta instalação.`}</Notice>
              )}
              <fieldset>
                <legend>Público: status de contato (padrão Ativo; ajuste para diagnóstico)</legend>
                {AUDIENCE_STATUSES.map((s) => (
                  <label key={s} className="dsp-check">
                    <input type="checkbox" checked={form.statuses.includes(s)} onChange={(e) => toggleStatus(s, e.target.checked)} />
                    {s}
                  </label>
                ))}
              </fieldset>
              <CompanyFilterFieldset
                value={form.companies}
                onToggle={toggleCompany}
                available={canAudience}
                managers={managers}
                managersBusy={managersBusy}
                managersError={managersError}
                onRetryManagers={() => void loadManagers()}
              />
              <fieldset>
                <legend>Produtos e serviços ativos ({form.items.length}/50)</legend>
                <div className="dsp-items">
                  {form.items.length === 0 && <p className="muted small">Nenhum item. Rascunho pode ser salvo sem itens; publicar exige ao menos um.</p>}
                  {form.items.map((it, i) => {
                    const p = products?.find((x) => x.id === it.productId);
                    return (
                      <div className="dsp-item-row" key={it.productId}>
                        <div className="dsp-item-label">
                          <span className="dsp-item-name">{it.name}</span>
                          <span className="small muted">Preço: {money(p?.defaultValueCents)}</span>
                        </div>
                        <label>Desconto %
                          <input type="number" inputMode="numeric" min={0} max={90} step={1} value={it.discountPercent}
                            onChange={(e) => updateItem(i, { discountPercent: e.target.value })} />
                        </label>
                        <label>Condição especial (opcional)
                          <input value={it.specialCondition} maxLength={200} onChange={(e) => updateItem(i, { specialCondition: e.target.value })} />
                        </label>
                        <div className="dsp-actions">
                          <button type="button" className="ghost" aria-label={`Subir ${it.name}`} disabled={i === 0} onClick={() => moveItem(i, -1)}>↑</button>
                          <button type="button" className="ghost" aria-label={`Descer ${it.name}`} disabled={i === form.items.length - 1} onClick={() => moveItem(i, 1)}>↓</button>
                          <button type="button" className="ghost" aria-label={`Remover ${it.name}`} onClick={() => removeItem(i)}>Remover</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {products && (
                  <div className="row">
                    <label>Adicionar produto ou serviço
                      <select value={productToAdd} onChange={(e) => setProductToAdd(e.target.value)}>
                        <option value="">Selecione</option>
                        {products.filter((p) => !form.items.some((i) => i.productId === p.id)).map((p) => (
                          <option key={p.id} value={p.id}>{p.name} ({money(p.defaultValueCents)})</option>
                        ))}
                      </select>
                    </label>
                    <button type="button" onClick={addItem} disabled={!productToAdd || form.items.length >= 50}>Adicionar</button>
                  </div>
                )}
                <p className="small muted">Total estimado da oferta: {money(offerTotal)}. O servidor calcula o valor final.</p>
              </fieldset>
              {formError && <Notice kind="error">{formError}</Notice>}
              <div className="row end">
                {conflict && <button type="button" onClick={() => void keepDraftAndRefresh()} disabled={saving}>Carregar revisão atual e manter meu texto</button>}
                <button type="button" className="ghost" onClick={cancelEdit} disabled={saving}>Cancelar</button>
                <button className="primary" disabled={saving}>{saving ? 'Salvando…' : 'Salvar rascunho'}</button>
              </div>
            </form>
          )}

          {!editing && !selectedId && (
            <EmptyState icon="spark" tone="idle" title="Nenhuma lista selecionada">
              Selecione uma lista para ver itens, validade e prévia de público{canManage ? ', ou crie um rascunho' : ''}.
            </EmptyState>
          )}
          {!editing && selectedId && detailError && <ErrorWithRetry message={detailError} onRetry={() => void loadDetail(selectedId)} />}
          {!editing && selectedId && !detail && !detailError && <EmptyState tone="loading" compact title="Carregando lista…" />}

          {!editing && detail && (
            <div className="dsp-section">
              <div className="dsp-bar">
                <h2 id="list-detail-title" className="dsp-h2">{detail.name}</h2>
                <div className="dsp-badges">
                  <Badge tone={detail.status === 'published' ? 'ok' : detail.status === 'expired' ? 'warn' : undefined}>{LIST_STATUS_LABEL[detail.status] ?? detail.status}</Badge>
                  {detail.channel && <Badge>{CHANNEL_LABEL[detail.channel]}</Badge>}
                  <span className="small muted">Revisão {detail.revision}</span>
                </div>
              </div>
              <dl className="ctx-kv">
                <dt>Título público</dt><dd>{detail.title || 'Não informado'}</dd>
                <dt>Apresentação</dt><dd>{detail.presentation || 'Não informada'}</dd>
                <dt>Validade</dt><dd>{dateOnly(detail.validUntil)}</dd>
                <dt>Público</dt><dd>{detail.audience.statuses.join(', ')}</dd>
                <dt>Público por empresa</dt><dd>{companySummary(detail.audience.companies, managers)}</dd>
                <dt>Publicada em</dt><dd>{dateTime(detail.publishedAt)}</dd>
                <dt>Encerrada em</dt><dd>{dateTime(detail.endedAt)}</dd>
              </dl>
              {detail.status !== 'draft' && (
                <Notice kind="info">Snapshot publicado e imutável. A página pública mostra somente título, apresentação, itens, preços e validade; não inclui escolha/contratação, envio, PDF ou chat.</Notice>
              )}

              <div className="dsp-actions">
            {canEdit && detail.status === 'draft' && <button onClick={() => startEdit(detail)} disabled={busy}>Editar rascunho</button>}
            {canEdit && <button onClick={() => void duplicate(detail.id)} disabled={busy}>Duplicar</button>}
                {canPublish && detail.status === 'draft' && (
                  <button onClick={() => setConfirmAction('publish')} disabled={busy || publishGaps(detail).length > 0}>Publicar oferta</button>
                )}
                {canPublish && detail.status === 'published' && <button onClick={() => void issuePublicLink()} disabled={busy}>Emitir/renovar link público</button>}
                {canPublish && (detail.status === 'published' || detail.status === 'expired') && <button className="danger" onClick={() => setConfirmAction('end')} disabled={busy}>Encerrar oferta</button>}
              </div>

              {publicLink && <div className="dsp-public-link" role="status">
                <label htmlFor="lst-public-link">Link público — exibido somente nesta sessão</label>
                <input id="lst-public-link" readOnly value={publicLink} onFocus={(event) => event.currentTarget.select()} />
                <p className="small muted">Emitir outro link revoga este. Encerrar a oferta também o invalida. Compartilhe apenas a oferta aprovada pela sua organização.</p>
              </div>}

              {detail.status === 'draft' && publishGaps(detail).length > 0 && (
                <Notice kind="info">Para publicar faltam: {publishGaps(detail).join(', ')}. Salvar o rascunho não exige isso.</Notice>
              )}

              {confirmAction === 'publish' && (
                <div className="dsp-confirm" role="group" aria-label="Confirmar publicação da oferta">
                  <p className="small">Publicar congela título, itens e validade em um snapshot. A oferta só ficará acessível externamente se você emitir o link público depois. Nenhuma mensagem será enviada.</p>
                  <div className="row end">
                    <button className="ghost" onClick={() => setConfirmAction(null)} disabled={busy}>Cancelar</button>
                    <button className="primary" onClick={() => void publish()} disabled={busy}>Confirmar publicação</button>
                  </div>
                </div>
              )}
              {confirmAction === 'end' && (
                <div className="dsp-confirm" role="group" aria-label="Confirmar encerramento">
                  <p className="small">{isEvaluationBuild
                    ? 'Encerrar a oferta impede novas simulações com esta lista. Esta ação não envia mensagens.'
                    : 'Encerrar a oferta registra seu encerramento; a lista continuará disponível para consulta. Esta ação não envia mensagens.'}</p>
                  <div className="row end">
                    <button className="ghost" onClick={() => setConfirmAction(null)} disabled={busy}>Cancelar</button>
                    <button className="danger" onClick={() => void endOffer()} disabled={busy}>Confirmar encerramento</button>
                  </div>
                </div>
              )}

              <h3 className="dsp-h4">Itens ({detail.items.length})</h3>
              {detail.items.length === 0
                ? <p className="muted small">Sem itens.</p>
                : (
                  <div className="dsp-table-wrap">
                    <table className="grid">
                      <thead>
                        <tr><th scope="col">Produto ou serviço</th><th scope="col">Preço</th><th scope="col">Desconto</th><th scope="col">Oferta</th><th scope="col">Condição</th></tr>
                      </thead>
                      <tbody>
                        {detail.items.map((it) => (
                          <tr key={it.id}>
                            <td>{it.name}{!it.active && <> <Badge tone="warn">Inativo</Badge></>}</td>
                            <td>{money(it.priceCents)}</td>
                            <td>{it.discountPercent}%</td>
                            <td>{money(it.offerPriceCents)}</td>
                            <td>{it.specialCondition || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              <p className="small"><strong>Total da oferta:</strong> {money(detail.totalOfferCents)}</p>

              {canAudience && audience && <AudienceBlock a={audience} showSimulation={isEvaluationBuild} />}
              {canAudience && !audience && !audienceError && <p className="muted small" role="status">Carregando prévia de público…</p>}
              {canAudience && audienceError && (
                <ErrorWithRetry message={`Prévia de público indisponível: ${audienceError}`} onRetry={() => { if (selectedId) void loadDetail(selectedId); }} />
              )}
              {!canAudience && <Notice kind="info">Prévia de público exige as permissões lst.view e contact.read.</Notice>}
            </div>
          )}
          {!editing && detailBusy && detail && <p className="muted small" role="status">Atualizando…</p>}
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Central de Disparos
// ---------------------------------------------------------------------------

export function CentralDisparos({ me }: { me: Me }) {
  const canView = can(me, 'dsp.view');
  const canManage = can(me, 'dsp.manage');
  const canLaunch = isEvaluationBuild && can(me, 'dsp.launch');
  const canPause = can(me, 'dsp.pause');
  const canEnd = can(me, 'dsp.end');
  const canReport = isEvaluationBuild && can(me, 'dsp.report');
  const canRecipients = isEvaluationBuild && can(me, 'dsp.recipients.view') && can(me, 'contact.read');
  const canLists = can(me, 'lst.view');
  const canAudience = canLists && can(me, 'contact.read');
  /** Simulação lê a lista vinculada: exige dsp.launch junto de lst.view. A API também confere. */
  const canSimulate = canLaunch && canLists;

  const [filters, setFilters] = useState<CampaignFilters>({ bucket: 'active', status: '', channel: '', q: '' });
  const [campaignQDraft, setCampaignQDraft] = useState('');
  const [offset, setOffset] = useState(0);
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [campaignsHasMore, setCampaignsHasMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [listBusy, setListBusy] = useState(false);
  const [channelMetrics, setChannelMetrics] = useState<ChannelMetricsResponse | null>(null);
  const [channelMetricsError, setChannelMetricsError] = useState<string | null>(null);

  const [lists, setLists] = useState<ListSummary[] | null>(null);
  const [listsError, setListsError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedRef = useRef<string | null>(null);
  const [detail, setDetail] = useState<Campaign | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [recipients, setRecipients] = useState<{ items: Recipient[]; count: number; offset: number } | null>(null);
  const [recipientsBusy, setRecipientsBusy] = useState(false);
  const [recipientsError, setRecipientsError] = useState<string | null>(null);
  const [audience, setAudience] = useState<AudiencePreview | null>(null);
  const [audienceError, setAudienceError] = useState<string | null>(null);

  const [mode, setMode] = useState<'new' | 'edit' | null>(null);
  const [form, setForm] = useState<CampaignForm>({ listId: '', name: '', scheduleType: 'pontual', recurrenceFrequency: '' });
  const [formError, setFormError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);

  const [scheduleAt, setScheduleAt] = useState('');
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [simConfirm, setSimConfirm] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'pause' | 'end' | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);

  const loadCampaigns = useCallback(async (f: CampaignFilters, off: number) => {
    setListBusy(true);
    setListError(null);
    const qs = new URLSearchParams({ limit: String(PAGE), offset: String(off), bucket: f.bucket });
    if (f.status) qs.set('status', f.status);
    if (f.channel) qs.set('channel', f.channel);
    if (f.q) qs.set('q', f.q);
    try {
      const res = await api<{ items: Campaign[]; hasMore: boolean }>('GET', `/api/dsp/campaigns?${qs}`);
      setCampaigns(res.items);
      setCampaignsHasMore(res.hasMore);
    } catch (err) {
      setListError(errorText(err));
    } finally {
      setListBusy(false);
    }
  }, []);

  const loadChannelMetrics = useCallback(async () => {
    if (!canReport) return;
    try {
      const result = await api<ChannelMetricsResponse>('GET', '/api/dsp/metrics/by-channel');
      setChannelMetrics(result);
      setChannelMetricsError(null);
    } catch (err) {
      setChannelMetricsError(errorText(err));
    }
  }, [canReport]);

  const loadLists = useCallback(async () => {
    if (!canLists) return;
    try {
      const res = await api<{ items: ListSummary[] }>('GET', `/api/lst/lists?limit=${PAGE * 2}`);
      setLists(res.items);
      setListsError(null);
    } catch (err) {
      setListsError(errorText(err));
    }
  }, [canLists]);

  const fetchRecipients = useCallback(async (id: string, off: number) => {
    setRecipientsBusy(true);
    setRecipientsError(null);
    try {
      const r = await api<{ items: Recipient[]; count: number }>('GET', `/api/dsp/campaigns/${id}/recipients?state=simulated_not_sent&limit=${PAGE}&offset=${off}`);
      if (selectedRef.current === id) setRecipients({ items: r.items, count: r.count, offset: off });
    } catch (err) {
      if (selectedRef.current === id) setRecipientsError(errorText(err));
    } finally {
      if (selectedRef.current === id) setRecipientsBusy(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setDetailBusy(true);
    setDetailError(null);
    setMetricsError(null);
    setAudienceError(null);
    try {
      const d = await api<Campaign>('GET', `/api/dsp/campaigns/${id}`);
      if (selectedRef.current !== id) return;
      setDetail(d);
      setScheduleAt(toLocalInput(d.scheduledAt));
      setScheduleError(null);
      setMetrics(null);
      setRecipients(null);
      setAudience(null);
      const tasks: Array<Promise<void>> = [];
      if (canReport) {
        tasks.push(api<Metrics>('GET', `/api/dsp/campaigns/${id}/metrics`)
          .then((m) => { if (selectedRef.current === id) setMetrics(m); })
          .catch((err) => { if (selectedRef.current === id) setMetricsError(errorText(err)); }));
      }
      if (canRecipients && d.status === 'simulated') tasks.push(fetchRecipients(id, 0));
      if (canAudience && d.listId) {
        tasks.push(api<AudiencePreview>('GET', `/api/lst/lists/${d.listId}/audience`)
          .then((a) => { if (selectedRef.current === id) setAudience(a); })
          .catch((err) => { if (selectedRef.current === id) setAudienceError(errorText(err)); }));
      }
      await Promise.all(tasks);
    } catch (err) {
      if (selectedRef.current === id) {
        setDetail(null);
        setDetailError(errorText(err));
      }
    } finally {
      if (selectedRef.current === id) setDetailBusy(false);
    }
  }, [canReport, canRecipients, canAudience, fetchRecipients]);

  useEffect(() => {
    if (canView) void loadCampaigns(filters, offset);
  }, [canView, filters, offset, loadCampaigns]);

  useEffect(() => {
    void loadChannelMetrics();
  }, [loadChannelMetrics]);

  useEffect(() => {
    void loadLists();
  }, [loadLists]);

  const listById = (id: string | null) => (id ? lists?.find((l) => l.id === id) ?? null : null);

  const select = (id: string) => {
    selectedRef.current = id;
    setSelectedId(id);
    setDetail(null);
    setMode(null);
    setSimConfirm(false);
    setConfirmAction(null);
    setConflict(false);
    void loadDetail(id);
  };

  const startNew = () => {
    selectedRef.current = null;
    setSelectedId(null);
    setDetail(null);
    setDetailError(null);
    setForm({ listId: '', name: '', scheduleType: 'pontual', recurrenceFrequency: '' });
    setFormError(null);
    setConflict(false);
    setFlash(null);
    setMode('new');
  };

  const startEdit = (d: Campaign) => {
    setForm({ listId: d.listId ?? '', name: d.name, scheduleType: d.scheduleType, recurrenceFrequency: d.recurrenceFrequency ?? '' });
    setFormError(null);
    setConflict(false);
    setFlash(null);
    setMode('edit');
  };

  const saveCampaign = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage || saving) return;
    const list = listById(form.listId);
    const name = form.name.trim();
    if (!list || !list.channel) {
      setFormError('Escolha uma lista. O canal da campanha é o canal da lista.');
      return;
    }
    if (name && (name.length < 2 || name.length > 120)) {
      setFormError('Nome: use de 2 a 120 caracteres, ou deixe em branco para usar o nome da lista (somente na criação).');
      return;
    }
    if (mode === 'edit' && name.length < 2) {
      setFormError('Nome da campanha: use de 2 a 120 caracteres.');
      return;
    }
    if (form.scheduleType === 'recorrente' && !form.recurrenceFrequency) {
      setFormError('Escolha a frequência da campanha recorrente: semanal, quinzenal ou mensal.');
      return;
    }
    const schedule = {
      scheduleType: form.scheduleType,
      recurrenceFrequency: form.scheduleType === 'recorrente' ? form.recurrenceFrequency : null,
    };
    setSaving(true);
    setFormError(null);
    setConflict(false);
    try {
      if (mode === 'new') {
        const created = await api<Campaign>('POST', '/api/dsp/campaigns', { listId: list.id, channel: list.channel, ...(name ? { name } : {}), ...schedule });
        setMode(null);
        setFlash({ kind: 'ok', text: 'Rascunho de campanha criado. Nada foi agendado nem enviado.' });
        select(created.id);
        void loadCampaigns(filters, offset);
      } else if (mode === 'edit' && detail) {
        await api('PUT', `/api/dsp/campaigns/${detail.id}`, { expectedRevision: detail.revision, listId: list.id, channel: list.channel, name, ...schedule });
        setMode(null);
        setFlash({ kind: 'ok', text: 'Rascunho de campanha atualizado. Nada foi enviado.' });
        await Promise.all([loadDetail(detail.id), loadCampaigns(filters, offset)]);
      }
    } catch (err) {
      setFormError(errorText(err));
      setConflict(err instanceof ApiError && err.code === 'version_conflict');
    } finally {
      setSaving(false);
    }
  };

  const keepDraftAndRefresh = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      const latest = await api<Campaign>('GET', `/api/dsp/campaigns/${detail.id}`);
      setDetail(latest);
      setConflict(false);
      setFormError(latest.status === 'draft'
        ? 'Revisão atual carregada. Seu texto foi mantido: confira e salve de novo para substituir a versão atual.'
        : 'A campanha não está mais em rascunho e não pode ser salva. Seu texto foi mantido aqui; duplique a campanha para criar uma nova.');
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const schedule = async () => {
    if (!detail) return;
    const when = new Date(scheduleAt);
    if (!scheduleAt || Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
      setScheduleError('Informe data e hora futuras, no horário deste computador.');
      return;
    }
    setBusy(true);
    setScheduleError(null);
    try {
      const r = await api<Campaign>('POST', `/api/dsp/campaigns/${detail.id}/schedule`, { scheduledAt: when.toISOString(), expectedRevision: detail.revision });
      setFlash({ kind: 'info', text: r.message ?? AGENDA_NOTE });
      await Promise.all([loadDetail(detail.id), loadCampaigns(filters, offset)]);
    } catch (err) {
      setScheduleError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const simulate = async () => {
    if (!detail || !simConfirm) return;
    setBusy(true);
    setFlash(null);
    try {
      const r = await api<Campaign>('POST', `/api/dsp/campaigns/${detail.id}/simulate`, { confirmNotSent: true });
      setSimConfirm(false);
      setFlash({ kind: 'ok', text: r.message ?? 'Simulação local registrada. Nenhuma mensagem foi enviada.' });
      await Promise.all([loadDetail(detail.id), loadCampaigns(filters, offset)]);
    } catch (err) {
      setFlash({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  const transition = async (op: 'pause' | 'resume' | 'end') => {
    if (!detail) return;
    setBusy(true);
    setFlash(null);
    const done: Record<typeof op, string> = {
      pause: 'Campanha pausada. Nada foi enviado.',
      resume: 'Campanha retomada como agendada. Nenhum disparo automático ocorre.',
      end: 'Campanha encerrada. Nada foi enviado.',
    };
    try {
      await api<Campaign>('POST', `/api/dsp/campaigns/${detail.id}/${op}`);
      setConfirmAction(null);
      setFlash({ kind: 'ok', text: done[op] });
      await Promise.all([loadDetail(detail.id), loadCampaigns(filters, offset)]);
    } catch (err) {
      setConfirmAction(null);
      setFlash({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  const duplicate = async (id: string) => {
    setBusy(true);
    setFlash(null);
    try {
      const copy = await api<Campaign>('POST', `/api/dsp/campaigns/${id}/duplicate`);
      setFlash({ kind: 'ok', text: 'Cópia criada como rascunho. A campanha original não foi alterada.' });
      select(copy.id);
      void loadCampaigns(filters, offset);
    } catch (err) {
      setFlash({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  if (!canView) {
    return (
      <div className="dsp">
        <ModuleHead icon="mega" title="Central de Disparos">Campanhas locais.</ModuleHead>
        <Notice kind="info">Sem permissão para visualizar campanhas (dsp.view). Peça acesso à administração da organização.</Notice>
      </div>
    );
  }

  const editing = mode !== null;
  const selectedList = listById(form.listId);
  const blockedChannel = detail && detail.channel !== 'whatsapp' ? detail.channel : null;

  return (
    <div className="dsp">
      <ModuleHead icon="mega" title="Central de Disparos">
        {isEvaluationBuild
          ? 'Campanhas locais. Nenhuma campanha envia mensagens nesta versão: agendar é só metadado e a simulação registra "não enviado".'
          : 'Campanhas e ofertas. Esta instalação não tem provedor de envio conectado; agendamento não dispara mensagens.'}
      </ModuleHead>
      <Notice kind="info">Não há botão de envio real. Envio externo, e-mail em massa e Telegram permanecem bloqueados.</Notice>
      {flash && <Notice kind={flash.kind}>{flash.text}</Notice>}

      {canReport && (
        <section className="card dsp-section" aria-labelledby="channel-metrics-title">
          <h2 id="channel-metrics-title" className="dsp-h2">Indicadores por canal · desde o início</h2>
          <p className="small muted">Campanhas locais e simulações. Público simulado não foi enviado; indicadores de entrega dependem de eventos reais do provedor.</p>
          {channelMetricsError && <ErrorWithRetry message={channelMetricsError} onRetry={() => void loadChannelMetrics()} />}
          {!channelMetrics && !channelMetricsError && <p className="small muted" role="status">Carregando indicadores…</p>}
          {channelMetrics && <div className="dsp-filters" role="list" aria-label="Indicadores por canal">
            {channelMetrics.items.map((item) => (
              <article key={item.channel} className="card" role="listitem" aria-label={CHANNEL_LABEL[item.channel]}>
                <h3 className="dsp-h4">{CHANNEL_LABEL[item.channel]}</h3>
                <dl className="ctx-kv">
                  <dt>Campanhas</dt><dd>{item.campaigns}</dd>
                  <dt>Simulações locais · não enviadas</dt><dd>{item.simulatedRuns}</dd>
                  <dt>Público simulado · não enviado</dt><dd>{item.simulatedAudienceNotSent}</dd>
                </dl>
                <p className="small muted">Entrega, leitura, cliques, respostas, conversões, falhas e custo: indisponíveis ({channelMetrics.unavailableReason}).</p>
              </article>
            ))}
          </div>}
        </section>
      )}

      <div className={!editing && !selectedId ? 'dsp-layout dsp-idle' : 'dsp-layout'}>
        <section className="card dsp-col" aria-labelledby="camp-title">
          <div className="dsp-bar">
            <h2 id="camp-title" className="dsp-h2">Campanhas</h2>
            {canManage && <button className="primary" onClick={startNew} disabled={busy || saving || !canLists}>Nova campanha</button>}
          </div>
          {canManage && !canLists && <p className="small muted">Para criar campanha é preciso ver as listas (lst.view).</p>}

          <div className="dsp-filters" role="group" aria-label="Visão das campanhas">
            <button type="button" className={filters.bucket === 'active' ? 'primary' : 'ghost'} aria-pressed={filters.bucket === 'active'}
              onClick={() => { setOffset(0); setFilters((f) => ({ ...f, bucket: 'active', status: '' })); }}>Ativas</button>
            <button type="button" className={filters.bucket === 'ended' ? 'primary' : 'ghost'} aria-pressed={filters.bucket === 'ended'}
              onClick={() => { setOffset(0); setFilters((f) => ({ ...f, bucket: 'ended', status: '' })); }}>Encerradas</button>
          </div>

          <form className="dsp-filters" role="search" onSubmit={(e) => { e.preventDefault(); setOffset(0); setFilters((f) => ({ ...f, q: campaignQDraft.trim() })); }}>
            <label>Situação
              <select value={filters.status} onChange={(e) => { setOffset(0); setFilters((f) => ({ ...f, status: e.target.value })); }}>
                <option value="">Todas</option>
                {filters.bucket === 'active' ? (<>
                  <option value="draft">Rascunho</option>
                  <option value="scheduled">Agendada</option>
                  {isEvaluationBuild && <option value="simulated">Simulada · não enviada</option>}
                  <option value="paused">Pausada</option>
                </>) : (<>
                  <option value="ended">Encerrada</option>
                  <option value="cancelled">Cancelada</option>
                  <option value="failed">Falhou</option>
                </>)}
              </select>
            </label>
            <label>Buscar por nome
              <input type="search" value={campaignQDraft} maxLength={80} placeholder="Nome da campanha" onChange={(e) => setCampaignQDraft(e.target.value)} />
            </label>
            <button type="submit" className="ghost" disabled={listBusy}>Buscar</button>
            <label>Canal
              <select value={filters.channel} onChange={(e) => { setOffset(0); setFilters((f) => ({ ...f, channel: e.target.value })); }}>
                <option value="">Todos</option>
                {CHANNELS.map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>)}
              </select>
            </label>
          </form>

          {listBusy && (campaigns ? <p className="muted small" role="status">Atualizando…</p> : <EmptyState tone="loading" compact title="Carregando campanhas…" />)}
          {listError && <ErrorWithRetry message={listError} onRetry={() => void loadCampaigns(filters, offset)} />}
          {campaigns && campaigns.length === 0 && !listError && (
            <EmptyState icon="mega" compact title={filters.status || filters.channel || filters.q ? 'Nenhuma campanha com estes filtros' : filters.bucket === 'ended' ? 'Nenhuma campanha encerrada' : 'Nenhuma campanha ativa'}>
              {filters.status || filters.channel || filters.q ? 'Ajuste a situação, o canal ou a busca.' : canManage && filters.bucket === 'active' ? (canLists ? 'Crie um rascunho vinculado a uma lista inteligente.' : 'Criar campanha exige permissão para ver as Listas Inteligentes; fale com o administrador.') : undefined}
            </EmptyState>
          )}
          {campaigns && campaigns.length > 0 && (
            <ul className="dsp-list" aria-label="Campanhas">
              {campaigns.map((c) => (
                <li key={c.id}>
                  <button className="dsp-item" aria-current={c.id === selectedId ? 'true' : undefined}
                    onClick={() => { setFlash(null); select(c.id); }}>
                    <span className="dsp-item-top">
                      <span className="dsp-item-name">{c.name}</span>
                      <Badge tone={c.status === 'simulated' ? 'ok' : undefined}>{CAMPAIGN_STATUS_LABEL[c.status] ?? c.status}</Badge>
                    </span>
                    <span className="dsp-meta">
                      {c.channel === 'whatsapp' ? CHANNEL_LABEL.whatsapp : `${CHANNEL_LABEL[c.channel] ?? c.channel}: bloqueado`} · criada em {dateTime(c.createdAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {campaigns && <Pager offset={offset} count={campaigns.length} hasMore={campaignsHasMore} busy={listBusy} onChange={setOffset} />}
        </section>

        <section className="card dsp-col" aria-labelledby="camp-detail-title">
          {editing && (
            <form className="dsp-form" onSubmit={saveCampaign} aria-labelledby="camp-detail-title" noValidate>
              <h2 id="camp-detail-title" className="dsp-h2">{mode === 'new' ? 'Nova campanha (rascunho)' : 'Editar rascunho'}</h2>
              <label>Lista vinculada
                <select id="camp-list" value={form.listId} required disabled={!lists} onChange={(e) => setForm((f) => ({ ...f, listId: e.target.value }))}>
                  <option value="">Selecione uma lista</option>
                  {(lists ?? []).map((l) => (
                    <option key={l.id} value={l.id}>{l.name} · {l.channel ? CHANNEL_LABEL[l.channel] : 'sem canal'} · {LIST_STATUS_LABEL[l.status] ?? l.status}</option>
                  ))}
                </select>
              </label>
              {listsError && <Notice kind="error">Listas indisponíveis: {listsError}</Notice>}
              <p className="small muted">Mostrando até {PAGE * 2} listas. O canal da campanha é o canal da lista: {selectedList?.channel ? CHANNEL_LABEL[selectedList.channel] : 'escolha uma lista'}.</p>
              <label>Nome da campanha {mode === 'new' ? '(opcional; padrão é o nome da lista)' : ''}
                <input value={form.name} maxLength={120} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              </label>
              <fieldset className="dsp-type">
                <legend>Tipo de campanha</legend>
                <label><input type="radio" name="camp-schedule-type" value="pontual" checked={form.scheduleType === 'pontual'} onChange={() => setForm((f) => ({ ...f, scheduleType: 'pontual', recurrenceFrequency: '' }))} /> Pontual</label>
                <label><input type="radio" name="camp-schedule-type" value="recorrente" checked={form.scheduleType === 'recorrente'} onChange={() => setForm((f) => ({ ...f, scheduleType: 'recorrente' }))} /> Recorrente</label>
                <label><input type="radio" name="camp-schedule-type" value="permanente" disabled /> Permanente <span className="small muted">(só cobrança por integração; indisponível neste ambiente)</span></label>
              </fieldset>
              {form.scheduleType === 'recorrente' && (
                <label>Frequência
                  <select id="camp-frequency" value={form.recurrenceFrequency} onChange={(e) => setForm((f) => ({ ...f, recurrenceFrequency: e.target.value as RecurrenceFrequency | '' }))}>
                    <option value="">Escolha a frequência</option>
                    <option value="semanal">Semanal</option>
                    <option value="quinzenal">Quinzenal</option>
                    <option value="mensal">Mensal</option>
                  </select>
                </label>
              )}
              <p className="small muted">O tipo é um dado do rascunho. Não agenda, não dispara e não envia nada automaticamente.</p>
              {formError && <Notice kind="error">{formError}</Notice>}
              <div className="row end">
                {conflict && <button type="button" onClick={() => void keepDraftAndRefresh()} disabled={saving}>Carregar revisão atual e manter meu texto</button>}
                <button type="button" className="ghost" onClick={() => { setMode(null); setFormError(null); setConflict(false); }} disabled={saving}>Cancelar</button>
                <button className="primary" disabled={saving || !form.listId}>{saving ? 'Salvando…' : 'Salvar rascunho'}</button>
              </div>
            </form>
          )}

          {!editing && !selectedId && (
            <EmptyState icon="mega" tone="idle" title="Nenhuma campanha selecionada">
              Selecione uma campanha para ver público, agenda e situação{canManage && canLists ? ', ou crie um rascunho vinculado a uma lista' : ''}.
            </EmptyState>
          )}
          {!editing && selectedId && detailError && <ErrorWithRetry message={detailError} onRetry={() => void loadDetail(selectedId)} />}
          {!editing && selectedId && !detail && !detailError && <EmptyState tone="loading" compact title="Carregando campanha…" />}

          {!editing && detail && (
            <div className="dsp-section">
              <div className="dsp-bar">
                <h2 id="camp-detail-title" className="dsp-h2">{detail.name}</h2>
                <div className="dsp-badges">
                  <Badge tone={detail.status === 'simulated' ? 'ok' : undefined}>{CAMPAIGN_STATUS_LABEL[detail.status] ?? detail.status}</Badge>
                  <Badge tone="warn">Não enviado</Badge>
                  <Badge>Disparo automático: não</Badge>
                  <span className="small muted">Revisão {detail.revision}</span>
                </div>
              </div>

              <dl className="ctx-kv">
                <dt>Canal</dt><dd>{CHANNEL_LABEL[detail.channel] ?? detail.channel}</dd>
                <dt>Tipo</dt><dd>{scheduleText(detail)}</dd>
                <dt>Lista vinculada</dt><dd>{listById(detail.listId)?.name ?? (detail.listId ? 'Lista vinculada (nome indisponível sem lst.view)' : 'Sem lista')}</dd>
                {isEvaluationBuild
                  ? <><dt>Candidatos locais</dt><dd>{detail.status === 'draft' ? 'Calculados na simulação' : `${detail.audienceSize} (fotografia da simulação; não são destinatários)`}</dd></>
                  : <><dt>Público estimado</dt><dd>Não calculado; provedor de envio não conectado</dd></>}
                <dt>Agendamento</dt><dd>{detail.scheduledAt ? dateTime(detail.scheduledAt) : 'Não agendada'}</dd>
                {isEvaluationBuild && <><dt>Simulada em</dt><dd>{dateTime(detail.simulatedAt)}</dd></>}
                <dt>Encerrada em</dt><dd>{dateTime(detail.endedAt)}</dd>
              </dl>

              {detail.status === 'simulated' && detail.scheduleType === 'recorrente' && (
                <Notice kind="info">
                  <strong>Simulação única local, não enviada.</strong> A campanha está cadastrada como recorrente, mas nenhuma recorrência está ativa: houve uma única execução local, sem envio e sem repetição automática.
                </Notice>
              )}

              {blockedChannel && (
                <Notice kind="info">
                  Simulação bloqueada para {CHANNEL_LABEL[blockedChannel]}: {BLOCK_LABEL[blockedChannel === 'email' ? 'email_em_massa_fase_2' : 'telegram_conversa_com_bot_nao_comprovavel']}.
                </Notice>
              )}

              <section className="dsp-section" aria-labelledby="real-send-title">
                <h3 id="real-send-title" className="dsp-h4">Envio real</h3>
                <p><Badge tone="bad">Bloqueado</Badge> Esta tela não envia mensagens.</p>
                {audience
                  ? (
                    <ul className="plain small" aria-label="Razões de bloqueio do envio real">
                      {audience.realSendBlockedBy.map((r) => <li key={r}>{BLOCK_LABEL[r] ?? r}</li>)}
                    </ul>
                  )
                  : <p className="small muted">{audienceError ? `Razões indisponíveis: ${audienceError}` : 'Razões de bloqueio exigem lst.view e contact.read.'}</p>}
              </section>

              {detail.status === 'scheduled' && (
                <Notice kind="info">{AGENDA_NOTE}</Notice>
              )}

              {canManage && (detail.status === 'draft' || detail.status === 'scheduled') && (
                <div className="dsp-actions">
                  {detail.status === 'draft' && <button onClick={() => startEdit(detail)} disabled={busy}>Editar rascunho</button>}
                </div>
              )}

              {canManage && (detail.status === 'draft' || detail.status === 'scheduled') && (
                <div className="dsp-form">
                  <label>{detail.status === 'scheduled' ? 'Reagendar (metadado; não dispara)' : 'Agendar (metadado; não dispara)'}
                    <input type="datetime-local" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} aria-describedby="sched-tz" />
                  </label>
                  <p id="sched-tz" className="small muted">Horário deste computador: {Intl.DateTimeFormat().resolvedOptions().timeZone}. A data é gravada em UTC.</p>
                  {scheduleError && <Notice kind="error">{scheduleError}</Notice>}
                  <div className="row end">
                    <button onClick={() => void schedule()} disabled={busy || !scheduleAt}>{detail.status === 'scheduled' ? 'Reagendar' : 'Agendar'}</button>
                  </div>
                </div>
              )}

              <div className="dsp-actions">
                {canManage && <button onClick={() => void duplicate(detail.id)} disabled={busy}>Duplicar</button>}
                {canPause && detail.status === 'scheduled' && <button onClick={() => setConfirmAction('pause')} disabled={busy}>Pausar</button>}
                {canPause && detail.status === 'paused' && <button onClick={() => void transition('resume')} disabled={busy}>Retomar</button>}
                {canEnd && (detail.status === 'scheduled' || detail.status === 'paused') && <button className="danger" onClick={() => setConfirmAction('end')} disabled={busy}>Encerrar campanha</button>}
              </div>

              {confirmAction === 'pause' && (
                <div className="dsp-confirm" role="group" aria-label="Confirmar pausa">
                  <p className="small">Pausar não envia nada. A campanha fica pausada até ser retomada.</p>
                  <div className="row end">
                    <button className="ghost" onClick={() => setConfirmAction(null)} disabled={busy}>Cancelar</button>
                    <button onClick={() => void transition('pause')} disabled={busy}>Confirmar pausa</button>
                  </div>
                </div>
              )}
              {confirmAction === 'end' && (
                <div className="dsp-confirm" role="group" aria-label="Confirmar encerramento">
                  <p className="small">Encerrar é definitivo: a campanha não reabre. Nada é enviado.</p>
                  <div className="row end">
                    <button className="ghost" onClick={() => setConfirmAction(null)} disabled={busy}>Cancelar</button>
                    <button className="danger" onClick={() => void transition('end')} disabled={busy}>Confirmar encerramento</button>
                  </div>
                </div>
              )}

              {(detail.status === 'draft' || detail.status === 'scheduled') && (
                <section className="dsp-section" aria-labelledby="sim-title">
                  <h3 id="sim-title" className="dsp-h4">Execução da campanha</h3>
                  {!isEvaluationBuild
                    ? <Notice kind="info">Para executar campanhas, conecte e homologue um provedor de envio. Nenhuma mensagem será enviada enquanto essa integração não estiver disponível.</Notice>
                    : <>
                      <p className="small muted">Simulação exige dsp.launch e lst.view: calcula candidatos locais e registra "não enviado". Nenhuma mensagem é enviada.</p>
                      {!canLaunch && <Notice kind="info">Sem permissão para simular (dsp.launch). A simulação fica indisponível para você.</Notice>}
                      {canLaunch && !canLists && <Notice kind="info">Falta permissão lst.view. A simulação lê a lista vinculada e não pode ser iniciada sem ela.</Notice>}
                      {/* Canais bloqueados também passam pela API: a resposta de bloqueio (com a razão) é a que a tela mostra. */}
                      <div className="dsp-confirm">
                        <label className="dsp-check">
                          <input type="checkbox" checked={simConfirm} disabled={!canSimulate} onChange={(e) => setSimConfirm(e.target.checked)} />
                          Entendo que é simulação local e que nenhuma mensagem será enviada (não enviado).
                        </label>
                        <div className="row end">
                          <button className="primary" onClick={() => void simulate()} disabled={busy || !canSimulate || !simConfirm}>Simular disparo — não enviado</button>
                        </div>
                      </div>
                    </>}
                </section>
              )}

              {canReport && (
                <section className="dsp-section" aria-labelledby="metrics-title">
                  <h3 id="metrics-title" className="dsp-h4">Métricas</h3>
                  {metricsError && <Notice kind="error">{metricsError}</Notice>}
                  {metrics && (
                    <>
                      <dl className="ctx-kv">
                        <dt>Execuções simuladas</dt><dd>{metrics.simulatedRuns}</dd>
                        <dt>Candidatos da simulação</dt><dd>{metrics.audienceSize}</dd>
                        <dt>Estados de candidato</dt>
                        <dd>{Object.entries(metrics.candidateStates).map(([k, v]) => `${k}: ${v}`).join(' · ') || '—'}</dd>
                      </dl>
                      <p className="small">Entrega, leitura e demais indicadores de envio:</p>
                      <ul className="plain small">
                        {UNAVAILABLE_METRICS.map(([k, label]) => (
                          <li key={k}>{label}: <span className="dsp-unavail">{metrics[k] == null ? `indisponível (${metrics.unavailableReason})` : String(metrics[k])}</span></li>
                        ))}
                      </ul>
                    </>
                  )}
                  {!metrics && !metricsError && <p className="small muted">Carregando métricas…</p>}
                </section>
              )}

              {detail.status === 'simulated' && (
                <section className="dsp-section" aria-labelledby="recip-title">
                  <h3 id="recip-title" className="dsp-h4">Destinatários simulados · não enviados</h3>
                  {!canRecipients && <p className="small muted">Ver destinatários exige dsp.recipients.view e contact.read. Nomes e contatos completos não são exibidos.</p>}
                  {canRecipients && recipientsError && <Notice kind="error">{recipientsError}</Notice>}
                  {canRecipients && recipientsBusy && <p className="muted small" role="status">Carregando destinatários…</p>}
                  {canRecipients && recipients && recipients.items.length === 0 && <p className="muted small">Nenhum destinatário simulado.</p>}
                  {canRecipients && recipients && recipients.items.length > 0 && (
                    <>
                      <p className="small muted">Nomes não são exibidos. Telefones aparecem mascarados, como a API devolve.</p>
                      <div className="dsp-table-wrap">
                        <table className="grid">
                          <thead>
                            <tr><th scope="col">#</th><th scope="col">Telefone</th><th scope="col">Categoria</th><th scope="col">Canal</th><th scope="col">Estado</th></tr>
                          </thead>
                          <tbody>
                            {recipients.items.map((r, i) => (
                              <tr key={`${recipients.offset}-${i}`}>
                                <td>{recipients.offset + i + 1}</td>
                                <td>{r.phoneMasked ?? '—'}</td>
                                <td>{r.category ?? '—'}</td>
                                <td>{CHANNEL_LABEL[r.channel] ?? r.channel}</td>
                                <td>Simulado · não enviado</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <nav className="dsp-pager" aria-label="Paginação de destinatários">
                        <button className="ghost" disabled={recipientsBusy || recipients.offset === 0} onClick={() => void fetchRecipients(detail.id, Math.max(0, recipients.offset - PAGE))}>Anterior</button>
                        <span className="small muted">{recipients.count} destinatário(s) simulado(s)</span>
                        <button className="ghost" disabled={recipientsBusy || recipients.offset + PAGE >= recipients.count} onClick={() => void fetchRecipients(detail.id, recipients.offset + PAGE)}>Próxima</button>
                      </nav>
                    </>
                  )}
                </section>
              )}

              {audience && <AudienceBlock a={audience} showSimulation={isEvaluationBuild} />}
            </div>
          )}
          {!editing && detailBusy && detail && <p className="muted small" role="status">Atualizando…</p>}
        </section>
      </div>
    </div>
  );
}
