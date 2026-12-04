# Primeira entrega do app ao Arthur

**Combinado:** Arthur é o recebedor no Mercado Pago. Esta é a primeira distribuição Android; não existe APK anterior para reaproveitar assinatura. O cliente usa o app, não a versão web.

## O Arthur faz apenas isto

No computador, entra pessoalmente na conta dele e abre **Suas integrações**, pelo [guia oficial do Mercado Pago](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/go-to-production). Autoriza o que o painel pedir, inclusive eventual confirmação de identidade. Em seguida, confirma que a aplicação é da conta dele. Não precisa instalar programas de desenvolvimento nem abrir o Render. Não compartilhar senha, código, chave nem print da tela de credenciais.

## A pessoa responsável pela parte técnica faz o restante

1. Preparar a [primeira assinatura Android](ANDROID_RELEASE_CHECKLIST.md) em uma máquina combinada com o Arthur. Manter a chave e a cópia de segurança sob controle dele. No Windows, o assistente local pede a senha sem exibi-la e impede sobrescrever uma chave existente.
2. Verificar o [backup e a restauração da base real](../../ops/deploy/DATABASE_BACKUP_RESTORE.md). Não fazer merge ou deploy enquanto o Render puder iniciar migração automaticamente sem a janela aprovada.
3. Depois da validação da aplicação, configurar a conta do Arthur e as notificações pelo acesso seguro autorizado. Access Token e segredo de notificação ficam nas variáveis protegidas do servidor, nunca no aplicativo, em comandos compartilhados ou no Git. Se for preparar variáveis sem publicar, não selecionar opções que façam deploy: [opções do Render](https://render.com/docs/configure-environment-variables).
4. Gerar o primeiro APK de release, validar a assinatura e instalar no Android escolhido pelo Arthur. Só liberar cobranças após conferir a conta recebedora e o fluxo de pagamento e agenda. O sinal fica desligado até lá.

A primeira entrega pode ser por APK ao Arthur, sem contratar loja ou plano pago. O computador é usado para preparar o app; o teste final é no celular.
