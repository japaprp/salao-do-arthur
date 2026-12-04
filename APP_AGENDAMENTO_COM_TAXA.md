# App do Arthur: agendamento mediante taxa

## Escopo

O cliente agenda no aplicativo, não no site. Não publicar o PR da área web de clientes como parte desta entrega. O painel interno existente não faz parte dessa mudança. A taxa de reserva é separada do checkout da lojinha; uma compra na lojinha não confirma um horário.

O fluxo atual do app envia o agendamento direto para a API e não exige pagamento. A aprovação de pedidos da lojinha não está ligada ao agendamento. Este PR contém configuração do percentual, cálculo do sinal e aviso reutilizável. Ainda não liga a regra ao fluxo publicado ou cria cobrança.

**Política comercial:** cobrar sinal de 50% ao agendar e abater esse valor do preço do serviço. Exemplo: corte de R$ 40,00 com R$ 20,00 agora e R$ 20,00 no atendimento. Em centavos ímpares, arredondar o sinal para o centavo mais próximo e calcular o saldo por diferença. O percentual pode ser ajustado por quem tem acesso de gestão, pelo campo `appointmentBookingDepositPercent` em `PUT /settings/salon`.

**Aviso para exibir antes do pagamento:** “Seu horário é confirmado após o pagamento do sinal. Em caso de cancelamento faltando 2 horas ou menos, o sinal não será devolvido, ressalvados os direitos do consumidor.” Não confundir a classificação operacional com autorização para reter automaticamente. Validar a regra de cancelamento e os direitos aplicáveis no app antes de ativar cobranças, conforme o [Código de Defesa do Consumidor, art. 49](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm).

## Fluxo proposto

1. Cliente escolhe serviço, profissional e horário disponíveis. Antes de criar a cobrança, o app mostra o valor da taxa, o total restante (se aplicável) e a política de cancelamento/reembolso.
2. A API calcula o valor em centavos e guarda um registro temporário do horário, com expiração e prevenção de conflitos no banco. Enquanto isso, o app mostra **Aguardando pagamento**, não **Agendado**.
3. O servidor cria ou recupera a preferência de pagamento vinculada exclusivamente à reserva. Não misturar identificadores de reserva e de pedidos da lojinha. Abrir o checkout no app e retornar por link configurado; o retorno reabre a consulta, mas não prova pagamento.
4. A API confirma apenas depois de verificar a notificação e consultar o pagamento no provedor. Conferir vínculo com a barbearia e a reserva corretas, valor, moeda, estado e prazo. Aplicar recebimento, confirmação e gravação de forma idempotente e transacional; só então notificar e mostrar o horário como confirmado.
5. Se a retenção vencer ou for cancelada, disponibilizar a vaga novamente conforme a regra do servidor. Uma aprovação tardia ou duplicidade financeira vai para conciliação; não confirmar uma vaga que já possa ter sido ocupada. Não automatizar estorno sem a política aprovada.

## Pendências para liberar

- Confirmar o tratamento de reembolso em casos protegidos, cancelamentos pela barbearia e remarcações antes de ativar. Não automatizar retenções nesta etapa.
- Concluir API, persistência, vínculo do provedor e telas de espera/retorno no app. Verificar compatibilidade da atualização com agendas existentes e validar backup/restauração antes de alterar a base de produção.
- Confirmar conta recebedora, regras da agenda local e comportamento no dispositivo que será entregue. Validar assinatura e versão da distribuição real sem colocar segredos ou dados pessoais no Git.
- Não gerar cobrança real nem publicar esta alteração até a aprovação e a validação do fluxo completo.

## Lojinha e curso no app

- **Loção para barbearia** e **shampoo platinado** são produtos físicos. Adicionar ao catálogo administrado pelo Arthur depois de confirmar preços, estoque e opções/marcas. Até lá, não criar itens compráveis com informações incompletas.
- **Curso individual: R$ 2.500,00.** Preço apenas do curso, separado do corte de R$ 40,00 e do sinal do agendamento. A aba Curso informa o valor e orienta consultar vagas e datas com a barbearia. Não coloca matrícula no carrinho nem inventa duração, local ou quantidade de vagas.
- Para ativar matrícula ou pagamento do curso por aplicativo, confirmar a modalidade, a agenda e a forma de matricular e receber. Isso não ativa cobrança online de produtos.

## Gestão pelo app

No início, **Gestão da barbearia** aparece apenas para proprietário, administrador e gerente. A API continua exigindo as mesmas permissões. No app, Arthur poderá alterar sinal, janela de cancelamento, título/descrição/preço/visibilidade do curso, além de cadastrar ou editar serviços e produtos. Preços e estoque dos produtos são informados por ele; novos itens começam indisponíveis para compra até serem ativados. A aba Curso lê os dados configurados no servidor e não inventa preço se a configuração não estiver disponível.

Os valores iniciais de referência são 50%, 120 minutos e R$ 2.500 de curso, todos editáveis. O preço de corte segue a lista de serviços (o exemplo de R$ 40 não substitui preços já registrados). Esta mudança não liga cobranças, retenção, estorno ou publicação na loja de apps. A migração de colunas deve ser validada antes de qualquer mudança na base real.
