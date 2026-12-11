-- CONV-12 · fixtures de QA de navegador (dados 100% sintéticos; organização clinica-demo do seed local).
-- Idempotente: pode ser reaplicado. Parte 1 prepara perfil e acessos de teste; parte 2 apaga as conversas sintéticas
-- anteriores desta suíte; parte 3 cria quatro conversas com estados e janelas de 24 h conhecidos.
-- Nunca executar em banco com dados reais. Perfil de QA = cópia do perfil Agente + conv.transfer (somente no banco de teste).
DO $$
DECLARE
  org uuid := (SELECT id FROM organizations WHERE slug = 'clinica-demo');
  prof_src uuid;
  prof_qa uuid;
BEGIN
  SELECT id INTO prof_src FROM access_profiles WHERE organization_id = org AND name = 'Agente';
  SELECT id INTO prof_qa FROM access_profiles WHERE organization_id = org AND name = 'Agente com pendências (QA)';
  IF prof_qa IS NULL THEN
    INSERT INTO access_profiles (organization_id, name, conversation_view)
      SELECT org, 'Agente com pendências (QA)', conversation_view FROM access_profiles WHERE id = prof_src RETURNING id INTO prof_qa;
    INSERT INTO access_profile_permissions (organization_id, profile_id, permission)
      SELECT org, prof_qa, permission FROM access_profile_permissions WHERE profile_id = prof_src;
  END IF;
  INSERT INTO access_profile_permissions (organization_id, profile_id, permission) VALUES (org, prof_qa, 'conv.transfer') ON CONFLICT DO NOTHING;
  UPDATE users SET profile_id = prof_qa
    WHERE organization_id = org AND email_norm IN ('agente.a@clinica-demo.example.test', 'agente.b@clinica-demo.example.test');
  INSERT INTO user_queues (organization_id, user_id, queue_id)
    SELECT org, u.id, q.id FROM users u, queues q
    WHERE u.email_norm = 'agente.b@clinica-demo.example.test' AND q.organization_id = org AND q.name = 'Entrada'
    AND NOT EXISTS (SELECT 1 FROM user_queues uq WHERE uq.user_id = u.id AND uq.queue_id = q.id);
  INSERT INTO user_channels (organization_id, user_id, channel_id)
    SELECT org, u.id, ch.id FROM users u, channels ch
    WHERE u.email_norm = 'agente.b@clinica-demo.example.test' AND ch.organization_id = org AND ch.name = 'Canal simulado A'
    AND NOT EXISTS (SELECT 1 FROM user_channels uc WHERE uc.user_id = u.id AND uc.channel_id = ch.id);
END $$;

-- Parte 2: remove apenas as conversas sintéticas desta suíte (nomes com o prefixo "Contato Sintético E2E").
DELETE FROM conversation_events WHERE conversation_id IN (SELECT c.id FROM conversations c JOIN contacts ct ON ct.id = c.contact_id WHERE ct.full_name LIKE 'Contato Sintético E2E%');
DELETE FROM messages WHERE conversation_id IN (SELECT c.id FROM conversations c JOIN contacts ct ON ct.id = c.contact_id WHERE ct.full_name LIKE 'Contato Sintético E2E%');
DELETE FROM conversation_pendencies WHERE conversation_id IN (SELECT c.id FROM conversations c JOIN contacts ct ON ct.id = c.contact_id WHERE ct.full_name LIKE 'Contato Sintético E2E%');
DELETE FROM conversations WHERE contact_id IN (SELECT id FROM contacts WHERE full_name LIKE 'Contato Sintético E2E%');
DELETE FROM contacts WHERE full_name LIKE 'Contato Sintético E2E%';

