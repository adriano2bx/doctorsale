-- MVP local DoctorSale · esquema base (dados sintéticos).
-- Executado pelo papel doctorsale_migrator (dono dos objetos). O runtime usa doctorsale_app (ver 0002).
--
-- Integridade por tenant: vínculos entre tabelas de negócio usam chaves compostas (id, organization_id),
-- para que um registro de uma organização nunca referencie registro de outra, mesmo com UUID global.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE organizations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{3,40}$'),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 120),
  -- ORG-TIPO: Saúde ou Negócios. Só Saúde tem fluxo neste MVP.
  org_type    text NOT NULL CHECK (org_type IN ('saude', 'negocios')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  email_norm      text NOT NULL CHECK (email_norm = lower(email_norm)),
  full_name       text NOT NULL CHECK (char_length(full_name) BETWEEN 3 AND 120),
  role            text NOT NULL CHECK (role IN ('master', 'agente', 'consulta')),
  password_hash   text NOT NULL,
  status          text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, email_norm),
  UNIQUE (id, organization_id)
);

CREATE TABLE channels (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  name            text NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('simulado')),
  UNIQUE (organization_id, name),
  UNIQUE (id, organization_id)
);

CREATE TABLE queues (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  channel_id      uuid NOT NULL,
  name            text NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('entrada', 'restrita')),
  UNIQUE (organization_id, name),
  UNIQUE (id, organization_id),
  -- Fila pertence ao canal da mesma organização; a conversa herda o par (fila, canal) coerente.
  UNIQUE (id, channel_id, organization_id),
  FOREIGN KEY (channel_id, organization_id) REFERENCES channels (id, organization_id)
);

-- PRM-R1 (canal) e PRM-R2 (fila): escopo do usuário.
CREATE TABLE user_channels (
  organization_id uuid NOT NULL REFERENCES organizations(id),
  user_id         uuid NOT NULL,
  channel_id      uuid NOT NULL,
  PRIMARY KEY (user_id, channel_id),
  FOREIGN KEY (user_id, organization_id) REFERENCES users (id, organization_id),
  FOREIGN KEY (channel_id, organization_id) REFERENCES channels (id, organization_id)
);

CREATE TABLE user_queues (
  organization_id uuid NOT NULL REFERENCES organizations(id),
  user_id         uuid NOT NULL,
  queue_id        uuid NOT NULL,
  PRIMARY KEY (user_id, queue_id),
  FOREIGN KEY (user_id, organization_id) REFERENCES users (id, organization_id),
  FOREIGN KEY (queue_id, organization_id) REFERENCES queues (id, organization_id)
);

CREATE TABLE contacts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  full_name       text NOT NULL CHECK (char_length(full_name) BETWEEN 3 AND 120),
  phone_digits    text NOT NULL CHECK (phone_digits ~ '^[0-9]{10,13}$'),
  email_norm      text CHECK (email_norm IS NULL OR email_norm = lower(email_norm)),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, phone_digits),
  UNIQUE (id, organization_id)
);

-- PRM-R10: dados sensíveis em tabela própria, com permissão própria.
CREATE TABLE contact_sensitive (
  contact_id      uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organizations(id),
  cpf_digits      text CHECK (cpf_digits IS NULL OR cpf_digits ~ '^[0-9]{11}$'),
  convenio        text CHECK (convenio IS NULL OR char_length(convenio) <= 80),
  plano           text CHECK (plano IS NULL OR char_length(plano) <= 80),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, cpf_digits),
  FOREIGN KEY (contact_id, organization_id) REFERENCES contacts (id, organization_id)
);

CREATE TABLE close_reasons (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  name            text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80),
  active          boolean NOT NULL DEFAULT true,
  UNIQUE (organization_id, name),
  UNIQUE (id, organization_id)
);

