# Entrega da agenda web da Barbearia do Arthur

- A operação pública usa [GitHub Pages](https://japaprp.github.io/salao-do-arthur/) e a API NestJS no Render. O PR [#1](https://github.com/japaprp/salao-do-arthur/pull/1) de conflito de horários já está integrado; o [#2](https://github.com/japaprp/salao-do-arthur/pull/2) de alterações maiores segue separado.
- O cadastro de cliente web utiliza o mesmo endpoint que o aplicativo e não cria conta de administrador. Não foram criadas contas reais para validar o patch.
- A Área do Cliente web passa a consultar os serviços ativos, profissionais e horários na API e registrar a reserva pela mesma operação que o aplicativo usa. Não há horários ou confirmação simulados no código da página.
- A CI testa o contrato da interface sem criar contas, registros ou cobranças em produção. Isso não verifica o fuso do servidor real nem a operação com uma conta do cliente.
- Antes de liberar publicamente o autoagendamento: confirmar horários de trabalho, serviços, preços e fuso da agenda da barbearia; conferir o fluxo com conta autorizada; garantir que o novo deploy do backend não aplique migrações imprevistas ao banco. Pagamento online da lojinha é uma etapa separada: não marcar como pronto sem conferir a conta recebedora e a confirmação pelo provedor.
- A recuperação por link ainda depende de um canal real de entrega (e-mail ou WhatsApp); a interface e a geração do token não comprovam envio no ambiente real.
- Não colocar clientes, reservas, senhas, tokens ou backups reais no repositório público.
