import { useEffect, useState } from 'react';
import { ApiError, api, can, type Me } from './api';

/*
 * Configurações › Sobre a Empresa (REC §9 item 1; PROP §2 item 1 ✔: nome, unidades de negócio e departamentos).
 * Leitura exige org.view; alteração exige org.manage. O servidor decide; a interface só oculta ações.
 * O tipo da organização (Saúde ou Negócios) é mostrado como definido na ativação e não é editável (ORG-TIPO).
 * Sucesso só aparece depois da resposta do servidor. Falhas mostram a mensagem do servidor.
 * Fora desta fatia (proposta, sem decisão aprovada): CNPJ, logotipo, fuso horário, idioma, feriados e escopo por unidade.
 */

interface Company {
  id: string;
  name: string;
  orgType: string;
  orgTypeLabel: string;
  orgTypeEditable: boolean;
}
interface CatalogItem {
  id: string;
  name: string;
  active: boolean;
}
type Resource = 'units' | 'departments';
type Feedback = { ok: boolean; text: string } | null;

const errText = (err: unknown) => (err instanceof ApiError ? err.message : 'Não foi possível concluir a ação. Tente novamente.');

export function SobreEmpresa({ me, onMeChanged }: { me: Me; onMeChanged: () => Promise<void> }) {
  const canView = can(me, 'org.view');
  const canManage = can(me, 'org.manage');
  const [company, setCompany] = useState<Company | null>(null);
  const [units, setUnits] = useState<CatalogItem[]>([]);
  const [departments, setDepartments] = useState<CatalogItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [c, u, d] = await Promise.all([
        api<Company>('GET', '/api/company'),
        api<{ items: CatalogItem[] }>('GET', '/api/company/units'),
        api<{ items: CatalogItem[] }>('GET', '/api/company/departments'),
      ]);
      setCompany(c);
      setNameDraft(c.name);
      setUnits(u.items);
      setDepartments(d.items);
      setLoadError(null);
    } catch (err) {
      setLoadError(errText(err));
    }
  };

  useEffect(() => {
    if (canView) void load();
    // Recarrega quando a permissão muda (sessão atualizada pelo shell).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView]);

  if (!canView) {
    return (
      <section className="card wip" aria-labelledby="empresa-denied">
        <span className="badge warn">Sem acesso</span>
        <h2 id="empresa-denied">Sobre a Empresa</h2>
        <p>Seu perfil não tem a permissão “Ver dados da empresa, unidades e departamentos”. O servidor recusa esta tela para o seu usuário.</p>
      </section>
    );
  }

  const saveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const saved = await api<Company>('PATCH', '/api/company', { name: nameDraft });
      setCompany(saved);
      setNameDraft(saved.name);
      setFeedback({ ok: true, text: 'Nome da organização salvo no servidor.' });
      await onMeChanged();
    } catch (err) {
      setFeedback({ ok: false, text: errText(err) });
    } finally {
      setBusy(false);
    }
  };

  const nameChanged = company !== null && nameDraft.trim() !== company.name;

  return (
    <div className="acc">
      <header className="acc-head">
        <div>
          <h2>Sobre a Empresa</h2>
          <p className="muted small">Dados da organização, unidades de negócio e departamentos. Itens em uso são inativados, não excluídos.</p>
        </div>
      </header>
      {!canManage && (
        <p className="notice" role="status">
          Você pode consultar esta tela, mas não alterar. Alterações exigem a permissão “Editar nome, unidades e departamentos”.
        </p>
      )}
      {loadError && (
        <p className="notice error" role="alert">{loadError} <button className="ghost" onClick={() => void load()}>Tentar de novo</button></p>
      )}
      {feedback && (
        <p className={feedback.ok ? 'notice ok' : 'notice error'} role={feedback.ok ? 'status' : 'alert'}>{feedback.text}</p>
      )}
      {!company && !loadError && <p className="muted" role="status">Carregando…</p>}

      {company && (
        <>
          <section className="card acc-form" aria-labelledby="empresa-dados">
            <h3 id="empresa-dados">Dados da organização</h3>
            <form className="acc-form" onSubmit={saveName}>
              <div className="fld">
                <label className="lbl" htmlFor="empresa-nome">Nome da organização</label>
                <input id="empresa-nome" value={nameDraft} maxLength={120} disabled={!canManage || busy}
                  onChange={(e) => setNameDraft(e.target.value)} required />
              </div>
              <div className="fld">
                <span className="lbl">Tipo de organização</span>
                <p className="small">
                  {company.orgTypeLabel} <span className="muted">· definido na ativação; não pode ser alterado nesta tela</span>
                </p>
              </div>
              <div className="acc-actions">
                <button className="primary" disabled={!canManage || busy || !nameChanged || nameDraft.trim().length < 3}>
                  {busy ? 'Salvando…' : 'Salvar nome'}
                </button>
              </div>
            </form>
          </section>

          <CatalogCard resource="units" title="Unidades de negócio" singular="unidade" items={units}
            canManage={canManage} reload={load} report={setFeedback} />
          <CatalogCard resource="departments" title="Departamentos" singular="departamento" items={departments}
            canManage={canManage} reload={load} report={setFeedback} />
        </>
      )}
    </div>
  );
}

