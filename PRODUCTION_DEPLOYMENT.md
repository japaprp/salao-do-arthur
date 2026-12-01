# Produção — Barbearia do Artur

## Arquitetura ativa identificada no repositório

- **Web:** Next.js exportado estaticamente para GitHub Pages.
- **API:** NestJS hospedado no Render, descrito em `render.yaml`.
- **Banco:** MySQL externo, fornecido por um serviço separado e configurado em `DATABASE_URL`.
- **Domínio/API pública:** configurar `NEXT_PUBLIC_API_URL` nas variáveis do repositório GitHub e `CORS_ORIGINS` no Render.

O procedimento Nginx/systemd não é o caminho ativo descrito pelos workflows e pelo Blueprint do Render. Não misturar as duas topologias na mesma implantação.

## Barreiras de publicação

- O Render Blueprint usa `autoDeployTrigger: off`: commits não devem publicar automaticamente.
- O workflow do GitHub Pages é manual (`workflow_dispatch`) e só aceita execução a partir de `main`.
- Não executar publicação antes da homologação, backup verificável e aprovação operacional.
- O seed demonstrativo não deve ser executado em produção. A variável `ALLOW_DEMO_SEED` deve permanecer `false`.
- O workflow self-hosted `deploy-production.yml` é uma alternativa separada e só pode ser executado a partir de `main`.

## Transporte de tokens

- Access token de curta duração mantido somente em memória no frontend; não deve ser persistido em localStorage.
- Web: refresh token enviado somente em cookie HttpOnly, Secure em produção, e removido do corpo JSON das respostas `/auth/login` e `/auth/refresh`; a restauração usa `/auth/refresh` antes de consultar o perfil.
- Aplicativo nativo: endpoints separados `/auth/mobile/login` e `/auth/mobile/refresh` retornam tokens para armazenamento seguro do dispositivo (`flutter_secure_storage`); não compartilhar esse fluxo com o frontend web.

## Compatibilidade de autenticação entre frontend e API

**Bloqueio de produção identificado:** o frontend descrito atualmente usa `https://japaprp.github.io` e a API Render usa um domínio `*.onrender.com`. São sites diferentes. O refresh token é emitido em cookie `HttpOnly; Secure; SameSite=Lax`, enquanto o frontend chama `/auth/refresh` por `fetch/axios` cross-site com credenciais. Nesse cenário, o navegador não envia o cookie Lax na requisição cross-site, e a renovação automática da sessão pode falhar quando o access token expirar.

Antes do go-live, escolher e homologar uma destas soluções:
1. **Preferencial:** frontend e API em subdomínios do mesmo domínio próprio (por exemplo, `app.seudominio.com` e `api.seudominio.com`), com HTTPS, CORS e cookies testados nos navegadores-alvo.
2. Implementar um fluxo cross-site deliberado, com política de cookie compatível, proteção CSRF/validação de Origin e teste real de bloqueio de cookies de terceiros. Apenas trocar `SameSite=Lax` por `None` não garante compatibilidade em navegadores que bloqueiam cookies de terceiros.

Não publicar com a combinação atual GitHub Pages + Render sem resolver e testar este ponto.

## Variáveis obrigatórias da API

Configurar no Render, sem colocar valores secretos no Git:

- `DATABASE_URL`: conexão MySQL de produção com TLS conforme o provedor.
- `JWT_SECRET`, `REFRESH_TOKEN_SECRET`, `PASSWORD_RESET_SECRET`: três segredos distintos, aleatórios e com pelo menos 32 caracteres.
- `CORS_ORIGINS`: origens HTTPS exatas do frontend publicado.
- `WEB_APP_URL`: URL pública da aplicação.
- `NODE_ENV=production`.
- `TRUST_PROXY_HOPS`: número de saltos de proxy confiáveis; o Blueprint Render declara `1`, mas confirme a topologia real do provedor antes da liberação. Não aumentar esse valor sem verificar os proxies intermediários.
- `ALLOW_DEMO_SEED=false`.

O processo de inicialização valida os segredos e rejeita placeholders. Não reutilizar credenciais de desenvolvimento ou CI.

## Mercado Pago

O checkout deve permanecer desativado até que todos os itens abaixo estejam configurados e testados:

- Access token da conta correta.
- Segredo de assinatura do webhook.
- `MERCADO_PAGO_CHECKOUT_READY=true` configurado somente pela equipe técnica depois da homologação integral; o padrão deve permanecer `false`.
- URL pública HTTPS do webhook.
- Fluxo de pagamento aprovado, recusado, expirado e estornado no sandbox.
- Repetição e concorrência de webhooks sem duplicar baixa de estoque, receita ou estorno.
- Conciliação entre pagamentos no provedor e registros internos.

As credenciais vazias no Blueprint significam que o checkout ainda não está pronto para produção. Não ativar `enableCheckout` antes disso.

## Banco, backup e migrações