CREATE TABLE conversations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES organizations(id),
  contact_id       uuid NOT NULL,
  channel_id       uuid NOT NULL,
  queue_id         uuid NOT NULL,
  status           text NOT NULL CHECK (status IN ('fila', 'em_atendimento', 'encerrada')),
  -- Responsável é NULL só na fila. Em atendimento e encerrada ele permanece (Encerrados depende disso).
  assigned_user_id uuid,
  close_reason_id  uuid,
  opened_at        timestamptz NOT NULL DEFAULT now(),
  accepted_at      timestamptz,
  closed_at        timestamptz,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  version          integer NOT NULL DEFAULT 1,
  CHECK ((status = 'fila') = (assigned_user_id IS NULL)),
  CHECK ((status = 'encerrada') = (closed_at IS NOT NULL)),
  CHECK (status = 'fila' OR accepted_at IS NOT NULL),
  UNIQUE (id, organization_id),
  FOREIGN KEY (contact_id, organization_id) REFERENCES contacts (id, organization_id),
  -- (fila, canal) coerentes: a fila já carrega o canal, a conversa precisa do mesmo par.
  FOREIGN KEY (queue_id, channel_id, organization_id) REFERENCES queues (id, channel_id, organization_id),
  FOREIGN KEY (assigned_user_id, organization_id) REFERENCES users (id, organization_id),
  FOREIGN KEY (close_reason_id, organization_id) REFERENCES close_reasons (id, organization_id)
);

-- CONV-05: nunca dois protocolos abertos para o mesmo contato.
CREATE UNIQUE INDEX conversations_one_open_per_contact
  ON conversations (organization_id, contact_id)
  WHERE status IN ('fila', 'em_atendimento');

CREATE TABLE messages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  conversation_id uuid NOT NULL,
  direction       text NOT NULL CHECK (direction IN ('entrada', 'saida')),
  author_user_id  uuid,
  body            text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (conversation_id, organization_id) REFERENCES conversations (id, organization_id),
  FOREIGN KEY (author_user_id, organization_id) REFERENCES users (id, organization_id)
);

-- Linha do tempo: eventos sem conteúdo de mensagem ou dado sensível.
CREATE TABLE conversation_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  conversation_id uuid NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('aberta', 'aceita', 'mensagem_entrada', 'mensagem_saida', 'requisicao_salva', 'encerrada')),
  actor_user_id   uuid,
  label           text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (conversation_id, organization_id) REFERENCES conversations (id, organization_id),
  FOREIGN KEY (actor_user_id, organization_id) REFERENCES users (id, organization_id)
);

CREATE TABLE requisitions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  conversation_id uuid NOT NULL,
  version         integer NOT NULL DEFAULT 1,
  convenio        text CHECK (convenio IS NULL OR char_length(convenio) <= 80),
  plano           text CHECK (plano IS NULL OR char_length(plano) <= 80),
  updated_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  -- Barreira final contra a primeira gravação concorrente (o bloqueio pela conversa vem antes).
  UNIQUE (conversation_id),
  UNIQUE (id, organization_id),
  FOREIGN KEY (conversation_id, organization_id) REFERENCES conversations (id, organization_id),
  FOREIGN KEY (updated_by, organization_id) REFERENCES users (id, organization_id)
);

CREATE TABLE requisition_items (
  organization_id   uuid NOT NULL REFERENCES organizations(id),
  requisition_id    uuid NOT NULL,
  position          integer NOT NULL CHECK (position BETWEEN 1 AND 20),
  description       text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 200),
  tuss_text         text CHECK (tuss_text IS NULL OR char_length(tuss_text) <= 40),
  quantity          integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  -- Sempre "nao_validado" neste MVP: não há validação TUSS nem de cobertura.
  validation_status text NOT NULL DEFAULT 'nao_validado' CHECK (validation_status = 'nao_validado'),
  PRIMARY KEY (requisition_id, position),
  FOREIGN KEY (requisition_id, organization_id) REFERENCES requisitions (id, organization_id) ON DELETE CASCADE
);

CREATE TABLE sessions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  user_id         uuid NOT NULL,
  token_hash      text NOT NULL UNIQUE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  revoked_at      timestamptz,
  FOREIGN KEY (user_id, organization_id) REFERENCES users (id, organization_id)
);

-- Auditoria: sem RLS de propósito; o runtime só tem INSERT (ver 0002).
CREATE TABLE audit_events (
  id              bigserial PRIMARY KEY,
  organization_id uuid REFERENCES organizations(id),
  actor_user_id   uuid,
  action          text NOT NULL,
  object_type     text NOT NULL,
  object_id       text,
  detail          jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at      timestamptz NOT NULL DEFAULT now()
);
