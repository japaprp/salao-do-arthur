import { neonConfig } from '@neondatabase/serverless';
import { PrismaNeon } from '@prisma/adapter-neon';
import { PrismaPg } from '@prisma/adapter-pg';
import { HttpsProxyAgent } from 'https-proxy-agent';
import WebSocket from 'ws';
import { assertPostgresQaTarget } from './postgres-qa-target';

export function postgresQaAdapter(env: NodeJS.ProcessEnv) {
  assertPostgresQaTarget(env);
  const url = new URL(env.DATABASE_URL!);
  if (url.hostname === '127.0.0.1') {
    return new PrismaPg({ connectionString: url.toString(), max: 4, connectionTimeoutMillis: 8_000 });
  }

  if (env.NODE_ENV === 'test' && env.ARTHUR_QA_DIRECT_TCP === '1') {
    const connection = new URL(url);
    connection.search = '';
    return new PrismaPg({
      connectionString: connection.toString(),
      ssl: { rejectUnauthorized: true },
      max: 4,
      connectionTimeoutMillis: 8_000,
      idleTimeoutMillis: 8_000,
    });
  }

  // Neon uses encrypted WebSockets for interactive Prisma transactions.
  // If the test runner provides an approved HTTPS proxy, use its normal route.
  const proxy = env.HTTPS_PROXY || env.https_proxy;
  const agent = proxy ? new HttpsProxyAgent(proxy) : undefined;
  neonConfig.useSecureWebSocket = true;
  neonConfig.pipelineConnect = false;
  neonConfig.webSocketConstructor = class extends WebSocket {
    constructor(address: string) {
      super(address, { agent, handshakeTimeout: 10_000 });
    }
  };

  return new PrismaNeon({
    connectionString: url.toString(),
    max: 4,
    connectionTimeoutMillis: 14_000,
    idleTimeoutMillis: 8_000,
  });
}
