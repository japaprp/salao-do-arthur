import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

import { cutoverAdapter, cutoverScope, releaseId } from '../common/config/postgres-cutover';
import { postgresQaAdapter } from '../common/config/postgres-qa-adapter';

export type TenantPrismaClient = Prisma.TransactionClient;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    const scope = cutoverScope(process.env);
    super({
      adapter: scope ? cutoverAdapter(process.env, scope) : postgresQaAdapter(process.env),
      // A fresh hosted WebSocket may take longer to open than the 2s default.
      // Use bounded waits without retrying any write.
      transactionOptions: { maxWait: 12_000, timeout: 20_000 },
    });
  }

  async onModuleInit() {
    await withTimeout(
      this.$connect(),
      Number(process.env.PRISMA_CONNECT_TIMEOUT_MS ?? 15000),
      'Timeout ao conectar no banco via Prisma.',
    );
  }

  async cutoverState(): Promise<boolean> {
    const scope = cutoverScope(process.env);
    if (!scope) throw new Error('Escopo de corte ausente.');
    const rows = await this.$queryRaw<Array<{ active: boolean }>>`
      SELECT active FROM arthur_release.control WHERE release_id = ${releaseId} AND scope = ${scope}
    `;
    if (rows.length !== 1 || typeof rows[0].active !== 'boolean') {
      throw new Error('Controle de corte não confirmado.');
    }
    return rows[0].active;
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  async withTenant<T>(
    tenantId: string,
    operation: (client: TenantPrismaClient) => Promise<T>,
  ): Promise<T> {
    void tenantId;

    return this.$transaction(async transaction => operation(transaction));
  }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => reject(new Error(message)), timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timeout) {
      clearTimeout(timeout);
    }
  });
}