1. Confirmar que o MySQL externo é persistente, tem backups automáticos e TLS.
2. Fazer backup antes de qualquer migração de produção.
3. Executar o SQL somente-leitura `ops/preflight/financial-appointment-duplicates.sql`; se retornar linhas, interromper e reconciliar os lançamentos manualmente sem apagar histórico.
4. Verificar o status das migrações e comparar schema com o banco.
5. Aplicar apenas migrações aditivas e compatíveis com a versão atualmente em produção.
6. Validar healthcheck `/api/health/ready` e os fluxos principais.
7. Testar restauração em banco isolado; um arquivo de backup sem teste de restauração não comprova recuperabilidade.

A implantação não deve apagar ou sobrescrever dados do banco. Rollback de código não reverte automaticamente migrações.

## Primeiro acesso e configuração do salão

O seed demonstrativo não é um procedimento de provisionamento de produção. Criar o primeiro proprietário pelo fluxo de cadastro de administrador, confirmar que o tenant e as configurações padrão são criados, depois configurar nome, contato, serviços, profissionais, horários e permissões. Testar recuperação de senha e acesso do proprietário antes de abrir o agendamento público.

## Critério para go-live

Não liberar o salão enquanto houver qualquer item BLOCKED em segurança, isolamento entre tenants, agenda, financeiro, pagamento, backup/restauração, disponibilidade ou treinamento. O plano gratuito do provedor, disponibilidade do MySQL, domínio, custos, limites e comportamento de suspensão precisam ser confirmados com as contas reais antes da decisão comercial.

## Alternativa self-hosted

O diretório `ops/nginx` e os workflows `deploy-production.yml` / `rollback-production.yml` descrevem uma implantação Linux própria. Ela exige servidor, domínio, TLS, MySQL, systemd, backup e secrets próprios. Não usar essa alternativa sem decisão explícita e infraestrutura provisionada.


## Guardrails de implantação — atualização 2026-11-30

### Estado efetivo versus proposta da PR #2

O serviço Render ativo foi consultado diretamente: salao-do-arthur-api continua na branch main, com auto-deploy habilitado. O render.yaml do main mantém prisma migrate deploy no startCommand e o hook de seed inicial. Portanto, um deploy do estado atual do main pode executar migrações automaticamente e a configuração de seed demonstrativo ainda representa risco.

A branch fix/release-readiness-20261127 propõe:
- autoDeployTrigger: off;
- remoção do initialDeployHook;
- ALLOW_DEMO_SEED=false e bloqueio do seed em produção;
- startCommand: npm run start:prod, sem migração automática no startup.

Essa configuração ainda não foi aplicada ao serviço Render ativo. Não presumir que editar render.yaml alterou a configuração do serviço.

### Procedimento obrigatório antes de qualquer implantação

1. Confirmar o hostname e o database/schema efetivamente usados por DATABASE_URL, sem compartilhar credenciais.
2. Confirmar backup recente e executar teste de restauração.
3. Revisar a sequência completa de migrações e executar ensaio no mesmo mecanismo e versão do banco de destino. O teste MySQL descartável do CI não substitui ensaio no TiDB Cloud.
4. Aplicar migrações como etapa operacional separada, com janela e plano de rollback; a aplicação não deve migrar o banco automaticamente ao iniciar.
5. Confirmar CORS_ORIGINS, domínio do frontend e HTTPS antes de habilitar renovação de sessão.
6. Manter MERCADO_PAGO_CHECKOUT_READY=false até homologação do webhook, pagamentos, estornos e idempotência em sandbox.

A PR altera o refresh cookie para SameSite=None; Secure em produção e valida Origin contra a allowlist. Isso permite o fluxo cross-site em navegadores que aceitam cookies de terceiros, mas não supera bloqueios de privacidade do navegador. Um domínio próprio com frontend e API no mesmo site continua recomendado.

O checkout está protegido por dois controles independentes: configuração do estabelecimento e flag técnica no servidor, além da validação de credenciais e URL HTTPS do webhook. A configuração inicial permanece desabilitada.


### Gate adicional do deploy de backend

O workflow de produção agora exige confirmação explícita de migração e restauração testada. Antes de instalar dependências ou criar a nova release, o script exige um arquivo de backup em shared/backups, seu checksum SHA-256 válido e um destino no formato host[:porta]/database. O destino informado é comparado ao host e database extraídos do DATABASE_URL real, sem imprimir usuário, senha ou parâmetros.

Antes de prisma migrate deploy, o script executa o preflight financeiro somente de leitura. Se houver duplicatas que impeçam os índices únicos de Transaction ou Commission, a migração é interrompida. Deploy e rollback compartilham o mesmo grupo de concorrência para impedir operações simultâneas.

Esse gate não substitui a revisão humana do backup nem prova, sozinho, que a restauração foi bem-sucedida; a confirmação backup_restore_verified só deve ser marcada após o teste real de restauração.
