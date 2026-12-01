#!/usr/bin/env node
'use strict';

const path = require('node:path');
const dotenv = require('dotenv');
const { PrismaClient } = require('@prisma/client');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const prisma = new PrismaClient();

async function main() {
  const transactionDuplicates = await prisma.$queryRaw`
    SELECT tenantId, appointmentId, type, category, COUNT(*) AS duplicateCount
    FROM \`Transaction\`
    WHERE appointmentId IS NOT NULL
    GROUP BY tenantId, appointmentId, type, category
    HAVING COUNT(*) > 1
  `;

  const commissionDuplicates = await prisma.$queryRaw`
    SELECT tenantId, appointmentId, professionalId, COUNT(*) AS duplicateCount
    FROM Commission
    WHERE appointmentId IS NOT NULL
    GROUP BY tenantId, appointmentId, professionalId
    HAVING COUNT(*) > 1
  `;

  const normalize = rows => rows.map(row => ({
    ...row,
    duplicateCount: Number(row.duplicateCount),
  }));

  const result = {
    transactionDuplicates: normalize(transactionDuplicates),
    commissionDuplicates: normalize(commissionDuplicates),
  };

  if (result.transactionDuplicates.length || result.commissionDuplicates.length) {
    console.error('Preflight bloqueado: existem duplicatas que impedem os índices financeiros únicos.');
    console.error(JSON.stringify(result, null, 2));
    process.exitCode = 1;
    return;
  }

  console.log('Preflight aprovado: nenhuma duplicata impede as constraints financeiras.');
}

main()
  .catch(error => {
    console.error('Preflight financeiro falhou:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
