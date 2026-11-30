/**
 * Guardas de segurança dos seeds.
 *
 * Regra central: dados demonstrativos (contas com senhas conhecidas) só podem
 * existir fora de produção. O seed de demonstração é bloqueado quando
 * NODE_ENV=production, a menos que alguém opte explicitamente por
 * ALLOW_DEMO_SEED=true (uso restrito a ambientes descartáveis).
 */

export type SeedEnv = Record<string, string | undefined>;

/** Contas criadas por prisma/seed.ts. Nunca devem existir em produção. */
export const DEMO_ACCOUNTS = [
  'artur@barbeariadoartur.app',
  'artur.profissional@barbeariadoartur.app',
  'renan.profissional@barbeariadoartur.app',
  'cliente.demo@barbeariadoartur.app',
] as const;

/** Senhas usadas por prisma/seed.ts e publicadas na documentação. */
export const DEMO_PASSWORDS = ['Gestora123!', 'Profissional123!', 'Cliente123!'] as const;

const DEMO_EMAILS = new Set(DEMO_ACCOUNTS.map(email => email.toLowerCase()));
const DEMO_PASSWORD_SET = new Set<string>(DEMO_PASSWORDS);

const MIN_ADMIN_PASSWORD_LENGTH = 12;
const BCRYPT_HASH_PATTERN = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const SUBDOMAIN_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isProductionEnv(env: SeedEnv): boolean {
  return (env.NODE_ENV ?? '').trim().toLowerCase() === 'production';
}

export function isDemoEmail(email: string): boolean {
  return DEMO_EMAILS.has(email.trim().toLowerCase());
}

export function isDemoPassword(password: string): boolean {
  return DEMO_PASSWORD_SET.has(password);
}

/**
 * Chamada por prisma/seed.ts antes de qualquer escrita.
 * Impede que contas demonstrativas com senhas conhecidas sejam criadas em produção.
 */
export function assertDemoSeedAllowed(env: SeedEnv = process.env): void {
  if (!isProductionEnv(env)) {
    return;
  }

  if ((env.ALLOW_DEMO_SEED ?? '').trim().toLowerCase() === 'true') {
    return;
  }

  throw new Error(
    'Seed demonstrativo bloqueado: NODE_ENV=production criaria contas com senhas conhecidas. ' +
      'Use "npm run prisma:seed:prod" para provisionar o estabelecimento real, ou defina ' +
      'ALLOW_DEMO_SEED=true apenas em um ambiente descartável.',
  );
}

export type ProductionProvisioningConfig = {
  tenantSubdomain: string;
  tenantName: string;
  adminEmail: string;
  adminName: string;
  adminPhone?: string;
  adminPassword?: string;
  adminPasswordHash?: string;
};

function required(env: SeedEnv, key: string): string {
  const value = (env[key] ?? '').trim();
  if (!value) {
    throw new Error(`Variável de ambiente obrigatória ausente: ${key}.`);
  }
  return value;
}

/**
 * Lê e valida a configuração do provisionamento real. Não retorna nem registra
 * segredos: a senha só é usada para gerar o hash bcrypt.
 */
export function readProductionProvisioningConfig(
  env: SeedEnv = process.env,
): ProductionProvisioningConfig {
  const rawSubdomain = (env.PROVISION_TENANT_SUBDOMAIN ?? env.DEFAULT_TENANT_SUBDOMAIN ?? '')
    .trim()
    .toLowerCase();
  if (!rawSubdomain) {
    throw new Error(
      'Variável de ambiente obrigatória ausente: PROVISION_TENANT_SUBDOMAIN (ou DEFAULT_TENANT_SUBDOMAIN).',
    );
  }
  if (!SUBDOMAIN_PATTERN.test(rawSubdomain)) {
    throw new Error(
      'PROVISION_TENANT_SUBDOMAIN inválido: use apenas letras minúsculas, números e hífen.',
    );
  }

  const tenantName = required(env, 'PROVISION_TENANT_NAME');
  const adminName = required(env, 'PROVISION_ADMIN_NAME');

  const adminEmail = required(env, 'PROVISION_ADMIN_EMAIL').toLowerCase();
  if (!EMAIL_PATTERN.test(adminEmail)) {
    throw new Error('PROVISION_ADMIN_EMAIL inválido.');
  }
  if (isDemoEmail(adminEmail)) {
    throw new Error(
      'PROVISION_ADMIN_EMAIL é uma conta demonstrativa com senha pública. Escolha o e-mail real do administrador.',
    );
  }

  const password = (env.PROVISION_ADMIN_PASSWORD ?? '').trim();
  const passwordHash = (env.PROVISION_ADMIN_PASSWORD_HASH ?? '').trim();

  if (password && passwordHash) {
    throw new Error(
      'Use apenas PROVISION_ADMIN_PASSWORD ou PROVISION_ADMIN_PASSWORD_HASH, não as duas.',
    );
  }
  if (!password && !passwordHash) {
    throw new Error(
      'Informe PROVISION_ADMIN_PASSWORD ou PROVISION_ADMIN_PASSWORD_HASH para criar o administrador real.',
    );
  }

  if (password) {
    if (isDemoPassword(password)) {
      throw new Error(
        'PROVISION_ADMIN_PASSWORD é uma senha demonstrativa pública. Escolha uma senha exclusiva.',
      );
    }
    if (password.length < MIN_ADMIN_PASSWORD_LENGTH) {
      throw new Error(
        `PROVISION_ADMIN_PASSWORD deve ter ao menos ${MIN_ADMIN_PASSWORD_LENGTH} caracteres.`,
      );
    }
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      throw new Error('PROVISION_ADMIN_PASSWORD deve combinar letras e números.');
    }
    const lowered = password.toLowerCase();
    if (lowered.includes('demo') || lowered.includes('senha') || lowered.includes('password')) {
      throw new Error('PROVISION_ADMIN_PASSWORD contém termo previsível (demo/senha/password).');
    }
  }

  if (passwordHash && !BCRYPT_HASH_PATTERN.test(passwordHash)) {
    throw new Error('PROVISION_ADMIN_PASSWORD_HASH não é um hash bcrypt válido.');
  }

  const adminPhone = (env.PROVISION_ADMIN_PHONE ?? '').trim() || undefined;

  return {
    tenantSubdomain: rawSubdomain,
    tenantName,
    adminEmail,
    adminName,
    adminPhone,
    adminPassword: password || undefined,
    adminPasswordHash: passwordHash || undefined,
  };
}
