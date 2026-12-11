#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Verificador independente do MVP local DoctorSale (Saúde, dados sintéticos).

Usa somente a biblioteca padrão do Python 3.10+. Fala HTTP com o contrato de
docs/contracts/MVP-LOCAL-HTTP.md (versão em elaboração na worktree de plano).

Uso (exemplo):
  export QA_ORG_SLUG=... QA_AGENT_EMAIL=... QA_AGENT_PASSWORD=...
  python3 tests/qa-independent/verify_mvp_local.py --phases readiness,journey,defensive,concurrency

Fases:
  readiness            liveness e readiness (use --expect-ready 503 com o banco parado)
  journey              jornada feliz e logout
  defensive            origem, tipo de mídia, mensagens de login, escopo, dados sensíveis, ORG-B
  concurrency          corridas controladas (aceite, primeira gravação, versão, inbound)
  lockout              5 falhas de login com e-mail de teste + 6ª tentativa (use por último: trava o par)
  persistence-write    cria dados sintéticos e grava IDs em --state-file (fora do repositório)
  persistence-check    relê os IDs depois de reiniciar serviços (procedimento separado)

Regras de segurança do verificador:
- A base só aceita http em loopback (127.0.0.1, ::1 ou localhost).
- Credenciais vêm de variáveis de ambiente; nunca são impressas nem gravadas.
- Cookies e tokens ficam só em memória. Nenhuma linha do relatório contém token,
  senha, cookie, CPF ou corpo de resposta.
- Dados são sintéticos: domínio .invalid, DDD 00, CPF com dígitos inválidos.
- Os IDs são capturados do próprio fluxo; nada é fixo.

