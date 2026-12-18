import { useEffect, useState } from 'react';
import { ApiError, api, can, type Me } from './api';

/*
 * Configurações › Usuários e Acesso (REC §9 item 2; REC §11; PROP C-01, C-02, C-12, C-14, C-15).
 * Abas como na referência: Perfis de acesso (GAP), Grupos (Equipe = visão "Do meu grupo") e Usuários.
 * Sucesso só aparece depois da resposta do servidor; falhas mostram a mensagem do servidor.
 * A prévia "O que este usuário vê" permanece fora desta fatia. Convites geram links de uso único para o operador compartilhar por canal próprio.
 */

interface Catalog {
  permissions: Array<{ key: string; module: string; label: string; grantable?: boolean; masterOnly?: boolean; availabilityNote?: string }>;
  conversationViews: Array<{ key: string; label: string }>;
  contactViews: Array<{ key: string; label: string }>;
}
interface Profile {
  id: string; name: string; isMaster: boolean; active: boolean; conversationView: string; contactView: string;
  permissions: string[]; usersCount: number;
}
interface Group {
  id: string; name: string; isEquipe: boolean; active: boolean;
  memberIds: string[]; channelIds: string[]; queueIds: string[];
}
interface AccessUser {
  id: string; name: string; status: string;
  profile: { id: string; name: string; isMaster: boolean };
  groupIds: string[]; channelIds: string[]; queueIds: string[]; isSelf: boolean;
}
interface VisibilityPreview {
  user: { id: string; name: string; status: string; profile: string; profileActive: boolean; isMaster: boolean };
  effective: boolean;
  permissions: Array<{ key: string; module: string; label: string }>;
  unavailablePermissions: string[];
  channels: { all: boolean; items: Array<{ id: string; name: string }> };
  queues: { all: boolean; items: Array<{ id: string; name: string; channelName: string | null }> };
  conversations: { canView: boolean; view: string; viewLabel: string; teamGroups: string[]; rules: string[] };
  contacts: { canView: boolean; scope: string; view: string; rules: string[]; sensitiveData: boolean; sensitiveFields: string[] };
  email: { canViewOwnLocalMailbox: boolean; canViewOtherUsers: boolean; externalChannelConnected: boolean; note: string };
  contentLoaded: false;
}
interface Invitation {
  id: string; email: string; fullName: string; profile: { id: string; name: string };
  createdAt: string; expiresAt: string; status: 'pending' | 'accepted' | 'revoked' | 'expired';
}
interface Resources {
  channels: Array<{ id: string; name: string }>;
  queues: Array<{ id: string; name: string; channelId: string }>;
}

type Tab = 'perfis' | 'grupos' | 'usuarios';
type Report = (ok: boolean, text: string) => void;

const errText = (err: unknown) => (err instanceof ApiError ? err.message : 'Não foi possível concluir a ação. Tente novamente.');

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

