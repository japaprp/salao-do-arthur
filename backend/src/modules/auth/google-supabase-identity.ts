import { NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';

const project = 'https://ubwpolbibgndwljkpqjk.supabase.co';
type SupabaseUser = { id?: unknown; email_confirmed_at?: unknown; identities?: { provider?: unknown }[]; };

export function googleQaIsEnabled(env: NodeJS.ProcessEnv): boolean {
  return env.ARTHUR_GOOGLE_QA === '1' && env.ARTHUR_POSTGRES_QA === '1' &&
    env.NODE_ENV !== 'production' && !env.ARTHUR_POSTGRES_CUTOVER;
}

export async function verifyGoogleQaIdentity(
  token: string,
  env: NodeJS.ProcessEnv = process.env,
  request: typeof fetch = fetch,
): Promise<string> {
  if (!googleQaIsEnabled(env)) throw new NotFoundException();
  const key = env.ARTHUR_GOOGLE_QA_PUBLISHABLE_KEY;
  if (!key?.startsWith('sb_publishable_')) {
    throw new ServiceUnavailableException('Login Google temporariamente indisponível.');
  }
  const unauthorized = () => new UnauthorizedException('Não foi possível confirmar sua conta Google.');
  if (typeof token !== 'string' || token.length > 8192 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) {
    throw unauthorized();
  }

  // Trust the project's Auth API to validate the token; never trust client-provided email,
  // metadata, identity, role, or the JWT payload alone.
  let response: Response;
  try {
    response = await request(project + '/auth/v1/user', {
      headers: { apikey: key, Authorization: `Bearer ${token}` },
      redirect: 'error', signal: AbortSignal.timeout(6000),
    });
  } catch {
    throw new ServiceUnavailableException('Login Google temporariamente indisponível.');
  }
  if ([400, 401, 403].includes(response.status)) throw unauthorized();
  if (!response.ok) throw new ServiceUnavailableException('Login Google temporariamente indisponível.');

  try {
    const user = await response.json() as SupabaseUser;
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    const now = Math.floor(Date.now()/1000);
    if (typeof user.id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(user.id) ||
        typeof user.email_confirmed_at !== 'string' || !user.email_confirmed_at ||
        !Array.isArray(user.identities) || user.identities.length !== 1 || user.identities[0].provider !== 'google' ||
        claims.iss !== project + '/auth/v1' || claims.aud !== 'authenticated' || claims.sub !== user.id ||
        typeof claims.exp !== 'number' || claims.exp <= now ||
        !Array.isArray(claims.amr) ||
        !claims.amr.some((m: {method?: string; timestamp?: number}) =>
          m?.method === 'oauth' && typeof m.timestamp === 'number' && m.timestamp <= now + 60 && m.timestamp >= now - 600
        )) {
      throw unauthorized();
    }
    return user.id;
  } catch {
    throw unauthorized();
  }
}
