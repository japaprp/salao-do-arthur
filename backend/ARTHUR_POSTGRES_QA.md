# Arthur: candidato PostgreSQL para homologação

Base exata: commit `51b7edba07285a01be89b3cea3c52a21aa70120e`.
Este candidato não é para merge na versão MySQL nem para subir em produção.
Não contém credenciais, backup ou dados reais.

## O que muda

- Prisma usa PostgreSQL na candidata. A Neon usa o adaptador oficial com WebSocket seguro (inclusive por proxy HTTPS quando configurado); a prova local usa o adaptador PostgreSQL direto. Agenda usa os identificadores e a aritmética de datas do PostgreSQL, mantendo o bloqueio de linha por profissional.
- A remoção de bloqueios de horário valida empresa e situação na própria atualização; inexistente ou de outra empresa retorna o mesmo 404.
- A API se recusa a iniciar em produção, com conexão não prevista ou com pagamentos/notificações externas configurados.

## Homologação

1. Valide o patch com `git apply --check` e aplique em um checkout separado da base acima.
2. Execute `npm ci`, `prisma validate`, `prisma generate`, `npm run build` e `npm test -- --runInBand` no backend. Pelo Node 24, execute também `node scripts/check-postgres-qa-target.mjs`.
3. Para a Neon, use somente o banco dedicado de homologação do Arthur, a porta 5432 e TLS com `sslmode=require&sslaccept=strict`. Injete a conexão pelo cofre/variável do ambiente de teste, sem colá-la no chat, e defina `ARTHUR_POSTGRES_QA=1`. Não reaproveite as configurações, tokens ou segredos de produção.
4. Em uma base sintética, teste `/api/health/ready`, login, consulta de serviços, agenda, duas reservas simultâneas (HTTP 201 e 409) e a listagem do agendamento. O script de smoke test cria uma reserva; não o rode na produção.
5. O histórico antigo do Prisma é MySQL. **Não rode** as migrações existentes nem faça `db push` sobre um banco hospedado. O teste local usou exclusivamente uma instância descartável com dados fictícios. O prazo de aquisição de transação é de 12 s e o de execução é de 20 s, sem repetir gravações automaticamente. Para produção, prepare uma migração PostgreSQL própria e concilie a importação antes de trocar a API.

## Limite

Os testes hospedados usam somente uma ramificação descartável e credenciais próprias. O aplicativo homologado não é de produção. Não houve importação real, deploy público nem troca de API.

## Ajuste da agenda após o primeiro ensaio hospedado

Reservas e bloqueios são lidos no mesmo cliente de transação, em sequência, sem retirar o filtro de empresa nem a trava das gravações concorrentes. O calendário do Arthur usa explicitamente `America/Sao_Paulo` e envia horários ISO com offset, independentemente do fuso do servidor. A hora 09h de Ribeirão Preto corresponde a 12h UTC no cenário verificado.

Evidências: 56 testes no processo em UTC, 34 testes de agenda no processo em São Paulo e, em PostgreSQL 16.16 descartável, API pronta, login, agenda e duas tentativas simultâneas com 201/409. O ajuste ainda não foi executado contra a Neon depois das quedas de conexão. Não aplicar na API atual antes de uma prova hospedada e de um plano PostgreSQL próprio para migração e conciliação.
