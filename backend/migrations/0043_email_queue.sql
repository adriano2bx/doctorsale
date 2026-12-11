-- Fila local Meus E-mails (EML-01, EML-06, EML-07, EML-08). Fatia provider-neutral, sem caixa real.
-- Contrato: docs/contracts/LOCAL-EMAIL-QUEUE.md.
--
-- Escopo: caixa individual por usuário (dono) e itens recebidos/enviados. Nenhuma tabela guarda credencial,
-- token OAuth, senha de aplicativo ou conteúdo de conexão externa. provider e connection_state aceitam só o
-- valor local; ampliar esses CHECKs exige decisão aprovada (gate de integração real, ver readiness).
-- Entrada sintética existe só como mecanismo de teste local (src/email-queue.ts, fixture); não há rota pública.
--
-- Integridade por tenant: organization_id em todas as tabelas, chaves compostas com organization_id, RLS por
-- app.org_id e grants mínimos. Histórico de encerramento é append-only.
--
-- GATE (não resolvido nesta migração): retenção e eliminação de endereços e corpos de e-mail não foram definidas.
-- Nenhum job de purga existe; dados de teste são descartáveis e sintéticos.

-- 1. Caixa individual: uma por usuário na organização. Só o dono acessa seus itens nesta fatia.
CREATE TABLE public.email_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  address text NOT NULL CHECK (char_length(address) BETWEEN 3 AND 254 AND address = lower(address)),
  provider text NOT NULL DEFAULT 'local_fixture' CHECK (provider IN ('local_fixture')),
  connection_state text NOT NULL DEFAULT 'not_configured' CHECK (connection_state IN ('not_configured')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, owner_user_id),
  UNIQUE (organization_id, address),
  FOREIGN KEY (owner_user_id, organization_id) REFERENCES public.users (id, organization_id)
);

-- 2. Motivos de encerramento do canal e-mail (CONV-38 / EML-06). Catálogo separado dos motivos de conversa.
CREATE TABLE public.email_close_reasons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80),
  active boolean NOT NULL DEFAULT true,
  UNIQUE (organization_id, name),
  UNIQUE (id, organization_id)
);

-- 3. Itens da fila. Recebidos ficam abertos até encerramento; encerrados saem da fila de recebidos.
CREATE TABLE public.email_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  account_id uuid NOT NULL,
  direction text NOT NULL CHECK (direction IN ('recebido', 'enviado')),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 200),
  counterpart_address text NOT NULL CHECK (char_length(counterpart_address) BETWEEN 3 AND 254),
  body_text text NOT NULL CHECK (char_length(body_text) BETWEEN 1 AND 4000),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  state text NOT NULL DEFAULT 'aberto' CHECK (state IN ('aberto', 'encerrado')),
  close_reason_id uuid,
  closed_at timestamptz,
  closed_by_user_id uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (id, organization_id),
  CHECK ((state = 'encerrado') = (closed_at IS NOT NULL)),
  CHECK ((state = 'encerrado') = (close_reason_id IS NOT NULL)),
  CHECK ((state = 'encerrado') = (closed_by_user_id IS NOT NULL)),
  FOREIGN KEY (account_id, organization_id) REFERENCES public.email_accounts (id, organization_id),
  FOREIGN KEY (close_reason_id, organization_id) REFERENCES public.email_close_reasons (id, organization_id),
  FOREIGN KEY (closed_by_user_id, organization_id) REFERENCES public.users (id, organization_id)
);
CREATE INDEX email_items_queue_idx
  ON public.email_items (organization_id, account_id, direction, state, occurred_at DESC, id DESC);

-- 4. Tags de e-mail aplicadas a itens. A tag precisa ser do tipo 'email', ativa e da mesma organização (gatilho abaixo).
CREATE TABLE public.email_item_tags (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  item_id uuid NOT NULL,
  tag_id uuid NOT NULL REFERENCES public.tags (id),
  applied_by_user_id uuid,
  applied_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (item_id, tag_id),
  FOREIGN KEY (item_id, organization_id) REFERENCES public.email_items (id, organization_id),
  FOREIGN KEY (applied_by_user_id, organization_id) REFERENCES public.users (id, organization_id)
);

