#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Autoverificação do verificador, sem rede e sem aplicação.

Executar: python3 -I -m unittest discover -s tests/qa-independent -p "test_*.py" -v
Não contata nenhum host. Testa só as funções puras e as barreiras de segurança.
"""

import importlib.util
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location("verify_mvp_local", HERE / "verify_mvp_local.py")
V = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(V)


class LoopbackGuard(unittest.TestCase):
    def test_aceita_loopback_ipv4(self):
        u = V.loopback_base("http://127.0.0.1:18080")
        self.assertEqual(u.hostname, "127.0.0.1")
        self.assertEqual(u.port, 18080)

    def test_aceita_loopback_ipv6(self):
        u = V.loopback_base("http://[::1]:18080")
        self.assertEqual(u.hostname, "::1")

    def test_recusa_https(self):
        with self.assertRaises(SystemExit):
            V.loopback_base("https://127.0.0.1:18080")

    def test_recusa_rede_privada(self):
        with self.assertRaises(SystemExit):
            V.loopback_base("http://192.168.0.10:18080")

    def test_recusa_todas_as_interfaces(self):
        with self.assertRaises(SystemExit):
            V.loopback_base("http://0.0.0.0:18080")

    def test_recusa_nome_dns_sem_consulta(self):
        # Nome que não é localhost é recusado antes de qualquer resolução DNS.
        with self.assertRaises(SystemExit):
            V.loopback_base("http://exemplo.invalid:18080")

    def test_recusa_caminho_na_base(self):
        with self.assertRaises(SystemExit):
            V.loopback_base("http://127.0.0.1:18080/api")


class Parsing(unittest.TestCase):
    def test_cookie_com_atributos_do_contrato(self):
        cookie = "ds_session=abc123; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800"
        resp = V.Resp(200, b"", [cookie])
        self.assertTrue(V.cookie_flags_ok(resp))
        self.assertEqual(V.token_from(resp), "abc123")

    def test_cookie_sem_httponly_reprova(self):
        resp = V.Resp(200, b"", ["ds_session=abc; Path=/; SameSite=Strict; Max-Age=28800"])
        self.assertFalse(V.cookie_flags_ok(resp))

    def test_cookie_com_secure_reprova_em_http_local(self):
        resp = V.Resp(200, b"", ["ds_session=abc; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800; Secure"])
        self.assertFalse(V.cookie_flags_ok(resp))

    def test_erro_do_contrato(self):
        resp = V.Resp(409, b'{"error":{"code":"version_conflict","message":"x"}}', [])
        self.assertEqual(resp.code, "version_conflict")
        self.assertEqual(resp.message, "x")

    def test_corpo_nao_json(self):
        resp = V.Resp(503, b"<html>", [])
        self.assertIsNone(resp.data)
        self.assertIsNone(resp.code)

    def test_unwrap_aceita_objeto_ou_envelope(self):
        self.assertEqual(V.unwrap({"conversation": {"status": "fila"}})["status"], "fila")
        self.assertEqual(V.unwrap({"status": "fila"})["status"], "fila")

    def test_item_ids(self):
        self.assertEqual(V.item_ids({"items": [{"id": "a"}, {"id": "b"}]}), {"a", "b"})
        self.assertEqual(V.item_ids(None), set())


class Synthetic(unittest.TestCase):
    def test_telefone_sintetico_com_ddd_00_e_11_digitos(self):
        for _ in range(50):
            p = V.synth_phone()
            self.assertEqual(len(p), 11)
            self.assertTrue(p.startswith("009"))
            self.assertTrue(p.isdigit())

    def test_cpf_sintetico_tem_formato_de_onze_digitos(self):
        self.assertEqual(len(V.SYNTH_CPF), 11)
        self.assertTrue(V.SYNTH_CPF.isdigit())


class Race(unittest.TestCase):
    def test_barreira_executa_todas_as_chamadas(self):
        calls = [lambda i=i: V.Resp(200 if i == 0 else 409, b"", []) for i in range(2)]
        out = V.race(calls)
        self.assertEqual(V.sorted_statuses(out), [200, 409])

    def test_excecao_vira_resultado_observado(self):
        def boom():
            raise OSError("falha de transporte simulada")
        out = V.race([boom, lambda: V.Resp(201, b"", [])])
        self.assertEqual(V.sorted_statuses(out), [201, "erro:OSError"])


class CliGuards(unittest.TestCase):
    def test_fase_desconhecida_sai_com_2_sem_rede(self):
        self.assertEqual(V.main(["--phases", "inexistente"]), 2)

    def test_base_nao_loopback_nao_chega_a_rede(self):
        with self.assertRaises(SystemExit):
            V.main(["--base", "http://203.0.113.10:18080", "--phases", "readiness"])

    def test_estado_dentro_do_repositorio_e_recusado(self):
        ctx = {"args": type("A", (), {"state_file": str(V.REPO_ROOT / "estado.json")})()}
        with self.assertRaises(SystemExit):
            V._state_path(ctx)


if __name__ == "__main__":
    unittest.main()