-- Parte 3: quatro conversas (cada uma com contato próprio, para respeitar CONV-05).
DO $$
DECLARE
  org uuid := (SELECT id FROM organizations WHERE slug = 'clinica-demo');
  ch uuid := (SELECT id FROM channels WHERE organization_id = (SELECT id FROM organizations WHERE slug = 'clinica-demo') AND name = 'Canal simulado A');
  q uuid := (SELECT id FROM queues WHERE organization_id = (SELECT id FROM organizations WHERE slug = 'clinica-demo') AND name = 'Entrada');
  ua uuid := (SELECT id FROM users WHERE email_norm = 'agente.a@clinica-demo.example.test');
  ub uuid := (SELECT id FROM users WHERE email_norm = 'agente.b@clinica-demo.example.test');
  c uuid;
  conv uuid;
BEGIN
  -- 1) Em atendimento com o agente A (para enviar a pendentes).
  INSERT INTO contacts (organization_id, full_name, phone_digits, email_norm, status, relationship, category)
    VALUES (org, 'Contato Sintético E2E Ativa', '5511955510001', NULL, 'Ativo', 'Cliente', 'Cliente') RETURNING id INTO c;
  INSERT INTO conversations (organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, accepted_at)
    VALUES (org, c, ch, q, 'em_atendimento', ua, now() - interval '20 minutes') RETURNING id INTO conv;
  INSERT INTO messages (organization_id, conversation_id, direction, body, created_at)
    VALUES (org, conv, 'entrada', 'Mensagem sintética de entrada', now() - interval '1 hour');

  -- 2) Pendente pública com janela aberta (enviada por A).
  INSERT INTO contacts (organization_id, full_name, phone_digits, email_norm, status, relationship, category)
    VALUES (org, 'Contato Sintético E2E Pública', '5511955510002', NULL, 'Ativo', 'Cliente', 'Cliente') RETURNING id INTO c;
  INSERT INTO conversations (organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, accepted_at, pending_visibility)
    VALUES (org, c, ch, q, 'pendente', ua, now() - interval '2 hours', 'publica') RETURNING id INTO conv;
  INSERT INTO conversation_pendencies (organization_id, conversation_id, visibility, note, created_by_user_id)
    VALUES (org, conv, 'publica', 'Aguardando retorno sintético', ua);
  INSERT INTO messages (organization_id, conversation_id, direction, body, created_at)
    VALUES (org, conv, 'entrada', 'Mensagem sintética de entrada', now() - interval '2 hours');

  -- 3) Pendente do agente A com janela fechada (gate, sem template).
  INSERT INTO contacts (organization_id, full_name, phone_digits, email_norm, status, relationship, category)
    VALUES (org, 'Contato Sintético E2E Do agente', '5511955510003', NULL, 'Ativo', 'Cliente', 'Cliente') RETURNING id INTO c;
  INSERT INTO conversations (organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, accepted_at, pending_visibility)
    VALUES (org, c, ch, q, 'pendente', ua, now() - interval '3 days', 'agente') RETURNING id INTO conv;
  INSERT INTO conversation_pendencies (organization_id, conversation_id, visibility, note, created_by_user_id)
    VALUES (org, conv, 'agente', NULL, ua);
  INSERT INTO messages (organization_id, conversation_id, direction, body, created_at)
    VALUES (org, conv, 'entrada', 'Mensagem sintética de entrada', now() - interval '30 hours');

  -- 4) Pendente pública (enviada por B) com janela fechada.
  INSERT INTO contacts (organization_id, full_name, phone_digits, email_norm, status, relationship, category)
    VALUES (org, 'Contato Sintético E2E Pública Janela', '5511955510004', NULL, 'Ativo', 'Cliente', 'Cliente') RETURNING id INTO c;
  INSERT INTO conversations (organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, accepted_at, pending_visibility)
    VALUES (org, c, ch, q, 'pendente', ub, now() - interval '3 days', 'publica') RETURNING id INTO conv;
  INSERT INTO conversation_pendencies (organization_id, conversation_id, visibility, note, created_by_user_id)
    VALUES (org, conv, 'publica', NULL, ub);
  INSERT INTO messages (organization_id, conversation_id, direction, body, created_at)
    VALUES (org, conv, 'entrada', 'Mensagem sintética de entrada', now() - interval '30 hours');
END $$;
