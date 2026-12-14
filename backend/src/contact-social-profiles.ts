const SOCIAL_PROFILE_HOSTS = {
  whatsapp: new Set(['wa.me', 'api.whatsapp.com']),
  linkedin: new Set(['linkedin.com', 'www.linkedin.com']),
  facebook: new Set(['facebook.com', 'www.facebook.com', 'fb.me']),
  instagram: new Set(['instagram.com', 'www.instagram.com']),
  telegram: new Set(['t.me', 'telegram.me']),
  tiktok: new Set(['tiktok.com', 'www.tiktok.com']),
} as const;

export type SocialProfileKey = keyof typeof SOCIAL_PROFILE_HOSTS;
export type ContactSocialProfiles = Partial<Record<SocialProfileKey, string | null>>;

/** Accepts only explicit HTTPS profile URLs for the named network; never infers channel activation. */
export function parseContactSocialProfiles(body: Record<string, unknown>): ContactSocialProfiles {
  const result: ContactSocialProfiles = {};
  for (const key of Object.keys(SOCIAL_PROFILE_HOSTS) as SocialProfileKey[]) {
    if (!Object.hasOwn(body, key)) continue;
    const input = body[key];
    if (input === null || input === '') {
      result[key] = null;
      continue;
    }
    if (typeof input !== 'string' || input.trim().length > 254 || input.trim().length === 0) {
      throw new Error(`Link ${key} inválido`);
    }
    let url: URL;
    try { url = new URL(input.trim()); } catch { throw new Error(`Link ${key} inválido`); }
    if (url.protocol !== 'https:' || !SOCIAL_PROFILE_HOSTS[key].has(url.hostname.toLowerCase())
        || !url.pathname || url.pathname === '/' || url.username || url.password || url.search || url.hash) {
      throw new Error(`Link ${key} inválido`);
    }
    result[key] = url.toString();
  }
  return result;
}
