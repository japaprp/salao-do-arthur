type QaEnv = Record<string, string | undefined>;

// This candidate is deliberately incapable of starting as production.
export function assertPostgresQaTarget(env: QaEnv): void {
  if (env.NODE_ENV === 'production' || env.ARTHUR_POSTGRES_QA !== '1') {
    throw new Error('Esta versão do Arthur só pode rodar em homologação PostgreSQL.');
  }

  const externalConfig = [
    'FIREBASE_SERVICE_ACCOUNT_JSON',
    'GOOGLE_APPLICATION_CREDENTIALS',
    'MERCADO_PAGO_ACCESS_TOKEN',
    'MERCADO_PAGO_WEBHOOK_SECRET',
    'MERCADO_PAGO_WEBHOOK_URL',
  ];
  if (externalConfig.some(key => env[key]?.trim())) {
    throw new Error('Homologação PostgreSQL exige notificações e pagamentos externos desativados.');
  }

  let url: URL;
  try {
    url = new URL(env.DATABASE_URL ?? '');
  } catch {
    throw new Error('Endereço PostgreSQL de homologação ausente ou inválido.');
  }

  const protocolOk = ['postgres:', 'postgresql:'].includes(url.protocol);
  const keys = [...url.searchParams.keys()];
  const optionsOk = new Set(keys).size === keys.length &&
    keys.every(key => ['schema', 'sslmode', 'sslaccept', 'connection_limit'].includes(key)) &&
    (url.searchParams.get('schema') ?? 'public') === 'public';

  const qaHost = 'ep-bold-sea-b62675to.c-2.sa-east-1.aws.neon.tech';
  const hostedQa = [qaHost, qaHost.replace('.c-2.', '-pooler.c-2.')].includes(url.hostname) &&
    (url.port === '' || url.port === '5432') &&
    url.pathname === '/arthur_ficticio' &&
    url.searchParams.get('sslmode') === 'require' &&
    url.searchParams.get('sslaccept') === 'strict';
  // Only an isolated loopback database with the fixed test-only name is permitted for E2E.
  const localQa = env.NODE_ENV === 'test' &&
    url.hostname === '127.0.0.1' &&
    url.port === '55432' &&
    url.pathname === '/arthur_postgres_disposable_qa' &&
    url.searchParams.get('sslmode') === 'disable' &&
    (env.HOST ?? '127.0.0.1') === '127.0.0.1';

  if (!protocolOk || !optionsOk || (!hostedQa && !localQa)) {
    throw new Error('Destino não corresponde ao PostgreSQL de homologação do Arthur.');
  }
}