function CheckList({ label, options, selected, onChange, disabled }: {
  label: string;
  options: Array<{ id: string; name: string; hint?: string }>;
  selected: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="acc-fs" disabled={disabled}>
      <legend className="lbl">{label}</legend>
      {options.length === 0 && <p className="muted small">Nenhum cadastrado.</p>}
      <div className="acc-checks">
        {options.map((o) => (
          <label key={o.id} className="acc-check">
            <input type="checkbox" checked={selected.includes(o.id)} onChange={() => onChange(toggle(selected, o.id))} />
            <span>{o.name}</span>
            {o.hint && <small className="muted">{o.hint}</small>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Acesso({ me, onMeChanged }: { me: Me; onMeChanged: () => Promise<void> }) {
  const [tab, setTab] = useState<Tab>('perfis');
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [users, setUsers] = useState<AccessUser[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [resources, setResources] = useState<Resources | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const canManage = can(me, 'access.manage');

  const load = async () => {
    try {
      const [c, pr, g, u, r, inv] = await Promise.all([
        api<Catalog>('GET', '/api/access/catalog'),
        api<{ items: Profile[] }>('GET', '/api/access/profiles'),
        api<{ items: Group[] }>('GET', '/api/access/groups'),
        api<{ items: AccessUser[] }>('GET', '/api/access/users'),
        api<Resources>('GET', '/api/access/resources'),
        api<{ items: Invitation[] }>('GET', '/api/access/invitations'),
      ]);
      setCatalog(c);
      setProfiles(pr.items);
      setGroups(g.items);
      setUsers(u.items);
      setResources(r);
      setInvitations(inv.items);
      setLoadError(null);
    } catch (err) {
      setLoadError(errText(err));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const report: Report = (ok, text) => setFeedback({ ok, text });

  if (!can(me, 'access.view')) {
    return (
      <section className="card wip" aria-labelledby="acc-denied">
        <span className="badge warn">Sem acesso</span>
        <h2 id="acc-denied">Usuários e Acesso</h2>
        <p>Seu perfil não tem a permissão “Ver perfis, grupos e usuários”. O servidor recusa esta tela para o seu usuário.</p>
      </section>
    );
  }

  const tabs: Array<[Tab, string]> = [['perfis', 'Perfis de acesso'], ['grupos', 'Grupos'], ['usuarios', 'Usuários']];

  return (
    <div className="acc">
      <header className="acc-head">
        <div>
          <h2>Usuários e Acesso</h2>
          <p className="muted small">
            O perfil define <b>o que</b> o usuário pode fazer e a visão de cada módulo. Canais, filas e grupos definem <b>onde</b>.
          </p>
        </div>
      </header>
      {!canManage && <p className="notice" role="status">Você pode consultar esta tela, mas não alterar. Alterações exigem a permissão “Gerenciar perfis, grupos e vínculos”.</p>}
      <nav className="acc-tabs" role="tablist" aria-label="Seções de Usuários e Acesso">
        {tabs.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'acc-tab active' : 'acc-tab'}
            onClick={() => { setTab(key); setFeedback(null); }}>
            {label}
          </button>
        ))}
      </nav>
      {loadError && <p className="notice error" role="alert">{loadError} <button className="ghost" onClick={() => void load()}>Tentar de novo</button></p>}
      {feedback && (
        <p className={feedback.ok ? 'notice ok' : 'notice error'} role={feedback.ok ? 'status' : 'alert'}>{feedback.text}</p>
      )}
      {!catalog && !loadError && <p className="muted" role="status">Carregando…</p>}
      {catalog && resources && (
        <>
          {tab === 'perfis' && (
            <ProfilesTab me={me} catalog={catalog} profiles={profiles} canManage={canManage}
              reload={load} report={report} />
          )}
          {tab === 'grupos' && (
            <GroupsTab groups={groups} users={users} resources={resources} canManage={canManage}
              reload={load} report={report} />
          )}
          {tab === 'usuarios' && (
            <UsersTab me={me} users={users} invitations={invitations} profiles={profiles} groups={groups} resources={resources} canManage={canManage}
              reload={load} report={report} onSelfChanged={onMeChanged} />
          )}
        </>
      )}
    </div>
  );
}

/* ---------- Perfis de acesso (GAP) ---------- */

interface ProfileDraft { id: string | null; name: string; conversationView: string; contactView: string; active: boolean; permissions: string[]; isMaster: boolean; usersCount: number }

function blankDraft(): ProfileDraft {
  return { id: null, name: '', conversationView: 'scope', contactView: 'none', active: true, permissions: [], isMaster: false, usersCount: 0 };
}

function ProfilesTab({ me, catalog, profiles, canManage, reload, report }: {
  me: Me; catalog: Catalog; profiles: Profile[]; canManage: boolean; reload: () => Promise<void>; report: Report;
}) {
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const readOnly = !canManage || (draft?.isMaster ?? false);
  const byModule = catalog.permissions.reduce<Record<string, Catalog['permissions']>>((acc, p) => {
    (acc[p.module] ??= []).push(p);
    return acc;
  }, {});

  const open = (p: Profile) => setDraft({ id: p.id, name: p.name, conversationView: p.conversationView, contactView: p.contactView, active: p.active, permissions: p.permissions, isMaster: p.isMaster, usersCount: p.usersCount });

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    const body = { name: draft.name, conversationView: draft.conversationView, contactView: draft.contactView, active: draft.active, permissions: draft.permissions };
    try {
      if (draft.id) await api('PUT', `/api/access/profiles/${draft.id}`, body);
      else await api('POST', '/api/access/profiles', body);
      report(true, `Perfil “${draft.name}” salvo no servidor.`);
      setDraft(null);
      await reload();
    } catch (err) {
      report(false, errText(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!draft?.id) return;
    setBusy(true);
    try {
      await api('DELETE', `/api/access/profiles/${draft.id}`);
      report(true, `Perfil “${draft.name}” excluído.`);
      setDraft(null);
      await reload();
    } catch (err) {
      report(false, errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="acc-split">
      <section className="card acc-list" aria-label="Lista de perfis">
        <div className="acc-list-head">
          <h3>Perfis</h3>
          {canManage && <button className="primary" onClick={() => setDraft(blankDraft())}>Novo perfil</button>}
        </div>
        <ul className="plain acc-items">
          {profiles.map((p) => (
            <li key={p.id}>
              <button className={draft?.id === p.id ? 'acc-item active' : 'acc-item'} onClick={() => open(p)}>
                <span className="acc-item-name">{p.name}{p.isMaster && <span className="badge">Fixo</span>}{!p.active && <span className="badge warn">Inativo</span>}</span>
                <small className="muted">{p.usersCount} usuário(s) · conversas: {catalog.conversationViews.find((v) => v.key === p.conversationView)?.label} · contatos: {catalog.contactViews.find((v) => v.key === p.contactView)?.label}</small>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="card acc-form" aria-label="Editor de perfil">
        {!draft && <p className="muted">Escolha um perfil para ver as permissões, ou crie um novo a partir do zero.</p>}
        {draft && (
          <>
            {draft.isMaster && <p className="notice" role="status">O perfil Master é fixo: não pode ser alterado nem removido. Só o Master administra quem recebe este perfil.</p>}
            <label className="fld">Nome do perfil
              <input value={draft.name} disabled={readOnly} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={80} />
            </label>
            <fieldset className="acc-fs" disabled={readOnly}>
              <legend className="lbl">Visão de conversas</legend>
              <div className="acc-radios">
                {catalog.conversationViews.map((v) => (
                  <label key={v.key} className="acc-check">
                    <input type="radio" name="visao" checked={draft.conversationView === v.key}
                      onChange={() => setDraft({ ...draft, conversationView: v.key })} />
                    <span>{v.label}</span>
                  </label>
                ))}
              </div>
              <p className="muted small">“Do meu grupo” depende de grupo marcado como Equipe. “Todos” vale dentro dos canais e filas do escopo, salvo as exceções abaixo.</p>
            </fieldset>
            <fieldset className="acc-fs" disabled={readOnly}>
              <legend className="lbl">Visão de Contatos e Empresas</legend>
              <div className="acc-radios">
                {catalog.contactViews.map((v) => (
                  <label key={v.key} className="acc-check">
                    <input type="radio" name="contactView" checked={draft.contactView === v.key}
                      onChange={() => setDraft({ ...draft, contactView: v.key })} />
                    <span>{v.label}</span>
                  </label>
                ))}
              </div>
              <p className="muted small">“Só os meus” considera a atribuição de responsável. “Do meu grupo” inclui responsáveis de grupos Equipe ativos. Contatos sem responsável só aparecem para “Todos”.</p>
            </fieldset>
            <label className="acc-check">
              <input type="checkbox" checked={draft.active} disabled={readOnly} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} />
              <span>Perfil ativo (inativo não concede permissões)</span>
            </label>
            {Object.entries(byModule).map(([module, perms]) => (
              <fieldset key={module} className="acc-fs" disabled={readOnly}>
                <legend className="lbl">{module}</legend>
                <div className="acc-checks">
                  {perms.map((p) => (
                    <label key={p.key} className="acc-check">
                      <input type="checkbox" checked={draft.permissions.includes(p.key)} disabled={p.grantable === false || p.masterOnly === true}
                        onChange={() => setDraft({ ...draft, permissions: toggle(draft.permissions, p.key) })} />
                      <span>{p.label}</span>
                      {p.availabilityNote && <small className="muted">{p.availabilityNote}</small>}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            <div className="acc-actions">
              {canManage && !draft.isMaster && (
                <button className="primary" disabled={busy || draft.name.trim().length < 3} onClick={() => void save()}>
                  {busy ? 'Salvando…' : 'Salvar perfil'}
                </button>
              )}
              {canManage && draft.id && !draft.isMaster && (
                <button className="ghost" disabled={busy || draft.usersCount > 0} onClick={() => void remove()}
                  title={draft.usersCount > 0 ? 'Em uso: inative o perfil em vez de excluir' : 'Excluir perfil sem uso'}>
                  Excluir
                </button>
              )}
              {draft.usersCount > 0 && <small className="muted">Em uso por {draft.usersCount} usuário(s). Itens em uso são inativados, não excluídos.</small>}
            </div>
            <p className="muted small">Sessão atual: perfil {me.user.profile.name}.</p>
          </>
        )}
      </section>
    </div>
  );
}

/* ---------- Grupos e equipe ---------- */

interface GroupDraft { id: string | null; name: string; isEquipe: boolean; active: boolean; memberIds: string[]; channelIds: string[]; queueIds: string[] }

function GroupsTab({ groups, users, resources, canManage, reload, report }: {
  groups: Group[]; users: AccessUser[]; resources: Resources; canManage: boolean; reload: () => Promise<void>; report: Report;
}) {
  const [draft, setDraft] = useState<GroupDraft | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    const body = { name: draft.name, isEquipe: draft.isEquipe, active: draft.active, memberIds: draft.memberIds, channelIds: draft.channelIds, queueIds: draft.queueIds };
    try {
      if (draft.id) await api('PUT', `/api/access/groups/${draft.id}`, body);
      else await api('POST', '/api/access/groups', body);
      report(true, `Grupo “${draft.name}” salvo no servidor.`);
      setDraft(null);
      await reload();
    } catch (err) {
      report(false, errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="acc-split">
      <section className="card acc-list" aria-label="Lista de grupos">
        <div className="acc-list-head">
          <h3>Grupos</h3>
          {canManage && <button className="primary" onClick={() => setDraft({ id: null, name: '', isEquipe: false, active: true, memberIds: [], channelIds: [], queueIds: [] })}>Novo grupo</button>}
        </div>
        <ul className="plain acc-items">
          {groups.map((g) => (
            <li key={g.id}>
              <button className={draft?.id === g.id ? 'acc-item active' : 'acc-item'}
                onClick={() => setDraft({ id: g.id, name: g.name, isEquipe: g.isEquipe, active: g.active, memberIds: g.memberIds, channelIds: g.channelIds, queueIds: g.queueIds })}>
                <span className="acc-item-name">{g.name}{g.isEquipe && <span className="badge ok">Equipe</span>}{!g.active && <span className="badge warn">Inativo</span>}</span>
                <small className="muted">{g.memberIds.length} membro(s) · {g.channelIds.length} canal(is) · {g.queueIds.length} fila(s)</small>
              </button>
            </li>
          ))}
          {groups.length === 0 && <li className="muted small">Nenhum grupo cadastrado.</li>}
        </ul>
      </section>
      <section className="card acc-form" aria-label="Editor de grupo">
        {!draft && <p className="muted">Escolha um grupo ou crie um novo. Grupos dão escopo de canais e filas aos membros.</p>}
        {draft && (
          <>
            <label className="fld">Nome do grupo
              <input value={draft.name} disabled={!canManage} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={80} />
            </label>
            <label className="acc-check">
              <input type="checkbox" checked={draft.isEquipe} disabled={!canManage} onChange={(e) => setDraft({ ...draft, isEquipe: e.target.checked })} />
              <span>Equipe: define a visão “Do meu grupo” para os membros</span>
            </label>
            <label className="acc-check">
              <input type="checkbox" checked={draft.active} disabled={!canManage} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} />
              <span>Grupo ativo (grupo inativo não concede escopo)</span>
            </label>
            <CheckList label="Membros" disabled={!canManage} selected={draft.memberIds}
              options={users.map((u) => ({ id: u.id, name: u.name, hint: u.isSelf ? '(você)' : undefined }))}
              onChange={(ids) => setDraft({ ...draft, memberIds: ids })} />
            <CheckList label="Canais que o grupo acessa" disabled={!canManage} selected={draft.channelIds}
              options={resources.channels} onChange={(ids) => setDraft({ ...draft, channelIds: ids })} />
            <CheckList label="Filas que o grupo acessa" disabled={!canManage} selected={draft.queueIds}
              options={resources.queues.map((q) => ({ id: q.id, name: q.name, hint: resources.channels.find((c) => c.id === q.channelId)?.name }))}
              onChange={(ids) => setDraft({ ...draft, queueIds: ids })} />
            {canManage && (
              <div className="acc-actions">
                <button className="primary" disabled={busy || draft.name.trim().length < 3} onClick={() => void save()}>
                  {busy ? 'Salvando…' : 'Salvar grupo'}
                </button>
                <small className="muted">Grupos não são excluídos: desative para retirar o escopo.</small>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

/* ---------- Usuários: perfil, status e vínculos ---------- */

interface UserDraft { profileId: string; status: string; groupIds: string[]; channelIds: string[]; queueIds: string[]; flowReplacementUserId: string }

function UsersTab({ me, users, invitations, profiles, groups, resources, canManage, reload, report, onSelfChanged }: {
  me: Me; users: AccessUser[]; invitations: Invitation[]; profiles: Profile[]; groups: Group[]; resources: Resources; canManage: boolean;
  reload: () => Promise<void>; report: Report; onSelfChanged: () => Promise<void>;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, UserDraft>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revokeBusyId, setRevokeBusyId] = useState<string | null>(null);
  const [visibilityPreview, setVisibilityPreview] = useState<VisibilityPreview | null>(null);
  const [previewBusyId, setPreviewBusyId] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<{ userId: string; message: string } | null>(null);
  const [inviteDraft, setInviteDraft] = useState({ fullName: '', email: '', profileId: '' });
  const [issuedInviteLink, setIssuedInviteLink] = useState<string | null>(null);

  useEffect(() => {
    setDrafts(Object.fromEntries(users.map((u) => [u.id, { profileId: u.profile.id, status: u.status, groupIds: u.groupIds, channelIds: u.channelIds, queueIds: u.queueIds, flowReplacementUserId: '' }])));
  }, [users]);

  const isMasterActor = me.user.profile.isMaster;
  const profileOptions = (u: AccessUser) => profiles.filter((p) => p.active || p.id === u.profile.id);

  const save = async (u: AccessUser) => {
    const d = drafts[u.id];
    if (!d) return;
    if (u.status === 'ativo' && d.status === 'inativo' && !window.confirm(
      'Inativar este usuário? Conversas em atendimento e pendências voltarão à fila original. Flows e tarefas abertos serão encaminhados ao usuário escolhido, quando houver.'
    )) return;
    setBusyId(u.id);
    try {
      await api('PUT', `/api/access/users/${u.id}`, d);
      report(true, `Vínculos de ${u.name} salvos no servidor.`);
      await reload();
      if (u.isSelf) {
        await onSelfChanged();
        report(true, 'Vínculos salvos. Suas permissões foram atualizadas nesta sessão.');
      }
    } catch (err) {
      report(false, errText(err));
    } finally {
      setBusyId(null);
    }
  };

  const revokeSessions = async (u: AccessUser) => {
    if (u.isSelf || !window.confirm(`Derrubar todas as sessões ativas de ${u.name} nesta organização? A pessoa precisará entrar novamente.`)) return;
    setRevokeBusyId(u.id);
    try {
      const result = await api<{ revokedCount: number }>('POST', `/api/access/users/${u.id}/revoke-sessions`);
      report(true, result.revokedCount === 0
        ? `Nenhuma sessão ativa de ${u.name} foi encontrada.`
        : `${result.revokedCount} sessão(ões) de ${u.name} encerrada(s).`);
    } catch (err) {
      report(false, errText(err));
    } finally {
      setRevokeBusyId(null);
    }
  };

  const toggleVisibilityPreview = async (u: AccessUser) => {
    if (visibilityPreview?.user.id === u.id) {
      setVisibilityPreview(null);
      setPreviewError(null);
      return;
    }
    setPreviewBusyId(u.id);
    setVisibilityPreview(null);
    setPreviewError(null);
    try {
      const preview = await api<VisibilityPreview>('GET', `/api/access/users/${u.id}/visibility-preview`);
      setVisibilityPreview(preview);
    } catch (err) {
      setPreviewError({ userId: u.id, message: errText(err) });
    } finally {
      setPreviewBusyId(null);
    }
  };

  const createInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const result = await api<{ token: string }>('POST', '/api/access/invitations', inviteDraft);
      setIssuedInviteLink(`${window.location.origin}/convite#${result.token}`);
      setInviteDraft({ fullName: '', email: '', profileId: '' });
      report(true, 'Convite criado. Copie o link agora e envie exclusivamente ao endereço informado por canal corporativo aprovado. O sistema não envia e-mail.');
      await reload();
    } catch (err) {
      report(false, errText(err));
    }
  };

  const revokeInvitation = async (invitation: Invitation) => {
    if (invitation.status !== 'pending' || !window.confirm(`Revogar o convite para ${invitation.email}? O link deixará de funcionar.`)) return;
    try {
      await api('POST', `/api/access/invitations/${invitation.id}/revoke`);
      setIssuedInviteLink(null);
      report(true, 'Convite revogado.');
      await reload();
    } catch (err) {
      report(false, errText(err));
    }
  };

  return (
    <section className="card" aria-label="Usuários e vínculos">
      <p className="muted small">Convites criam contas individuais após a pessoa definir a própria senha. O link é de uso único, expira em 24 horas e aceita até cinco tentativas de ativação. O sistema não envia e-mail: envie o link exclusivamente ao endereço informado, por canal corporativo aprovado, após confirmar a identidade.</p>
      {canManage && (
        <section className="card" aria-label="Convidar usuário">
          <h3>Convidar usuário</h3>
          <form className="acc-form" onSubmit={(e) => void createInvitation(e)}>
            <label className="fld">Nome completo
              <input value={inviteDraft.fullName} onChange={(e) => setInviteDraft({ ...inviteDraft, fullName: e.target.value })} minLength={3} maxLength={120} required />
            </label>
            <label className="fld">E-mail da conta
              <input type="email" autoComplete="email" value={inviteDraft.email} onChange={(e) => setInviteDraft({ ...inviteDraft, email: e.target.value })} maxLength={254} required />
            </label>
            <label className="fld">Perfil inicial
              <select value={inviteDraft.profileId} onChange={(e) => setInviteDraft({ ...inviteDraft, profileId: e.target.value })} required>
                <option value="">Selecione um perfil ativo</option>
                {profiles.filter((profile) => profile.active && !profile.isMaster).map((profile) => (
                  <option key={profile.id} value={profile.id}>{profile.name}</option>
                ))}
              </select>
            </label>
            <div className="acc-actions"><button className="primary" disabled={!inviteDraft.fullName.trim() || !inviteDraft.email || !inviteDraft.profileId}>Criar convite</button></div>
          </form>
          {issuedInviteLink && (
            <div className="notice" role="status">
              <label className="fld">Link de uso único (copie agora; não será mostrado novamente)
                <input readOnly value={issuedInviteLink} onFocus={(e) => e.currentTarget.select()} aria-label="Link de convite de uso único" />
              </label>
              <button type="button" className="ghost" onClick={() => void navigator.clipboard?.writeText(issuedInviteLink).then(() => report(true, 'Link copiado.'))}>Copiar link</button>
            </div>
          )}
          <h4>Convites recentes</h4>
          <ul className="plain acc-users">
            {invitations.map((invitation) => (
              <li className="acc-user" key={invitation.id}>
                <div className="acc-user-head">
                  <div><strong>{invitation.fullName}</strong><div className="small muted">{invitation.email} · {invitation.profile.name} · {invitation.status}</div></div>
                  {canManage && invitation.status === 'pending' && <button className="ghost" onClick={() => void revokeInvitation(invitation)}>Revogar</button>}
                </div>
              </li>
            ))}
            {invitations.length === 0 && <li className="muted small">Nenhum convite registrado.</li>}
          </ul>
        </section>
      )}
      <ul className="plain acc-users">
        {users.map((u) => {
          const d = drafts[u.id];
          const open = openId === u.id;
          const masterLocked = (u.profile.isMaster || (d && profiles.find((p) => p.id === d.profileId)?.isMaster)) && !isMasterActor;
          const editable = canManage && !masterLocked && !!d;
          return (
            <li key={u.id} className="acc-user">
              <div className="acc-user-head">
                <div>
                  <strong>{u.name}</strong>{u.isSelf && <span className="badge">Você</span>}
                  <div className="small muted">Perfil: {u.profile.name} · {u.status === 'ativo' ? 'Ativo' : 'Inativo'}</div>
                </div>
                <div className="acc-actions">
                  <button type="button" className="ghost" aria-expanded={visibilityPreview?.user.id === u.id}
                    disabled={previewBusyId === u.id} onClick={() => void toggleVisibilityPreview(u)}>
                    {previewBusyId === u.id ? 'Calculando…' : visibilityPreview?.user.id === u.id ? 'Fechar prévia' : 'Prévia de acesso'}
                  </button>
                  <button type="button" className="ghost" aria-expanded={open} onClick={() => setOpenId(open ? null : u.id)}>{open ? 'Fechar vínculos' : 'Vínculos'}</button>
                </div>
              </div>
              {previewError?.userId === u.id && previewBusyId === null && !visibilityPreview && (
                <p className="notice error" role="alert">{previewError.message}</p>
              )}
              {visibilityPreview?.user.id === u.id && (
                <section className="notice" aria-label={`Prévia de acesso de ${u.name}`}>
                  <h4>O que {u.isSelf ? 'você' : u.name} vê</h4>
                  {!visibilityPreview.effective && <p role="status">Acesso efetivo desativado: usuário ou perfil inativo.</p>}
                  <p><strong>Conversas:</strong> {visibilityPreview.conversations.canView
                    ? `${visibilityPreview.conversations.viewLabel}; no escopo de canais e filas abaixo.` : 'sem acesso'}.</p>
                  {visibilityPreview.conversations.teamGroups.length > 0 && <p><strong>Equipes:</strong> {visibilityPreview.conversations.teamGroups.join(', ')}.</p>}
                  {visibilityPreview.conversations.canView && <ul className="small">
                    {visibilityPreview.conversations.rules.map((rule) => <li key={rule}>{rule}</li>)}
                  </ul>}
                  <p><strong>Canais:</strong> {visibilityPreview.channels.all ? 'todos da organização' : visibilityPreview.channels.items.map((x) => x.name).join(', ') || 'nenhum'}.</p>
                  <p><strong>Filas:</strong> {visibilityPreview.queues.all ? 'todas dentro do escopo de canais' : visibilityPreview.queues.items.map((x) => x.name).join(', ') || 'nenhuma'}.</p>
                  <p><strong>Contatos e Empresas:</strong> {visibilityPreview.contacts.canView
                    ? `${visibilityPreview.contacts.scope}; dados sensíveis ${visibilityPreview.contacts.sensitiveData ? 'visíveis' : 'ocultos'}` : 'sem acesso'}.</p>
                  {visibilityPreview.contacts.rules.length > 0 && <ul className="small">
                    {visibilityPreview.contacts.rules.map((rule) => <li key={rule}>{rule}</li>)}
                  </ul>}
                  {visibilityPreview.contacts.sensitiveFields.length > 0 && <p className="small">Dados sensíveis: {visibilityPreview.contacts.sensitiveFields.join(', ')}.</p>}
                  <p><strong>E-mail:</strong> {visibilityPreview.email.canViewOwnLocalMailbox ? 'somente caixa local própria' : 'sem acesso à caixa local própria'}; caixas de outras pessoas indisponíveis.</p>
                  <details>
                    <summary>Permissões efetivas ({visibilityPreview.permissions.length})</summary>
                    {visibilityPreview.permissions.length > 0
                      ? <ul className="small">{visibilityPreview.permissions.map((perm) => <li key={perm.key}>{perm.module}: {perm.label}</li>)}</ul>
                      : <p className="small muted">Nenhuma permissão efetiva.</p>}
                  </details>
                  {visibilityPreview.unavailablePermissions.length > 0 && <p className="small muted">Há {visibilityPreview.unavailablePermissions.length} permissão(ões) legada(s) sem ação disponível; não são consideradas efetivas.</p>}
                  <p className="small muted">Prévia calculada pelo servidor a partir do perfil e dos vínculos atuais. Nenhuma sessão é trocada e nenhum conteúdo de conversa, contato ou e-mail é aberto.</p>
                </section>
              )}
              {open && d && (
                <div className="acc-user-body">
                  {masterLocked && <p className="notice" role="status">Só o Master altera o perfil Master e os vínculos de quem o possui.</p>}
                  <label className="fld">Perfil de acesso
                    <select value={d.profileId} disabled={!editable} onChange={(e) => setDrafts({ ...drafts, [u.id]: { ...d, profileId: e.target.value } })}>
                      {profileOptions(u).map((p) => (
                        <option key={p.id} value={p.id} disabled={p.isMaster && !isMasterActor}>{p.name}{p.isMaster ? ' (Master)' : ''}</option>
                      ))}
                    </select>
                  </label>
                  <label className="fld">Status
                    <select value={d.status} disabled={!editable} onChange={(e) => setDrafts({ ...drafts, [u.id]: { ...d, status: e.target.value } })}>
                      <option value="ativo">Ativo</option>
                      <option value="inativo">Inativo</option>
                    </select>
                  </label>
                  {u.status === 'ativo' && d.status === 'inativo' && (
                    <label className="fld">Destino de Flows e tarefas abertas
                      <select value={d.flowReplacementUserId} disabled={!editable}
                        onChange={(e) => setDrafts({ ...drafts, [u.id]: { ...d, flowReplacementUserId: e.target.value } })}>
                        <option value="">Escolha se houver trabalho aberto</option>
                        {users.filter((candidate) => candidate.id !== u.id && candidate.status === 'ativo'
                          && profiles.some((profile) => profile.id === candidate.profile.id && profile.active && profile.permissions.includes('flow.view')))
                          .map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
                      </select>
                      <small className="muted">O servidor exige destino ativo com acesso a Flows somente quando há itens abertos.</small>
                    </label>
                  )}
                  <CheckList label="Grupos" disabled={!editable} selected={d.groupIds}
                    options={groups.map((g) => ({ id: g.id, name: g.name, hint: g.isEquipe ? 'Equipe' : undefined }))}
                    onChange={(ids) => setDrafts({ ...drafts, [u.id]: { ...d, groupIds: ids } })} />
                  <CheckList label="Canais diretos" disabled={!editable} selected={d.channelIds}
                    options={resources.channels} onChange={(ids) => setDrafts({ ...drafts, [u.id]: { ...d, channelIds: ids } })} />
                  <CheckList label="Filas diretas" disabled={!editable} selected={d.queueIds}
                    options={resources.queues.map((q) => ({ id: q.id, name: q.name, hint: resources.channels.find((c) => c.id === q.channelId)?.name }))}
                    onChange={(ids) => setDrafts({ ...drafts, [u.id]: { ...d, queueIds: ids } })} />
                  {editable && (
                    <div className="acc-actions">
                      <button className="primary" disabled={busyId === u.id} onClick={() => void save(u)}>
                        {busyId === u.id ? 'Salvando…' : 'Salvar vínculos'}
                      </button>
                      {u.isSelf && <small className="muted">Alterar o próprio perfil ou status pode reduzir seu acesso imediatamente.</small>}
                    </div>
                  )}
                  {canManage && !u.isSelf && !masterLocked && (
                    <div className="acc-actions">
                      <button className="ghost" disabled={revokeBusyId === u.id}
                        onClick={() => void revokeSessions(u)}>
                        {revokeBusyId === u.id ? 'Encerrando sessões…' : 'Derrubar sessões'}
                      </button>
                      <small className="muted">Encerra as sessões desta pessoa somente nesta organização.</small>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
