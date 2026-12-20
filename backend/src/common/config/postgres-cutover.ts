import { PrismaPg } from '@prisma/adapter-pg';
import type { RequestHandler } from 'express';

export const releaseId = 'arthur-pg-20261220-v1';
export type Scope = 'rehearsal' | 'live';

export function cutoverScope(env: NodeJS.ProcessEnv): Scope | undefined {
  const value = env.ARTHUR_POSTGRES_CUTOVER;
  if (!value) return undefined;
  if ((value !== 'rehearsal' && value !== 'live') || env.NODE_ENV !== 'production') {
    throw new Error('Escopo PostgreSQL inválido para o corte.');
  }
  return value;
}

export function cutoverConnection(env: NodeJS.ProcessEnv, scope: Scope): string {
  const hostname = env.ARTHUR_POSTGRES_EXPECTED_HOST;
  const database = env.ARTHUR_POSTGRES_EXPECTED_DATABASE;
  if (!hostname || !/^ep-[a-z0-9-]+\.c-[0-9]+\.sa-east-1\.aws\.neon\.tech$/.test(hostname) ||
      hostname.includes('-pooler.') || !database || !/^[a-z][a-z0-9_]+$/.test(database)) {
    throw new Error('Destino privado de corte não configurado.');
  }
  let url: URL;
  // Preserve Render's original MySQL DATABASE_URL for a pre-write rollback.
  const runtimeUrl = scope === 'live' ? env.ARTHUR_POSTGRES_URL : (env.ARTHUR_POSTGRES_URL || env.DATABASE_URL);
  try { url = new URL(runtimeUrl ?? ''); }
  catch { throw new Error('Destino PostgreSQL inválido.'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      url.hostname !== hostname || url.pathname !== '/' + database ||
      !['', '5432'].includes(url.port) || !url.username || !url.password || url.hash) {
    throw new Error('Destino PostgreSQL fora do escopo.');
  }
  if (scope === 'live' && decodeURIComponent(url.username) !== 'arthur_app_cutover') {
    throw new Error('A produção exige a conta do aplicativo com acesso limitado.');
  }
  // pg query options can replace the explicit TLS policies; never trust them.
  url.search = '';
  return url.toString();
}

export function validateCutoverStartup(env: NodeJS.ProcessEnv): Scope | undefined {
  const scope = cutoverScope(env);
  if (!scope) return;
  cutoverConnection(env, scope);
  if (scope === 'rehearsal' && [
    'FIREBASE_SERVICE_ACCOUNT_JSON', 'GOOGLE_APPLICATION_CREDENTIALS',
    'MERCADO_PAGO_ACCESS_TOKEN', 'MERCADO_PAGO_WEBHOOK_SECRET', 'MERCADO_PAGO_WEBHOOK_URL',
  ].some(key => env[key]?.trim())) {
    throw new Error('Ensaio não pode enviar notificações nem operar pagamentos externos.');
  }
  return scope;
}

export function cutoverAdapter(env: NodeJS.ProcessEnv, scope: Scope) {
  return new PrismaPg({
    connectionString: cutoverConnection(env, scope),
    ssl: { rejectUnauthorized: true },
    max: 4, connectionTimeoutMillis: 8_000, idleTimeoutMillis: 8_000,
    statement_timeout: 20_000, query_timeout: 22_000,
  });
}

export function cutoverGate(readActive: () => Promise<boolean>): RequestHandler {
  return async (request,response,next) => {
    const health = (request.method === 'GET' || request.method === 'HEAD') &&
      ['/api/health','/api/health/ready'].includes(request.path);
    if (health) { next(); return; }
    let active = false;
    try { active = await readActive(); } catch { /* fail closed, no error disclosure */ }
    if (!active) {
      response.set('Cache-Control','no-store').set('Retry-After','60').status(503)
        .json({ statusCode: 503, message: 'Manutenção temporária. Tente novamente em instantes.' });
      return;
    }
    next();
  };
}
