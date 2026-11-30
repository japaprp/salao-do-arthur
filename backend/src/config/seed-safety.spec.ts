import {
  DEMO_ACCOUNTS,
  assertDemoSeedAllowed,
  isDemoEmail,
  isDemoPassword,
  isProductionEnv,
  readProductionProvisioningConfig,
} from './seed-safety';

function omit(source: Record<string, string>, ...keys: string[]): Record<string, string> {
  return Object.fromEntries(Object.entries(source).filter(([key]) => !keys.includes(key)));
}

const STRONG_CONFIG: Record<string, string> = {
  NODE_ENV: 'production',
  PROVISION_TENANT_NAME: 'Barbearia do Artur',
  PROVISION_TENANT_SUBDOMAIN: 'barbearia-do-artur',
  PROVISION_ADMIN_NAME: 'Artur Silva',
  PROVISION_ADMIN_EMAIL: 'artur@barbeariadoartur.com.br',
  PROVISION_ADMIN_PASSWORD: 'CorteNavalha2026#',
};

describe('seed-safety', () => {
  describe('assertDemoSeedAllowed', () => {
    it('libera o seed de demonstração fora de produção', () => {
      expect(() => assertDemoSeedAllowed({ NODE_ENV: 'development' })).not.toThrow();
      expect(() => assertDemoSeedAllowed({ NODE_ENV: 'test' })).not.toThrow();
      expect(() => assertDemoSeedAllowed({})).not.toThrow();
    });

    it('bloqueia o seed de demonstração em produção', () => {
      expect(() => assertDemoSeedAllowed({ NODE_ENV: 'production' })).toThrow(
        /Seed demonstrativo bloqueado/,
      );
      expect(() =>
        assertDemoSeedAllowed({ NODE_ENV: 'PRODUCTION', ALLOW_DEMO_SEED: 'false' }),
      ).toThrow(/Seed demonstrativo bloqueado/);
    });

    it('só libera em produção com opt-in explícito', () => {
      expect(() =>
        assertDemoSeedAllowed({ NODE_ENV: 'production', ALLOW_DEMO_SEED: 'true' }),
      ).not.toThrow();
    });

    it('reconhece produção sem diferenciar caixa', () => {
      expect(isProductionEnv({ NODE_ENV: ' Production ' })).toBe(true);
      expect(isProductionEnv({ NODE_ENV: 'staging' })).toBe(false);
    });
  });

  describe('detecção de credenciais demonstrativas', () => {
    it('identifica todas as contas do seed de demonstração', () => {
      for (const email of DEMO_ACCOUNTS) {
        expect(isDemoEmail(email)).toBe(true);
        expect(isDemoEmail(email.toUpperCase())).toBe(true);
      }
    });

    it('identifica as senhas demonstrativas conhecidas', () => {
      expect(isDemoPassword('Gestora123!')).toBe(true);
      expect(isDemoPassword('Cliente123!')).toBe(true);
      expect(isDemoPassword('Profissional123!')).toBe(true);
      expect(isDemoPassword('CorteNavalha2026#')).toBe(false);
    });
  });

  describe('readProductionProvisioningConfig', () => {
    it('aceita uma configuração forte e normaliza os campos', () => {
      const config = readProductionProvisioningConfig({
        ...STRONG_CONFIG,
        PROVISION_ADMIN_EMAIL: '  Artur@BarbeariaDoArtur.com.br ',
      });

      expect(config).toEqual({
        tenantSubdomain: 'barbearia-do-artur',
        tenantName: 'Barbearia do Artur',
        adminEmail: 'artur@barbeariadoartur.com.br',
        adminName: 'Artur Silva',
        adminPhone: undefined,
        adminPassword: 'CorteNavalha2026#',
        adminPasswordHash: undefined,
      });
    });

    it('usa DEFAULT_TENANT_SUBDOMAIN quando o subdomínio específico não existe', () => {
      const config = readProductionProvisioningConfig({
        ...omit(STRONG_CONFIG, 'PROVISION_TENANT_SUBDOMAIN'),
        DEFAULT_TENANT_SUBDOMAIN: 'barbearia-do-artur',
      });

      expect(config.tenantSubdomain).toBe('barbearia-do-artur');
    });

    it('recusa e-mail de conta demonstrativa', () => {
      for (const email of DEMO_ACCOUNTS) {
        expect(() =>
          readProductionProvisioningConfig({ ...STRONG_CONFIG, PROVISION_ADMIN_EMAIL: email }),
        ).toThrow(/conta demonstrativa/);
      }
    });

    it('recusa senha demonstrativa pública', () => {
      expect(() =>
        readProductionProvisioningConfig({
          ...STRONG_CONFIG,
          PROVISION_ADMIN_PASSWORD: 'Gestora123!',
        }),
      ).toThrow(/senha demonstrativa/);
    });

    it('recusa senha curta, sem número ou com termo previsível', () => {
      expect(() =>
        readProductionProvisioningConfig({ ...STRONG_CONFIG, PROVISION_ADMIN_PASSWORD: 'Curta1!' }),
      ).toThrow(/ao menos 12 caracteres/);

      expect(() =>
        readProductionProvisioningConfig({
          ...STRONG_CONFIG,
          PROVISION_ADMIN_PASSWORD: 'SenhaSemNumero',
        }),
      ).toThrow(/letras e números/);

      expect(() =>
        readProductionProvisioningConfig({
          ...STRONG_CONFIG,
          PROVISION_ADMIN_PASSWORD: 'demoAmbiente2026',
        }),
      ).toThrow(/termo previsível/);
    });

    it('exige senha ou hash, mas não os dois', () => {
      const withoutPassword = omit(STRONG_CONFIG, 'PROVISION_ADMIN_PASSWORD');

      expect(() => readProductionProvisioningConfig(withoutPassword)).toThrow(
        /PROVISION_ADMIN_PASSWORD ou PROVISION_ADMIN_PASSWORD_HASH/,
      );

      expect(() =>
        readProductionProvisioningConfig({
          ...STRONG_CONFIG,
          PROVISION_ADMIN_PASSWORD_HASH:
            '$2b$12$KIXQh1n0Xk1sYy2v0m3r8uFj7pQwErTyUiOpAsDfGhJkLzXcVbNmQ',
        }),
      ).toThrow(/não as duas/);
    });

    it('aceita hash bcrypt no lugar da senha em texto puro', () => {
      const rest = omit(STRONG_CONFIG, 'PROVISION_ADMIN_PASSWORD');
      const hash = '$2b$12$KIXQh1n0Xk1sYy2v0m3r8uFj7pQwErTyUiOpAsDfGhJkLzXcVbNmQ';

      const config = readProductionProvisioningConfig({
        ...rest,
        PROVISION_ADMIN_PASSWORD_HASH: hash,
      });

      expect(config.adminPasswordHash).toBe(hash);
      expect(config.adminPassword).toBeUndefined();
    });

    it('exige os campos obrigatórios', () => {
      for (const key of [
        'PROVISION_TENANT_NAME',
        'PROVISION_ADMIN_NAME',
        'PROVISION_ADMIN_EMAIL',
      ] as const) {
        const rest = omit(STRONG_CONFIG, key);
        expect(() => readProductionProvisioningConfig(rest)).toThrow(new RegExp(key));
      }
    });

    it('recusa subdomínio inválido', () => {
      expect(() =>
        readProductionProvisioningConfig({
          ...STRONG_CONFIG,
          PROVISION_TENANT_SUBDOMAIN: 'Barbearia do Artur!',
        }),
      ).toThrow(/subdomínio inválido|PROVISION_TENANT_SUBDOMAIN inválido/i);
    });
  });
});
