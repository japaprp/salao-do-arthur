import { readFileSync } from 'fs';
import { resolve } from 'path';

const renderYaml = readFileSync(resolve(__dirname, '../../../render.yaml'), 'utf8');
const demoSeedSource = readFileSync(resolve(__dirname, '../../prisma/seed.ts'), 'utf8');
const productionSeedSource = readFileSync(
  resolve(__dirname, '../../prisma/seed.production.ts'),
  'utf8',
);

describe('segurança de provisionamento em produção', () => {
  it('não executa o seed demonstrativo como hook de deploy', () => {
    expect(renderYaml).not.toMatch(/^\s*initialDeployHook:/m);
    expect(renderYaml).not.toMatch(/^\s*initialDeployHook:.*prisma/m);
  });

  it('mantém o seed de demonstração aplicando a guarda de produção', () => {
    expect(demoSeedSource).toMatch(/assertDemoSeedAllowed\s*\(\s*process\.env\s*\)/);
  });

  it('não embute contas ou senhas demonstrativas no seed de produção', () => {
    expect(productionSeedSource).not.toMatch(/Gestora123!/);
    expect(productionSeedSource).not.toMatch(/Cliente123!/);
    expect(productionSeedSource).not.toMatch(/Profissional123!/);
    expect(productionSeedSource).not.toMatch(/cliente\.demo@/);
    expect(productionSeedSource).not.toMatch(/artur@barbeariadoartur\.app/);
  });

  it('mantém o seed de produção alimentado apenas por variáveis de ambiente', () => {
    expect(productionSeedSource).toMatch(/readProductionProvisioningConfig/);
    expect(productionSeedSource).toMatch(/PROVISION_ADMIN_PASSWORD_HASH/);
  });

  it('mantém a senha do banco fora do blueprint de deploy', () => {
    expect(renderYaml).toMatch(/key: DATABASE_URL\s*\n\s*sync: false/);
  });
});
