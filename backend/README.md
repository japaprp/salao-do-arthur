# Backend Barbearia do Artur

API NestJS modular da Barbearia do Artur, preparada para agenda, clientes, serviços, lojinha, pacotes e rotina do Artur.

## Estrutura

- `src/` código principal da aplicação
- `src/modules/` módulos de domínio
- `prisma/` schema Prisma e seed mínima
- `scripts/` smoke flows locais

## Tecnologias

- NestJS
- Prisma
- MySQL
- JWT

## Execução local

Este projeto roda localmente sem Docker, usando MySQL do XAMPP.

1. iniciar o `MySQL` no XAMPP
2. criar o banco `barbearia_dev`
3. aplicar o schema do Prisma
4. popular a seed mínima
5. subir a API local

```powershell
cd backend
npx prisma db push
npm run prisma:seed
npm run start:dev
```

Para habilitar Swagger localmente:

```powershell
$env:ENABLE_SWAGGER="true"
npm run start:dev
```

Em outro terminal:

```powershell
cd backend
$env:SMOKE_API_URL="http://127.0.0.1:3100/api"
npm run smoke:client-flow
```

Credenciais seeded:

- cliente: `cliente.demo@barbeariadoartur.app / Cliente123!`
- Artur gestor: `artur@barbeariadoartur.app / Gestora123!`

## Endpoints úteis

- API local: `http://localhost:3100/api`
- relatórios consolidados: `GET /api/reports/overview`
- onboarding admin: `POST /api/auth/register/admin`

## Produção: provisionamento seguro

O seed de demonstração (`prisma/seed.ts`) cria contas com senhas públicas e é **bloqueado** quando `NODE_ENV=production` (guarda em `src/config/seed-safety.ts`). Para criar o estabelecimento e o administrador reais, depois de `npm run prisma:migrate:deploy`:

```bash
PROVISION_TENANT_NAME="Barbearia do Artur" \
PROVISION_TENANT_SUBDOMAIN="barbearia-do-artur" \
PROVISION_ADMIN_NAME="Artur" \
PROVISION_ADMIN_EMAIL="admin@seudominio.com" \
PROVISION_ADMIN_PASSWORD="<senha forte, 12+ caracteres>" \
npm run prisma:seed:prod
```

O script recusa e-mails e senhas do seed demonstrativo, exige senha com letras e números (ou `PROVISION_ADMIN_PASSWORD_HASH` com hash bcrypt), é idempotente — não reescreve a senha de um administrador existente — e não cria dados de demonstração. Execute-o uma única vez por ambiente, com os valores fornecidos como variáveis de ambiente/segredos (nunca no código).

## Observação importante

O `schema.prisma` é a fonte de verdade para o banco local. Se houver divergência com `database/schema.sql`, priorize o Prisma para desenvolvimento.
