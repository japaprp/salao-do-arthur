/**
 * Provisionamento do primeiro estabelecimento e administrador REAIS.
 *
 * Uso (uma vez, por ambiente, com as variáveis já definidas):
 *   npm run prisma:seed:prod
 *
 * Variáveis obrigatórias:
 *   PROVISION_TENANT_NAME          ex.: "Barbearia do Artur"
 *   PROVISION_TENANT_SUBDOMAIN     ex.: "barbearia-do-artur" (ou DEFAULT_TENANT_SUBDOMAIN)
 *   PROVISION_ADMIN_NAME           ex.: "Artur Silva"
 *   PROVISION_ADMIN_EMAIL          e-mail real do proprietário
 *   PROVISION_ADMIN_PASSWORD       OU PROVISION_ADMIN_PASSWORD_HASH (bcrypt), nunca as duas
 *
 * Opcional:
 *   PROVISION_ADMIN_PHONE
 *
 * Garantias:
 *   - não cria contas demonstrativas nem senhas conhecidas;
 *   - recusa e-mails/senhas do seed de demonstração;
 *   - idempotente: se o administrador já existe, preserva a senha atual;
 *   - nunca sobrescreve nome de tenant ou configurações já existentes;
 *   - não imprime segredos no console.
 */
import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { readProductionProvisioningConfig } from '../src/config/seed-safety';

const prisma = new PrismaClient();

async function main() {
  const config = readProductionProvisioningConfig(process.env);

  const existingTenant = await prisma.tenant.findUnique({
    where: { subdomain: config.tenantSubdomain },
  });

  const tenant =
    existingTenant ??
    (await prisma.tenant.create({
      data: {
        name: config.tenantName,
        subdomain: config.tenantSubdomain,
        locale: 'pt-BR',
      },
    }));

  const existingSettings = await prisma.salonSettings.findUnique({
    where: { tenantId: tenant.id },
  });

  if (!existingSettings) {
    await prisma.salonSettings.create({
      data: {
        tenantId: tenant.id,
        salonName: config.tenantName,
        timezone: 'America/Sao_Paulo',
        currency: 'BRL',
        locale: 'pt-BR',
      },
    });
  }

  const existingUser = await prisma.user.findFirst({
    where: { tenantId: tenant.id, email: config.adminEmail },
  });

  let adminCreated = false;
  let admin = existingUser;

  if (existingUser) {
    if (existingUser.role !== UserRole.OWNER) {
      throw new Error(
        `Já existe um usuário com o e-mail ${config.adminEmail} neste estabelecimento, mas ele não é OWNER. ` +
          'Nada foi alterado: escolha outro e-mail ou ajuste o papel manualmente com autorização.',
      );
    }
  } else {
    const passwordHash =
      config.adminPasswordHash ?? (await bcrypt.hash(config.adminPassword as string, 12));

    admin = await prisma.user.create({
      data: {
        email: config.adminEmail,
        name: config.adminName,
        phone: config.adminPhone,
        passwordHash,
        role: UserRole.OWNER,
        tenantId: tenant.id,
      },
    });
    adminCreated = true;
  }

  const adminId = (admin as NonNullable<typeof admin>).id;

  await prisma.adminProfile.upsert({
    where: { userId: adminId },
    update: {
      tenantId: tenant.id,
      deletedAt: null,
    },
    create: {
      userId: adminId,
      tenantId: tenant.id,
      position: 'Proprietário',
      canApproveFinancials: true,
    },
  });

  console.log('Provisionamento de produção concluído.');
  console.log(`Estabelecimento: ${tenant.subdomain} (${existingTenant ? 'já existia' : 'criado'})`);
  console.log(
    `Administrador: ${config.adminEmail} (${adminCreated ? 'criado' : 'já existia, senha preservada'})`,
  );
  console.log('Nenhuma conta demonstrativa foi criada.');
}

main()
  .catch(error => {
    console.error(
      `Falha no provisionamento de produção: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