-- 5. Histórico de encerramento e de leitura. Append-only.
CREATE TABLE public.email_item_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  item_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('encerrado')),
  actor_user_id uuid NOT NULL,
  close_reason_id uuid NOT NULL,
  tag_id uuid NOT NULL REFERENCES public.tags (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (item_id, organization_id) REFERENCES public.email_items (id, organization_id),
  FOREIGN KEY (actor_user_id, organization_id) REFERENCES public.users (id, organization_id),
  FOREIGN KEY (close_reason_id, organization_id) REFERENCES public.email_close_reasons (id, organization_id)
);
CREATE INDEX email_item_events_item_idx ON public.email_item_events (organization_id, item_id, created_at);

-- 6. Gatilho: tag de e-mail precisa ser tipo 'email', ativa e da mesma organização (EML-08: sem tags de outros canais).
CREATE OR REPLACE FUNCTION public.email_check_tag() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.tags t
    WHERE t.id = NEW.tag_id AND t.organization_id = NEW.organization_id AND t.tag_type = 'email' AND t.active
  ) THEN
    RAISE EXCEPTION 'tag inválida para o canal e-mail' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER email_item_tags_check BEFORE INSERT ON public.email_item_tags
  FOR EACH ROW EXECUTE FUNCTION public.email_check_tag();
CREATE TRIGGER email_item_events_check BEFORE INSERT ON public.email_item_events
  FOR EACH ROW EXECUTE FUNCTION public.email_check_tag();

-- 7. Gatilho de imutabilidade: o histórico nunca é alterado ou apagado, mesmo com privilégio de tabela.
CREATE OR REPLACE FUNCTION public.email_forbid_mutation() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'histórico de e-mail é imutável' USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER email_item_events_immutable BEFORE UPDATE OR DELETE ON public.email_item_events
  FOR EACH ROW EXECUTE FUNCTION public.email_forbid_mutation();
CREATE TRIGGER email_item_tags_immutable BEFORE UPDATE OR DELETE ON public.email_item_tags
  FOR EACH ROW EXECUTE FUNCTION public.email_forbid_mutation();

REVOKE ALL ON FUNCTION public.email_check_tag() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.email_forbid_mutation() FROM PUBLIC;

-- 8. RLS por tenant em todas as tabelas novas.
ALTER TABLE public.email_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.email_accounts FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

ALTER TABLE public.email_close_reasons ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.email_close_reasons FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

ALTER TABLE public.email_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.email_items FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

ALTER TABLE public.email_item_tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.email_item_tags FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

ALTER TABLE public.email_item_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.email_item_events FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

-- 9. Grants do runtime (menor privilégio). Caixas e motivos são somente leitura para o runtime nesta fatia;
--    a fixture de teste escreve com o papel de migração.
-- Itens: o runtime recebe SELECT na tabela e UPDATE somente nas colunas que as rotas alteram:
--    read_at               PATCH /api/email/items/:id/read (marcar lido/não lido);
--    state, close_reason_id, closed_at, closed_by_user_id, version
--                          POST /api/email/items/:id/close (encerramento, com incremento de version).
--    Nenhuma coluna de identidade, tenant, conteúdo ou vínculo (id, organization_id, account_id, direction,
--    subject, counterpart_address, body_text, occurred_at) recebe UPDATE. O SELECT ... FOR UPDATE das rotas
--    exige apenas privilégio de UPDATE em alguma coluna, o que as colunas acima já cobrem.
--    DELETE e TRUNCATE nunca são concedidos.
GRANT SELECT ON public.email_accounts, public.email_close_reasons TO doctorsale_app;
REVOKE UPDATE ON public.email_items FROM doctorsale_app;
GRANT SELECT ON public.email_items TO doctorsale_app;
GRANT UPDATE (read_at, state, close_reason_id, closed_at, closed_by_user_id, version) ON public.email_items TO doctorsale_app;
GRANT SELECT, INSERT ON public.email_item_tags, public.email_item_events TO doctorsale_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.email_item_tags, public.email_item_events FROM doctorsale_app;
REVOKE DELETE, TRUNCATE ON public.email_items, public.email_accounts, public.email_close_reasons FROM doctorsale_app;

COMMENT ON TABLE public.email_items IS
  'Fila local Meus E-mails (EML-01/06/07): itens recebidos e enviados da caixa individual; sem caixa real nesta fatia.';
