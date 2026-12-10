# Painel Web - Barbearia do Artur

Painel administrativo em Next.js para operação do salão.

## Estado atual

- roda em `http://localhost:3001`
- usa somente a API NestJS em `http://localhost:3100/api`
- não possui backend paralelo no Next.js
- sessão web com `refreshToken` em cookie `HttpOnly`
- dashboard e relatórios usam métricas reais do backend

## Setup local

```bash
cd web
cp .env.example .env.local
npm install
npm run type-check
npm run build
npm run dev
```

## Variáveis de ambiente

```env
NEXT_PUBLIC_API_URL=http://localhost:3100/api
API_URL=http://localhost:3100/api
```

## Fluxos

- login: `/auth/login`
- criar salão / conta gestora: `/auth/register`
- dashboard: `/dashboard`
- relatórios reais: `/reports`
- profissionais com vínculo real de serviços: `/professionals`

## Validação

```bash
npm run type-check
npm run build
```

### Financeiro: Conta por corte

No painel administrativo, abra **Financeiro → Conta por corte**. Informe preço,
comissão, material e taxas por serviço, custos fixos e dias trabalhados no mês.
Retirada e recuperação do investimento são opcionais. Os valores são cenários
locais, não ficam salvos e não geram lançamentos. Use números sem separador de
milhar (ex.: `3800,00`). Não repita a mesma despesa nos custos fixos e nos custos
por atendimento. A aba **Resumo financeiro** permanece com as regras existentes;
atendimentos concluídos no resumo não significam que o dinheiro foi recebido.