Saída: uma linha por verificação (PASS, FAIL ou SKIP) e um resumo.
Código de saída: 0 sem FAIL; 1 com FAIL; 2 erro de uso ou de ambiente;
3 com SKIP quando --strict está ativo.
"""

import argparse
import http.client
import ipaddress
import json
import os
import re
import socket
import sys
import threading
import urllib.parse
import uuid
from pathlib import Path

TIMEOUT = 10
DEFAULT_BASE = "http://127.0.0.1:18080"
REPO_ROOT = Path(__file__).resolve().parents[2]

SYNTH_CPF = "11111111111"  # substituído por execução em main()
SYNTH_CONVENIO = "Convênio Sintético QA"
SYNTH_PLANO = "Plano Sintético QA"
SYNTH_ITEM = "Procedimento Sintético QA"
SYNTH_MSG = "Mensagem sintética de verificação"

# Pares de credenciais: (variável da organização, variável do e-mail, variável da senha).
ACCOUNTS = {
    "agent": ("QA_ORG_SLUG", "QA_AGENT_EMAIL", "QA_AGENT_PASSWORD"),
    "noaccess": ("QA_ORG_SLUG", "QA_NOACCESS_EMAIL", "QA_NOACCESS_PASSWORD"),
    "consulta": ("QA_ORG_SLUG", "QA_CONSULTA_EMAIL", "QA_CONSULTA_PASSWORD"),
    "supervisao": ("QA_ORG_SLUG", "QA_SUPERVISAO_EMAIL", "QA_SUPERVISAO_PASSWORD"),
    "orgb": ("QA_ORGB_SLUG", "QA_ORGB_EMAIL", "QA_ORGB_PASSWORD"),
}

RESULTS = []


# ---------------------------------------------------------------- relatório

def record(status, name, detail=""):
    RESULTS.append({"status": status, "check": name, "detail": detail})
    line = f"{status:<4}  {name}"
    if detail:
        line += f"  - {detail}"
    print(line, flush=True)


def check(name, cond, ok_detail="", fail_detail=""):
    record("PASS" if cond else "FAIL", name, ok_detail if cond else fail_detail)
    return bool(cond)


def skip(name, reason):
    record("SKIP", name, reason)


def expect(name, resp, status, code=None):
    """Confere status HTTP e, se informado, o código de erro do contrato."""
    ok = resp.status == status and (code is None or resp.code == code)
    got = f"HTTP {resp.status}" + (f" {resp.code}" if resp.code else "")
    want = f"HTTP {status}" + (f" {code}" if code else "")
    return check(name, ok, got, f"esperado {want}; obtido {got}")


# ---------------------------------------------------------------- base loopback

def loopback_base(raw):
    u = urllib.parse.urlsplit(raw)
    if u.scheme != "http":
        raise SystemExit("erro: a base deve usar http (MVP local sem TLS).")
    if not u.hostname:
        raise SystemExit("erro: base sem host.")
    if u.path not in ("", "/") or u.query or u.fragment:
        raise SystemExit("erro: a base não pode ter caminho, query ou fragmento.")
    host = u.hostname
    if host == "localhost":
        try:
            infos = socket.getaddrinfo(host, u.port or 80, proto=socket.IPPROTO_TCP)
        except socket.gaierror:
            raise SystemExit("erro: 'localhost' não resolve.")
        addrs = {info[4][0] for info in infos}
    else:
        try:
            addrs = {str(ipaddress.ip_address(host))}
        except ValueError:
            raise SystemExit("erro: use 'localhost' ou IP literal de loopback (nomes DNS não são aceitos).")
    if not addrs or not all(ipaddress.ip_address(a).is_loopback for a in addrs):
        raise SystemExit("erro: a base não resolve somente para loopback.")
    return u


def env(name):
    value = os.environ.get(name, "").strip()
    return value or None


# ---------------------------------------------------------------- HTTP

class Resp:
    def __init__(self, status, raw, set_cookies):
        self.status = status
        self.raw = raw
        self.set_cookies = set_cookies
        try:
            self.data = json.loads(raw.decode("utf-8")) if raw else None
        except (UnicodeDecodeError, json.JSONDecodeError):
            self.data = None

    @property
    def code(self):
        if isinstance(self.data, dict) and isinstance(self.data.get("error"), dict):
            return self.data["error"].get("code")
        return None

    @property
    def message(self):
        if isinstance(self.data, dict) and isinstance(self.data.get("error"), dict):
            return self.data["error"].get("message")
        return None

    def text(self):
        return self.raw.decode("utf-8", "replace")


class Api:
    def __init__(self, base, origin):
        self.host = base.hostname
        self.port = base.port or 80
        self.origin = origin

    def call(self, method, path, *, body=None, raw=None, ctype="application/json",
             token=None, headers=None):
        hdrs = {"Accept": "application/json"}
        if token:
            hdrs["Cookie"] = f"ds_session={token}"
        if method != "GET":
            hdrs["Origin"] = self.origin
            hdrs["Sec-Fetch-Site"] = "same-origin"
        if raw is not None:
            payload = raw.encode("utf-8")
            hdrs["Content-Type"] = ctype
        elif body is not None:
            payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
            hdrs["Content-Type"] = "application/json"
        elif method != "GET":
            payload = b"{}"
            hdrs["Content-Type"] = "application/json"
        else:
            payload = None
        for key, value in (headers or {}).items():
            if value is None:
                hdrs.pop(key, None)
            else:
                hdrs[key] = value
        conn = http.client.HTTPConnection(self.host, self.port, timeout=TIMEOUT)
        try:
            conn.request(method, path, body=payload, headers=hdrs)
            r = conn.getresponse()
            data = r.read()
            return Resp(r.status, data, r.headers.get_all("Set-Cookie") or [])
        finally:
            conn.close()


def token_from(resp):
    for cookie in resp.set_cookies:
        m = re.match(r"ds_session=([^;]+)", cookie)
        if m:
            return m.group(1)
    return None


def cookie_flags_ok(resp):
    for cookie in resp.set_cookies:
        if cookie.startswith("ds_session="):
            low = cookie.lower()
            return ("httponly" in low and "samesite=strict" in low and "path=/" in low
                    and "max-age=28800" in low and "; secure" not in low)
    return False


class Sess:
    def __init__(self, token, me, cookie_ok=False):
        self.token = token
        self.me = me or {}
        self.cookie_ok = cookie_ok

    @property
    def perms(self):
        return set(self.me.get("permissions", []))

    @property
    def queues(self):
        return self.me.get("scope", {}).get("queues", [])

    @property
    def simulated(self):
        return bool(self.me.get("features", {}).get("simulatedChannel"))


def open_session(ctx, name):
    """Faz login com a conta nomeada. Devolve Sess ou None (e registra o motivo)."""
    org_var, mail_var, pass_var = ACCOUNTS[name]
    values = {var: env(var) for var in (org_var, mail_var, pass_var)}
    missing = [var for var, val in values.items() if not val]
    if missing:
        skip(f"login.{name}", "variáveis ausentes: " + ", ".join(missing))
        return None
    api = ctx["api"]
    r = api.call("POST", "/api/auth/login", body={
        "orgSlug": values[org_var], "email": values[mail_var], "password": values[pass_var]})
    if not expect(f"login.{name}_200", r, 200):
        return None
    token = token_from(r)
    me = api.call("GET", "/api/me", token=token)
    if me.status != 200:
        check(f"login.{name}_me", False, "", f"GET /api/me retornou HTTP {me.status}")
        return None
    return Sess(token, me.data, cookie_ok=cookie_flags_ok(r))


def unwrap(data, key="conversation"):
    if isinstance(data, dict) and isinstance(data.get(key), dict):
        return data[key]
    return data if isinstance(data, dict) else {}


def conv_contact_id(conv_data):
    d = unwrap(conv_data)
    contact = d.get("contact")
    if isinstance(contact, dict) and contact.get("id"):
        return contact["id"]
    return d.get("contactId")


def item_ids(data):
    items = (data or {}).get("items", []) if isinstance(data, dict) else []
    return {i.get("id") for i in items if isinstance(i, dict)}


def race(calls):
    """Dispara as chamadas juntas, com barreira. Devolve Resp ou exceção por chamada."""
    barrier = threading.Barrier(len(calls))
    out = [None] * len(calls)

    def worker(i, fn):
        try:
            barrier.wait(TIMEOUT)
            out[i] = fn()
        except Exception as exc:  # erro de transporte conta como resultado observado
            out[i] = exc

    threads = [threading.Thread(target=worker, args=(i, fn)) for i, fn in enumerate(calls)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(TIMEOUT * 3)
    return out


def status_of(x):
    return x.status if isinstance(x, Resp) else f"erro:{type(x).__name__}"


def sorted_statuses(out):
    # Ordena como texto: o resultado pode misturar inteiros (HTTP) e erros de transporte.
    return sorted((status_of(x) for x in out), key=str)


def synth_phone(rng=None):
    """Celular sintético com DDD 00 (11 dígitos). Não é número real."""
    import random
    rng = rng or random
    return "00" + "9" + "".join(rng.choice("0123456789") for _ in range(8))


def synth_inbound(ctx, sess, body_text, **extra):
    queue_id = sess.queues[0]["id"]
    payload = {"queueId": queue_id, "body": body_text}
    payload.update(extra)
    return ctx["api"].call("POST", "/api/channels/simulated/inbound", token=sess.token, body=payload)


def new_contact_payload(ctx, label):
    return {"fullName": f"Contato Sintético {label} {ctx['run']}", "phone": synth_phone()}


# ---------------------------------------------------------------- fases

def phase_readiness(ctx):
    api = ctx["api"]
    expect("readiness.live_200", api.call("GET", "/api/health/live"), 200)
    want = ctx["args"].expect_ready
    r = api.call("GET", "/api/health/ready")
    if want == 200:
        ok = r.status == 200 and isinstance(r.data, dict) and r.data.get("status") == "ready" \
            and "schema" in r.data
        check("readiness.ready_200", ok, "status ready com schema",
              f"esperado 200 ready; obtido HTTP {r.status}")
    else:
        expect("readiness.ready_503", r, 503, "unavailable")


def phase_journey(ctx):
    api = ctx["api"]
    run = ctx["run"]
    # Login inválido, mensagem genérica guardada para comparação
    bad = api.call("POST", "/api/auth/login", body={
        "orgSlug": env("QA_ORG_SLUG") or "", "email": env("QA_AGENT_EMAIL") or "",
        "password": "senha-errada-" + run})
    expect("journey.login_invalido_401", bad, 401, "invalid_credentials")
    ctx["bad_msg"] = bad.message

    ag = open_session(ctx, "agent")
    if ag is None:
        skip("journey", "sem sessão do agente")
        return
    check("journey.cookie_httponly_samesite_path", ag.cookie_ok,
          "cookie com HttpOnly, SameSite=Strict, Path=/, Max-Age=28800 e sem Secure",
          "atributos do cookie de sessão diferentes do contrato")
    me = ag.me
    check("journey.org_saude", me.get("org", {}).get("orgType") == "saude",
          "organização do tipo saude", "orgType diferente de saude (Negócios não é escopo do MVP)")
    if not ag.simulated:
        skip("journey.fluxo", "SIMULATED_CHANNEL desligado no alvo: canal simulado indisponível")
        return
    if not ag.queues:
        skip("journey.fluxo", "agente sem fila no escopo")
        return
    t = ag.token

    r = synth_inbound(ctx, ag, SYNTH_MSG, newContact=new_contact_payload(ctx, "Jornada"))
    if not expect("journey.inbound_201", r, 201):
        return
    conv = r.data.get("conversationId")
    ctx["journey_conv"] = conv
    check("journey.inbound_contato_novo", r.data.get("reused") is False,
          "contato novo cria conversa", "contato novo marcado como reutilizado")

    r = api.call("GET", "/api/conversations?view=entrada", token=t)
    entrada = [i for i in (r.data or {}).get("items", []) if i.get("id") == conv]
    check("journey.entrada_mostra_fila", bool(entrada) and entrada[0].get("status") == "fila",
          "conversa na Entrada com status fila", "conversa ausente da Entrada ou fora de fila")

    expect("journey.responder_antes_do_aceite_409", api.call(
        "POST", f"/api/conversations/{conv}/messages", token=t, body={"body": SYNTH_MSG}),
        409, "conversation_not_available")

    r = api.call("POST", f"/api/conversations/{conv}/accept", token=t)
    if not expect("journey.aceite_200", r, 200):
        return
    st = unwrap(r.data).get("status")
    check("journey.aceite_em_atendimento", st == "em_atendimento",
          "status em_atendimento", f"status obtido diferente de em_atendimento")
    expect("journey.aceite_repetido_409", api.call(
        "POST", f"/api/conversations/{conv}/accept", token=t), 409, "conversation_not_available")

    r = api.call("GET", "/api/conversations?view=minhas", token=t)
    check("journey.aparece_em_minhas", conv in item_ids(r.data),
          "conversa em Minhas Conversas", "conversa ausente de Minhas Conversas após aceite")

    expect("journey.mensagem_201", api.call(
        "POST", f"/api/conversations/{conv}/messages", token=t, body={"body": SYNTH_MSG + " 2"}),
        201)

    r = api.call("GET", f"/api/conversations/{conv}", token=t)
    if expect("journey.detalhe_200", r, 200):
        d = unwrap(r.data)
        ctx["journey_contact"] = conv_contact_id(r.data)
        check("journey.detalhe_sem_requisicao", d.get("requisitionExists") is False,
              "sem requisição antes da gravação", "requisitionExists diferente de false antes da gravação")

    r = api.call("GET", f"/api/conversations/{conv}/requisition", token=t)
    check("journey.requisicao_inicial", r.status == 200 and (r.data or {}).get("exists") is False,
          "requisição ainda não existe", f"HTTP {r.status}, exists não é false")

    body1 = {"expectedVersion": None, "convenio": SYNTH_CONVENIO, "plano": SYNTH_PLANO,
             "items": [{"description": SYNTH_ITEM, "tussText": "00000000", "quantity": 1}]}
    r = api.call("PUT", f"/api/conversations/{conv}/requisition", token=t, body=body1)
    v1 = (r.data or {}).get("version") if r.status == 200 else None
    check("journey.requisicao_primeira_gravacao", v1 is not None,
          "versão inicial recebida", f"HTTP {r.status} sem versão")

    expect("journey.requisicao_versao_obsoleta_409", api.call(
        "PUT", f"/api/conversations/{conv}/requisition", token=t, body=body1),
        409, "version_conflict")

    if v1 is not None:
        # Tentativa de forjar validação: o servidor deve ignorar e manter nao_validado
        body2 = dict(body1, expectedVersion=v1,
                     items=[{"description": SYNTH_ITEM, "tussText": "00000000", "quantity": 2,
                             "validationStatus": "validado"}])
        r = api.call("PUT", f"/api/conversations/{conv}/requisition", token=t, body=body2)
        v2 = (r.data or {}).get("version") if r.status == 200 else None
        check("journey.requisicao_segunda_gravacao", isinstance(v2, int) and v2 > v1,
              "versão avançou", f"HTTP {r.status}; versão não avançou")
        r = api.call("GET", f"/api/conversations/{conv}/requisition", token=t)
        items = (r.data or {}).get("items", [])
        check("journey.validacao_nao_validado",
              bool(items) and all(i.get("validationStatus") == "nao_validado" for i in items),
              "todos os itens nao_validado (cliente não altera)",
              "item com validationStatus diferente de nao_validado")
        check("journey.requisicao_leitura_convenio", (r.data or {}).get("convenio") == SYNTH_CONVENIO,
              "convênio sintético gravado", "convênio não persistido na leitura")

    expect("journey.encerrar_sem_motivo_400", api.call(
        "POST", f"/api/conversations/{conv}/close", token=t, body={}), 400, "reason_required")

    rr = api.call("GET", "/api/close-reasons", token=t)
    reasons = (rr.data or {}).get("items", []) if rr.status == 200 else []
    if not reasons:
        skip("journey.encerrar_com_motivo", "nenhum motivo ativo cadastrado no seed")
    else:
        r = api.call("POST", f"/api/conversations/{conv}/close", token=t,
                     body={"reasonId": reasons[0]["id"]})
        if expect("journey.encerrar_200", r, 200):
            check("journey.encerrar_resposta_status", unwrap(r.data).get("status") == "encerrada",
                  "resposta do encerramento com status encerrada",
                  "resposta do encerramento sem status encerrada")
            # closedAt não vem na resposta do POST (formato observado); confere-se no detalhe, que o expõe.
            rd = api.call("GET", f"/api/conversations/{conv}", token=t)
            dd = unwrap(rd.data)
            check("journey.encerrada_com_data", rd.status == 200 and dd.get("status") == "encerrada"
                  and bool(dd.get("closedAt")) and bool(dd.get("closeReason") or dd.get("closeReasonId")),
                  "detalhe com status encerrada, closedAt e motivo",
                  f"HTTP {rd.status}; detalhe sem closedAt ou motivo após encerramento")
        expect("journey.mensagem_apos_encerrar_409", api.call(
            "POST", f"/api/conversations/{conv}/messages", token=t, body={"body": SYNTH_MSG}),
            409, "conversation_not_available")
        r = api.call("GET", "/api/conversations?view=encerrados", token=t)
        check("journey.aparece_em_encerrados", conv in item_ids(r.data),
              "conversa em Encerrados", "conversa ausente de Encerrados")

    r = api.call("GET", f"/api/conversations/{conv}/timeline", token=t)
    if expect("journey.timeline_200", r, 200):
        check("journey.timeline_sem_texto_de_item", SYNTH_ITEM not in r.text(),
              "timeline sem texto de item", "texto de item da requisição apareceu na timeline")

    if ctx.get("journey_contact"):
        r = api.call("GET", f"/api/contacts/{ctx['journey_contact']}/history", token=t)
        check("journey.historico_inclui_conversa", r.status == 200 and conv in item_ids(r.data),
              "histórico lista a conversa", f"HTTP {r.status}; conversa ausente do histórico")
    else:
        skip("journey.historico_inclui_conversa", "contact.id não encontrado no detalhe da conversa")

    r = api.call("POST", "/api/auth/logout", token=t)
    check("journey.logout_204", r.status == 204, "HTTP 204", f"esperado 204; obtido HTTP {r.status}")
    expect("journey.cookie_revogado_401", api.call("GET", "/api/me", token=t), 401, "unauthenticated")


def phase_defensive(ctx):
    api = ctx["api"]
    ag = open_session(ctx, "agent")
    if ag is None:
        skip("defensive", "sem sessão do agente")
        return
    t = ag.token
    fake = str(uuid.uuid4())
    path_msg = f"/api/conversations/{fake}/messages"

    expect("defensive.origem_externa_403", api.call(
        "POST", path_msg, token=t, body={"body": "verificação"},
        headers={"Origin": "https://origem-externa.invalid"}), 403, "origin_denied")
    expect("defensive.fetch_cross_site_403", api.call(
        "POST", path_msg, token=t, body={"body": "verificação"},
        headers={"Sec-Fetch-Site": "cross-site"}), 403, "origin_denied")
    expect("defensive.sem_json_415", api.call(
        "POST", path_msg, token=t, raw='{"body":"verificação"}', ctype="text/plain"),
        415, "unsupported_media_type")
    expect("defensive.controle_mesma_origem_nao_bloqueia", api.call(
        "POST", path_msg, token=t, body={"body": "verificação"}), 404, "not_found")

    # Login: mensagens genéricas iguais para senha/usuário/organização inexistentes
    org = env("QA_ORG_SLUG") or ""
    mail = env("QA_AGENT_EMAIL") or ""
    r_unknown = api.call("POST", "/api/auth/login", body={
        "orgSlug": org, "email": "inexistente.qa@example.invalid", "password": "x-" + ctx["run"]})
    r_org = api.call("POST", "/api/auth/login", body={
        "orgSlug": "org-inexistente-qa", "email": mail, "password": "x-" + ctx["run"]})
    same = r_unknown.status == 401 and r_org.status == 401 and r_unknown.code == r_org.code == "invalid_credentials"
    if ctx.get("bad_msg") is not None:
        same = same and r_unknown.message == r_org.message == ctx["bad_msg"]
    check("defensive.login_mensagem_generica", same,
          "mesma resposta para usuário e organização inexistentes",
          "respostas de login diferem entre usuário e organização inexistentes")

    # Escopo e dados sensíveis com a conta do agente (controle positivo)
    sens_phone = synth_phone()
    r = api.call("POST", "/api/contacts", token=t, body={
        "fullName": f"Contato Sintético Sensível {ctx['run']}", "phone": sens_phone,
        "cpf": SYNTH_CPF, "convenio": SYNTH_CONVENIO, "plano": SYNTH_PLANO})
    sens_id = None
    if expect("defensive.cadastro_sensivel_201", r, 201):
        sens_id = (r.data or {}).get("id") or ((r.data or {}).get("contact") or {}).get("id")
    if sens_id:
        r = api.call("GET", "/api/contacts/" + sens_id, token=t)
        check("defensive.agente_ve_cpf_com_permissao",
              r.status == 200 and SYNTH_CPF in re.sub(r"\D", "", r.text()),
              "agente com contact.sensitive.read vê o CPF sintético",
              f"HTTP {r.status}; CPF ausente para quem tem a permissão")
        r = api.call("POST", "/api/contacts/search", body={"by": "phone", "q": sens_phone}, token=t)
        check("defensive.busca_telefone_11_digitos",
              sens_id in item_ids(r.data), "telefone de 11 dígitos encontrado por by=phone",
              f"HTTP {r.status}; contato não encontrado por by=phone")
        r = api.call("POST", "/api/contacts/search", body={"by": "cpf", "q": SYNTH_CPF}, token=t)
        check("defensive.busca_cpf_com_permissao", sens_id in item_ids(r.data),
              "CPF encontrado por by=cpf com permissão", f"HTTP {r.status}; CPF não encontrado")
        expect("defensive.duplicidade_telefone_409", api.call(
            "POST", "/api/contacts", token=t, body={
                "fullName": f"Duplicado Sintético {ctx['run']}", "phone": sens_phone}),
            409, "duplicate_contact")
    expect("defensive.busca_nome_curta_400", api.call(
        "POST", "/api/contacts/search", body={"by": "name", "q": "Co"}, token=t), 400, "validation_error")

    # Consulta: sem contact.sensitive.read não vê CPF, convênio nem plano
    cs = open_session(ctx, "consulta")
    if cs is None:
        skip("defensive.sensivel_consulta", "conta de consulta não configurada")
    elif "contact.sensitive.read" in cs.perms:
        skip("defensive.sensivel_consulta", "conta de consulta tem contact.sensitive.read; teste não se aplica")
    elif not sens_id:
        skip("defensive.sensivel_consulta", "contato sensível não criado")
    else:
        r = api.call("GET", "/api/contacts/" + sens_id, token=cs.token)
        raw = r.text()
        hidden = (r.status == 200 and SYNTH_CPF not in re.sub(r"\D", "", raw)
                  and SYNTH_CONVENIO not in raw and SYNTH_PLANO not in raw)
        check("defensive.consulta_nao_ve_cpf_convenio_plano", hidden,
              "CPF, convênio e plano ausentes da resposta",
              f"HTTP {r.status}; dado sensível apareceu sem permissão")
        r = api.call("POST", "/api/contacts/search", body={"by": "cpf", "q": SYNTH_CPF}, token=cs.token)
        check("defensive.consulta_busca_cpf_vazia",
              r.status == 200 and (r.data or {}).get("items") == [],
              "busca por CPF sem permissão retorna lista vazia",
              f"HTTP {r.status}; busca por CPF retornou itens sem permissão")
        r = api.call("PATCH", "/api/contacts/" + sens_id, token=cs.token, body={"cpf": "22222222222"})
        check("defensive.consulta_nao_altera_cpf", r.status == 403 and r.code in ("forbidden", "sensitive_forbidden"),
              "escrita negada", f"esperado 403; obtido HTTP {r.status}")
        r = api.call("GET", "/api/contacts/" + sens_id, token=t)
        check("defensive.cpf_inalterado_apos_negacao", SYNTH_CPF in re.sub(r"\D", "", r.text()),
              "CPF original mantido", "CPF alterado apesar da negação")
        api.call("POST", "/api/auth/logout", token=cs.token)

    # Escopo por fila e canal: conversa de fixture numa fila que o segundo agente não tem
    fx = None
    if ag.simulated and ag.queues:
        r = synth_inbound(ctx, ag, SYNTH_MSG, newContact=new_contact_payload(ctx, "Escopo"))
        if r.status == 201:
            fx = r.data.get("conversationId")
    if fx is None:
        skip("defensive.escopo_fila", "fixture de conversa indisponível (SIMULATED_CHANNEL desligado?)")
    else:
        fx_contact = conv_contact_id(api.call("GET", f"/api/conversations/{fx}", token=t).data)
        na = open_session(ctx, "noaccess")
        if na is None:
            skip("defensive.escopo_fila", "conta sem acesso não configurada")
        else:
            expect("defensive.sem_escopo_detalhe_404", api.call(
                "GET", f"/api/conversations/{fx}", token=na.token), 404, "not_found")
            expect("defensive.sem_escopo_timeline_404", api.call(
                "GET", f"/api/conversations/{fx}/timeline", token=na.token), 404, "not_found")
            accept_expected = 404 if "conv.accept" in na.perms else 403
            r = api.call("POST", f"/api/conversations/{fx}/accept", token=na.token)
            check("defensive.sem_escopo_aceite_negado", r.status == accept_expected,
                  f"HTTP {accept_expected} (fora do escopo ou sem permissão)",
                  f"esperado {accept_expected}; obtido HTTP {r.status}")
            r = api.call("GET", "/api/conversations?view=entrada", token=na.token)
            check("defensive.sem_escopo_lista_sem_conversa", fx not in item_ids(r.data),
                  "conversa fora do escopo não aparece na Entrada", "conversa fora do escopo apareceu na lista")
            if fx_contact:
                r = api.call("GET", f"/api/contacts/{fx_contact}/history", token=na.token)
                check("defensive.sem_escopo_historico_sem_conversa",
                      r.status == 200 and fx not in item_ids(r.data),
                      "histórico não lista conversa fora do escopo",
                      f"HTTP {r.status}; conversa fora do escopo apareceu no histórico")
            if "contact.sensitive.read" not in na.perms and sens_id:
                r = api.call("GET", "/api/contacts/" + sens_id, token=na.token)
                check("defensive.sem_escopo_sem_cpf",
                      SYNTH_CPF not in re.sub(r"\D", "", r.text()),
                      "CPF ausente para conta sem permissão sensível",
                      "CPF apareceu para conta sem permissão sensível")
            api.call("POST", "/api/auth/logout", token=na.token)

    # Supervisão: vê conversas (queues.view_all) mas não tem dado clínico nem escrita
    sv = open_session(ctx, "supervisao")
    if sv is None:
        skip("defensive.supervisao", "conta de supervisão não configurada")
    else:
        check("defensive.supervisao_sem_sensivel", "contact.sensitive.read" not in sv.perms,
              "supervisão sem contact.sensitive.read", "supervisão com permissão clínica (verificar perfil)")
        check("defensive.supervisao_sem_escrita", "contact.write" not in sv.perms and "conv.accept" not in sv.perms,
              "supervisão sem escrita de contato nem aceite", "supervisão com permissão de escrita")
        if sens_id:
            r = api.call("GET", "/api/contacts/" + sens_id, token=sv.token)
            raw = r.text()
            hidden = (r.status == 200 and SYNTH_CPF not in re.sub(r"\D", "", raw)
                      and SYNTH_CONVENIO not in raw and SYNTH_PLANO not in raw)
            check("defensive.supervisao_nao_ve_cpf_convenio_plano", hidden,
                  "CPF, convênio e plano ausentes para supervisão",
                  f"HTTP {r.status}; dado clínico apareceu sem permissão")
            r = api.call("POST", "/api/contacts/search", body={"by": "cpf", "q": SYNTH_CPF}, token=sv.token)
            check("defensive.supervisao_busca_cpf_vazia", r.status == 200 and (r.data or {}).get("items") == [],
                  "busca por CPF vazia para supervisão", f"HTTP {r.status}; busca por CPF retornou itens")
            expect("defensive.supervisao_patch_negado", api.call(
                "PATCH", "/api/contacts/" + sens_id, token=sv.token, body={"fullName": "Nome Sintético Outro"}), 403)
        if ctx.get("journey_conv"):
            r = api.call("GET", f"/api/conversations/{ctx['journey_conv']}/requisition", token=sv.token)
            d = r.data or {}
            check("defensive.supervisao_requisicao_oculta",
                  r.status == 200 and d.get("sensitiveHidden") is True and not d.get("items"),
                  "requisição com sensitiveHidden e sem itens",
                  f"HTTP {r.status}; requisição sem ocultação para supervisão")
        if fx:
            expect("defensive.supervisao_aceite_403", api.call(
                "POST", f"/api/conversations/{fx}/accept", token=sv.token), 403, "forbidden")
        api.call("POST", "/api/auth/logout", token=sv.token)

    # ORG-B: isolamento entre organizações (fixture de teste)
    ob = open_session(ctx, "orgb")
    if ob is None:
        skip("defensive.isolamento_org_b", "ORG-B não configurada (fixture de isolamento)")
    else:
        if fx:
            r_a = api.call("GET", f"/api/conversations/{fx}", token=ob.token)
            r_rand = api.call("GET", f"/api/conversations/{uuid.uuid4()}", token=ob.token)
            check("defensive.isolamento_conversa_404",
                  r_a.status == 404 and r_a.code == "not_found",
                  "conversa da organização A inexistente para a B",
                  f"esperado 404; obtido HTTP {r_a.status}")
            check("defensive.isolamento_sem_revelar_existencia",
                  r_a.status == r_rand.status and r_a.code == r_rand.code and r_a.message == r_rand.message,
                  "resposta idêntica a ID inexistente", "resposta difere de ID inexistente (vazamento)")
        if sens_id:
            expect("defensive.isolamento_contato_404", api.call(
                "GET", "/api/contacts/" + sens_id, token=ob.token), 404, "not_found")
            expect("defensive.isolamento_escrita_404", api.call(
                "PATCH", "/api/contacts/" + sens_id, token=ob.token, body={"fullName": "Nome Sintético Outro"}), 404, "not_found")
            r = api.call("POST", "/api/contacts/search", body={
                "by": "name", "q": f"Contato Sintético Sensível {ctx['run']}"}, token=ob.token)
            check("defensive.isolamento_busca_sem_dado_a", sens_id not in item_ids(r.data),
                  "busca da B não traz contato da A", "busca da B trouxe contato da organização A")
        api.call("POST", "/api/auth/logout", token=ob.token)
    api.call("POST", "/api/auth/logout", token=ag.token)


def phase_concurrency(ctx):
    api = ctx["api"]
    ag = open_session(ctx, "agent")
    if ag is None or not ag.simulated or not ag.queues:
        skip("concurrency", "sem sessão do agente ou sem canal simulado")
        return
    t = ag.token

    # C1: dois aceites simultâneos da mesma conversa
    r = synth_inbound(ctx, ag, SYNTH_MSG, newContact=new_contact_payload(ctx, "Corrida"))
    if r.status != 201:
        skip("concurrency.aceite_simultaneo", "inbound de fixture falhou")
        return
    conv = r.data["conversationId"]
    acc = lambda: api.call("POST", f"/api/conversations/{conv}/accept", token=t)  # noqa: E731
    out = race([acc, acc])
    statuses = sorted_statuses(out)
    check("concurrency.aceite_simultaneo_200_409", statuses == [200, 409],
          "um 200 e um 409", f"statuses observados: {statuses}")
    winner = next((x for x in out if isinstance(x, Resp) and x.status == 200), None)
    if winner is None:
        skip("concurrency.primeira_gravacao_simultanea", "nenhum aceite venceu; etapa dependente")
        return

    # C2: dois inbounds simultâneos do mesmo contato devem gerar uma só conversa aberta
    cr = api.call("POST", "/api/contacts", token=t, body={
        "fullName": f"Contato Sintético Concorrência {ctx['run']}", "phone": synth_phone()})
    cid = (cr.data or {}).get("id") if cr.status == 201 else None
    if cid:
        inb = lambda: synth_inbound(ctx, ag, SYNTH_MSG, contactId=cid)  # noqa: E731
        out2 = race([inb, inb])
        ids = {x.data.get("conversationId") for x in out2 if isinstance(x, Resp) and x.status == 201}
        check("concurrency.inbound_mesmo_contato_uma_conversa",
              sorted_statuses(out2) == [201, 201] and len(ids) == 1,
              "dois 201 com uma só conversa", f"statuses {[status_of(x) for x in out2]}, conversas distintas: {len(ids)}")
    else:
        skip("concurrency.inbound_mesmo_contato_uma_conversa", "contato de teste não criado")

    # C3: duas primeiras gravações da requisição
    def put_body(expected):
        return {"expectedVersion": expected, "convenio": SYNTH_CONVENIO, "plano": SYNTH_PLANO,
                "items": [{"description": SYNTH_ITEM, "tussText": "00000000", "quantity": 1}]}
    put_first = lambda: api.call("PUT", f"/api/conversations/{conv}/requisition", token=t,  # noqa: E731
                                 body=put_body(None))
    out3 = race([put_first, put_first])
    st3 = sorted_statuses(out3)
    check("concurrency.primeira_gravacao_200_409", st3 == [200, 409],
          "uma gravação 200 e uma 409", f"statuses observados: {st3}")
    loser_codes = [x.code for x in out3 if isinstance(x, Resp) and x.status == 409]
    check("concurrency.primeira_gravacao_codigo", loser_codes == ["version_conflict"],
          "409 version_conflict", f"código obtido no 409: {loser_codes}")
    r = api.call("GET", f"/api/conversations/{conv}/requisition", token=t)
    v = (r.data or {}).get("version") if r.status == 200 else None
    check("concurrency.primeira_gravacao_uma_versao", v == 1,
          "versão 1 e uma só requisição", f"versão lida: {v}")

    # C4: duas gravações com a mesma versão atual
    if v is not None:
        put_same = lambda: api.call("PUT", f"/api/conversations/{conv}/requisition", token=t,  # noqa: E731
                                    body=put_body(v))
        out4 = race([put_same, put_same])
        st4 = sorted_statuses(out4)
        check("concurrency.mesma_versao_200_409", st4 == [200, 409],
              "uma gravação 200 e uma 409", f"statuses observados: {st4}")
    api.call("POST", "/api/auth/logout", token=t)


def phase_lockout(ctx):
    api = ctx["api"]
    org = env("QA_ORG_SLUG") or ""
    mail = f"lockout.{ctx['run']}@example.invalid"
    statuses = []
    for _ in range(5):
        r = api.call("POST", "/api/auth/login", body={"orgSlug": org, "email": mail, "password": "x-" + ctx["run"]})
        statuses.append(r.status)
    check("lockout.cinco_falhas_401", statuses == [401] * 5,
          "cinco 401 invalid_credentials", f"statuses: {statuses}")
    expect("lockout.sexta_tentativa_429", api.call(
        "POST", "/api/auth/login", body={"orgSlug": org, "email": mail, "password": "x-" + ctx["run"]}),
        429, "too_many_attempts")


def _state_path(ctx):
    raw = ctx["args"].state_file
    if not raw:
        raise SystemExit("erro: --state-file é obrigatório nas fases de persistência.")
    p = Path(raw).expanduser().resolve()
    if REPO_ROOT == p or REPO_ROOT in p.parents:
        raise SystemExit("erro: o arquivo de estado não pode ficar dentro do repositório.")
    return p


def phase_persistence_write(ctx):
    api = ctx["api"]
    ag = open_session(ctx, "agent")
    if ag is None or not ag.simulated or not ag.queues:
        skip("persistence.write", "sem sessão do agente ou sem canal simulado")
        return
    t = ag.token
    r = api.call("POST", "/api/contacts", token=t, body={
        "fullName": f"Contato Sintético Persistência {ctx['run']}", "phone": synth_phone(),
        "cpf": SYNTH_CPF, "convenio": SYNTH_CONVENIO, "plano": SYNTH_PLANO})
    if not expect("persistence.contato_201", r, 201):
        return
    cid = (r.data or {}).get("id")
    name = f"Contato Sintético Persistência {ctx['run']}"
    r = synth_inbound(ctx, ag, SYNTH_MSG, contactId=cid)
    if not expect("persistence.inbound_201", r, 201):
        return
    conv = r.data["conversationId"]
    api.call("POST", f"/api/conversations/{conv}/accept", token=t)
    r = api.call("PUT", f"/api/conversations/{conv}/requisition", token=t, body={
        "expectedVersion": None, "convenio": SYNTH_CONVENIO, "plano": SYNTH_PLANO,
        "items": [{"description": SYNTH_ITEM, "tussText": "00000000", "quantity": 1}]})
    ver = (r.data or {}).get("version") if r.status == 200 else None
    rr = api.call("GET", "/api/close-reasons", token=t)
    reasons = (rr.data or {}).get("items", []) if rr.status == 200 else []
    if reasons:
        api.call("POST", f"/api/conversations/{conv}/close", token=t, body={"reasonId": reasons[0]["id"]})
    if not (cid and ver is not None):
        check("persistence.dados_gravados", False, "", "contato ou requisição não gravados")
        return
    state = {"run": ctx["run"], "contactId": cid, "contactName": name,
             "conversationId": conv, "requisitionVersion": ver}
    path = _state_path(ctx)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(state, fh, ensure_ascii=False)
    check("persistence.estado_gravado", True,
          f"IDs gravados em {path} (fora do repositório)", "")
    api.call("POST", "/api/auth/logout", token=t)


def phase_persistence_check(ctx):
    path = _state_path(ctx)
    if not path.exists():
        check("persistence.estado_existe", False, "", "arquivo de estado ausente; rode persistence-write antes")
        return
    state = json.loads(path.read_text(encoding="utf-8"))
    api = ctx["api"]
    ag = open_session(ctx, "agent")
    if ag is None:
        skip("persistence.check", "sem sessão do agente")
        return
    t = ag.token
    r = api.call("GET", "/api/contacts/" + state["contactId"], token=t)
    check("persistence.contato_persiste", r.status == 200 and (r.data or {}).get("fullName") == state["contactName"],
          "contato criado antes do reinício continua acessível", f"HTTP {r.status} ou nome diferente")
    r = api.call("GET", f"/api/conversations/{state['conversationId']}", token=t)
    check("persistence.conversa_encerrada_persiste",
          r.status == 200 and unwrap(r.data).get("status") == "encerrada",
          "conversa encerrada continua encerrada", f"HTTP {r.status} ou status diferente")
    r = api.call("GET", f"/api/conversations/{state['conversationId']}/requisition", token=t)
    check("persistence.requisicao_versao_persiste",
          r.status == 200 and (r.data or {}).get("version") == state["requisitionVersion"],
          "versão da requisição preservada", f"HTTP {r.status} ou versão diferente")
    api.call("POST", "/api/auth/logout", token=t)


PHASES = {
    "readiness": phase_readiness,
    "journey": phase_journey,
    "defensive": phase_defensive,
    "concurrency": phase_concurrency,
    "lockout": phase_lockout,
    "persistence-write": phase_persistence_write,
    "persistence-check": phase_persistence_check,
}


def main(argv=None):
    p = argparse.ArgumentParser(description="Verificador independente do MVP local DoctorSale.")
    p.add_argument("--base", default=DEFAULT_BASE, help="base loopback (padrão: %(default)s)")
    p.add_argument("--phases", default="readiness,journey,defensive,concurrency",
                   help="fases separadas por vírgula: " + ", ".join(PHASES))
    p.add_argument("--expect-ready", type=int, choices=[200, 503], default=200,
                   help="resposta esperada de /api/health/ready")
    p.add_argument("--state-file", help="arquivo de IDs para persistence-*, fora do repositório")
    p.add_argument("--report", help="relatório JSON sem segredos")
    p.add_argument("--strict", action="store_true", help="SKIP passa a contar como falha de saída")
    args = p.parse_args(argv)

    phases = [x.strip() for x in args.phases.split(",") if x.strip()]
    unknown = [x for x in phases if x not in PHASES]
    if unknown:
        print("erro: fase desconhecida: " + ", ".join(unknown), file=sys.stderr)
        return 2

    global SYNTH_CPF
    # CPF sintético por execução: o servidor também checa duplicidade de CPF (CTT-06).
    # Começa com 9 e não tem dígitos verificadores válidos por desenho.
    import random as _random
    SYNTH_CPF = "9" + "".join(_random.choice("0123456789") for _ in range(10))

    base = loopback_base(args.base)
    origin = f"{base.scheme}://{base.netloc}"
    ctx = {"api": Api(base, origin), "run": uuid.uuid4().hex[:8], "args": args}
    print(f"Base loopback: {origin}  ·  execução {ctx['run']}  ·  fases: {', '.join(phases)}")

    for name in phases:
        print(f"\n== {name}")
        PHASES[name](ctx)

    counts = {s: sum(1 for r in RESULTS if r["status"] == s) for s in ("PASS", "FAIL", "SKIP")}
    print(f"\nResumo: PASS={counts['PASS']}  FAIL={counts['FAIL']}  SKIP={counts['SKIP']}")
    if args.report:
        Path(args.report).write_text(json.dumps({"run": ctx["run"], "base": origin,
                                                 "phases": phases, "results": RESULTS,
                                                 "summary": counts}, ensure_ascii=False, indent=2),
                                     encoding="utf-8")
    if counts["FAIL"]:
        return 1
    if args.strict and counts["SKIP"]:
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
