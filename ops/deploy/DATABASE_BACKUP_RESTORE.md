# Backup e restauração da agenda do Arthur

## O que o ensaio comprova

O workflow [Database backup and restore rehearsal](../../.github/workflows/database-rehearsal.yml) cria um MySQL 8.4 descartável, com senha aleatória e porta vinculada apenas a `127.0.0.1`. Aplica as migrações anteriores à reserva temporária, insere um cliente, um horário, um pagamento e configurações fictícios; faz o dump e valida SHA-256; restaura em outra base; executa todas as migrações do candidato; compara os registros; e simula retorno a partir do dump anterior em uma terceira base. Uma cópia propositalmente alterada também deve ser recusada. Não recebe endereço externo, senha ou dumps reais; não armazena dumps como artefato de CI e remove os arquivos e o contêiner ao final.

No computador de desenvolvimento com Docker e as dependências do backend instaladas:

```sh
cd backend
npm ci
bash scripts/rehearse-database-restore.sh
```

O resultado é apenas do MySQL 8.4 sintético. Não equivale a backup de produção, não identifica o banco em uso nem prova a compatibilidade de outro provedor ou versão.

## Portão de produção (em ordem)

1. **Identificar o destino sem expor credenciais.** No provedor e no Render, confirmar ambiente, host, porta, banco/schema, versão/engine, revisão em uso e plano. Registrar apenas identificadores não secretos e operador. Se o provedor for TiDB Cloud ou outro compatível com MySQL, usar as instruções de backup/restauração daquele serviço e versão. Não usar dados de clientes em CI, Git, chat ou anexos públicos.
2. **Proteger a agenda ativa.** O serviço Render verificado nesta revisão dispara deploy automaticamente a partir de `main` e roda migrações na inicialização. Não integrar esta mudança, disparar deploy ou reiniciar a API com o novo código antes de confirmar que não haverá migração automática fora da janela aprovada. O roteiro antigo de Linux/systemd não descreve por si só o Render em uso.
3. **Criar e proteger o backup real.** Em janela aprovada, impedir DDL concorrente e combinar pausa das gravações se o plano de recuperação precisar de consistência até o minuto da virada. Capturar dump consistente/snapshot do provedor e registrar hora UTC, versão, localização privada, hash/ID e responsável. Criptografar, restringir o acesso, manter cópia independente e usar retenção aprovada. Para MySQL/InnoDB, conferir os requisitos de consistência e permissões do [manual de mysqldump](https://dev.mysql.com/doc/refman/8.4/en/mysqldump.html) antes de rodar na base real.
4. **Restaurar a cópia em outro banco isolado**, no mesmo engine/versão quando possível, sem webhooks, e-mail ou credenciais reais de pagamento. Conferir tabelas, migrations, contagens, integridade de agenda e vínculos de pagamentos; fazer a validação do candidato no banco restaurado. Nunca reaplicar o dump sobre produção como primeiro recurso. O “OK” de CI sintético não substitui essa etapa.
5. **Aplicar uma única vez, com aprovação da operação.** Depois de confirmar backup restaurável, janela e destino, aplicar `prisma migrate deploy` explicitamente; não usar `prisma db push` ou seed em produção. Publicar API compatível e conferir readiness, dados antigos e cadastro/consulta sem acionar cobrança. Só depois vincular o recebedor correto, validar a integração controlada e habilitar o sinal.
6. **Se der errado, parar e preservar as gravações.** Não desfazer automaticamente o schema nem sobrescrever a base com um dump antigo. Verificar compatibilidade antes de reverter só o app. Se houver necessidade de restaurar o banco, restaurar em destino novo, reconciliar gravações recebidas depois do ponto de recuperação e só então aprovar a troca de conexão. Registrar o que foi validado e o que continuou pendente.

Sem acesso aprovado ao provedor e à conta recebedora, destino confirmado e evidência de restauração, não considerar autorizadas migração, troca de conexão ou ativação de cobranças.
