# App do Arthur: agendamento mediante taxa

## Escopo

O cliente agenda no aplicativo, não no site. Não publicar o PR da área web de clientes como parte desta entrega. O painel interno existente não faz parte dessa mudança. A taxa de reserva é separada do checkout da lojinha; uma compra na lojinha não confirma um horário.

O fluxo atual do app envia o agendamento direto para a API e não exige pagamento. A aprovação de pedidos da lojinha não está ligada ao agendamento. Este PR contém a configuração editável da taxa e uma política de confirmação testável. Ainda não liga a regra ao fluxo publicado ou cria cobrança.

**Configuração inicial:** taxa de R$ 20,00 (2.000 centavos), com um corte de R$ 40,00 como exemplo. O valor pode ser ajustado por quem tem acesso de gestão (`PUT /settings/salon`, campo `appointmentBookingFeeCents`). A consulta autenticada `GET /settings/booking-fee` não inicia pagamento. A forma de exibir o saldo no dia está pendente: se abater, saldo de R$ 20,00; se for cobrada à parte, o corte continua R$ 40,00, total R$ 60,00. Nenhuma das políticas foi presumida.

## Fluxo proposto

1. Cliente escolhe serviço, profissional e horário disponíveis. Antes de criar a cobrança, o app mostra o valor da taxa, o total restante (se aplicável) e a política de cancelamento/reembolso.
2. A API calcula o valor em centavos e guarda um registro temporário do horário, com expiração e prevenção de conflitos no banco. Enquanto isso, o app mostra **Aguardando pagamento**, não **Agendado**.
3. O servidor cria ou recupera a preferência de pagamento vinculada exclusivamente à reserva. Não misturar identificadores de reserva e de pedidos da lojinha. Abrir o checkout no app e retornar por link configurado; o retorno reabre a consulta, mas não prova pagamento.
4. A API confirma apenas depois de verificar a notificação e consultar o pagamento no provedor. Conferir vínculo com a barbearia e a reserva corretas, valor, moeda, estado e prazo. Aplicar recebimento, confirmação e gravação de forma idempotente e transacional; só então notificar e mostrar o horário como confirmado.
5. Se a retenção vencer ou for cancelada, disponibilizar a vaga novamente conforme a regra do servidor. Uma aprovação tardia ou duplicidade financeira vai para conciliação; não confirmar uma vaga que já possa ter sido ocupada. Não automatizar estorno sem a política aprovada.

## Pendências para liberar

- Arthur confirmar se a taxa inicial de R$ 20 abate o serviço ou é cobrada à parte. Definir regras para cancelamento, reembolso e remarcação antes de ativar.
- Concluir API, persistência, vínculo do provedor e telas de espera/retorno no app. Verificar compatibilidade da atualização com agendas existentes e validar backup/restauração antes de alterar a base de produção.
- Confirmar conta recebedora, regras da agenda local e comportamento no dispositivo que será entregue. Validar assinatura e versão da distribuição real sem colocar segredos ou dados pessoais no Git.
- Não gerar cobrança real nem publicar esta alteração até a aprovação e a validação do fluxo completo.
