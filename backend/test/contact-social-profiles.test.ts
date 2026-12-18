import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseContactSocialProfiles } from '../src/contact-social-profiles.ts';

test('aceita links HTTPS dos domínios oficiais e permite limpar links', () => {
  assert.deepEqual(parseContactSocialProfiles({
    whatsapp: 'https://wa.me/5511999999999',
    linkedin: 'https://www.linkedin.com/in/perfil-sintetico',
    facebook: 'https://fb.me/perfil-sintetico',
    instagram: 'https://instagram.com/perfil_sintetico',
    telegram: 'https://t.me/perfil_sintetico',
    tiktok: 'https://www.tiktok.com/@perfil_sintetico',
  }), {
    whatsapp: 'https://wa.me/5511999999999',
    linkedin: 'https://www.linkedin.com/in/perfil-sintetico',
    facebook: 'https://fb.me/perfil-sintetico',
    instagram: 'https://instagram.com/perfil_sintetico',
    telegram: 'https://t.me/perfil_sintetico',
    tiktok: 'https://www.tiktok.com/@perfil_sintetico',
  });
  assert.deepEqual(parseContactSocialProfiles({ instagram: null, telegram: '' }), { instagram: null, telegram: null });
});

test('recusa protocolo, host, credenciais e parâmetros de rastreamento fora do permitido', () => {
  const invalid = [
    { instagram: 'http://instagram.com/perfil' },
    { instagram: 'https://instagram.com.evil.example/perfil' },
    { linkedin: 'https://usuario:senha@linkedin.com/in/perfil' },
    { telegram: 'https://t.me/perfil?utm_source=synthetic' },
    { facebook: 'https://facebook.com/perfil#fragmento' },
    { whatsapp: 'https://wa.me/' },
    { tiktok: 42 },
  ];
  for (const body of invalid) assert.throws(() => parseContactSocialProfiles(body), /Link .* inválido/);
});