function CatalogCard({ resource, title, singular, items, canManage, reload, report }: {
  resource: Resource;
  title: string;
  singular: string;
  items: CatalogItem[];
  canManage: boolean;
  reload: () => Promise<void>;
  report: (f: Feedback) => void;
}) {
  const [newName, setNewName] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [busy, setBusy] = useState(false);
  const base = `/api/company/${resource}`;

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await api<CatalogItem>('POST', base, { name: newName });
      report({ ok: true, text: `${capitalize(singular)} “${created.name}” criada no servidor.` });
      setNewName('');
      await reload();
    } catch (err) {
      report({ ok: false, text: errText(err) });
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async (item: CatalogItem) => {
    setBusy(true);
    try {
      const saved = await api<CatalogItem>('PUT', `${base}/${item.id}`, { name: editName, active: item.active });
      report({ ok: true, text: `${capitalize(singular)} “${saved.name}” salva no servidor.` });
      setEditId(null);
      await reload();
    } catch (err) {
      report({ ok: false, text: errText(err) });
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (item: CatalogItem) => {
    setBusy(true);
    try {
      const saved = await api<CatalogItem>('PUT', `${base}/${item.id}`, { name: item.name, active: !item.active });
      report({ ok: true, text: `${capitalize(singular)} “${saved.name}” ${saved.active ? 'ativada' : 'inativada'} no servidor.` });
      await reload();
    } catch (err) {
      report({ ok: false, text: errText(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card acc-list" aria-labelledby={`cat-${resource}`}>
      <div className="acc-list-head">
        <h3 id={`cat-${resource}`}>{title}</h3>
      </div>
      {canManage && (
        <form className="acc-actions" onSubmit={add}>
          <label className="lbl" htmlFor={`new-${resource}`}>Novo(a) {singular}</label>
          <input id={`new-${resource}`} value={newName} maxLength={80} disabled={busy}
            onChange={(e) => setNewName(e.target.value)} required />
          <button className="secondary-action" disabled={busy || newName.trim().length < 3}>Adicionar</button>
        </form>
      )}
      {items.length === 0 && <p className="muted small">Nenhum(a) {singular} cadastrado(a).</p>}
      <ul className="plain acc-items">
        {items.map((item) => (
          <li key={item.id} className="acc-item">
            {editId === item.id ? (
              <div className="acc-actions">
                <label className="lbl" htmlFor={`edit-${item.id}`}>Nome</label>
                <input id={`edit-${item.id}`} value={editName} maxLength={80} disabled={busy}
                  onChange={(e) => setEditName(e.target.value)} />
                <button className="primary" disabled={busy || editName.trim().length < 3} onClick={() => void saveEdit(item)}>Salvar</button>
                <button className="ghost" disabled={busy} onClick={() => setEditId(null)}>Cancelar</button>
              </div>
            ) : (
              <div className="acc-item-name">
                <span>{item.name}</span>
                {!item.active && <span className="badge warn">Inativo</span>}
                {canManage && (
                  <span className="acc-actions">
                    <button className="ghost" disabled={busy} onClick={() => { setEditId(item.id); setEditName(item.name); }}>Editar</button>
                    <button className="ghost" disabled={busy} onClick={() => void toggleActive(item)}>
                      {item.active ? 'Inativar' : 'Ativar'}
                    </button>
                  </span>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
