# Entrega Android · Barbearia do Artur

## Identidade e status

- Identificador existente: `com.barbeariadoartur.barbearia_do_artur_mobile`. Não alterar antes de conferir se o app já foi distribuído com esse identificador.
- Nome Android: Barbearia do Artur.
- O Gradle não usa mais a chave de debug para release. Os builds de debug continuam funcionando sem chave de produção.
- O responsável confirmou que ainda não houve APK ou distribuição anterior: será a primeira assinatura.
- **Configuração pronta não significa app assinado.** A chave deve ser fornecida por quem é responsável pela distribuição. Este procedimento não registra chave real nem publica o app.

## 1. Providenciar a assinatura

Em um computador de confiança, copiar `mobile/android/key.properties.example` para `mobile/android/key.properties`. Preencher `storeFile`, `storePassword`, `keyAlias` e `keyPassword`. Use um caminho absoluto para a chave; no Windows, prefira barras `/`, como `C:/Users/.../upload.jks`.

Se já existe release para o mesmo app, conferir a identidade de assinatura antes de criar outra chave. Para distribuição direta, uma atualização deve usar a mesma assinatura do APK já instalado. Com Play App Signing, o AAB é assinado com a chave de upload autorizada pela Play Console; o Google assina o APK distribuído aos usuários com a chave do app.

Se ainda não há chave e a pessoa responsável optar por criar a primeira, seguir a [documentação oficial de release Android do Flutter](https://docs.flutter.dev/deployment/android). Fazer cópia de segurança criptografada e manter acesso sob controle. **Não enviar a chave nem as senhas por chat ou colocá-las no Git.** Os arquivos locais de assinatura são ignorados.

### Opção Windows: sem preencher `key.properties`

Na pasta `mobile` da cópia oficial, a pessoa responsável pela parte técnica pode rodar:

```powershell
.\scripts\preparar-release-android.ps1 -CriarChave -SoPrepararChave
```

A senha é pedida e confirmada sem aparecer na tela. A chave fica fora do repositório e não pode ser sobrescrita pelo assistente. Faça a cópia privada antes de distribuir qualquer APK. Quando a API estiver aprovada, gere o APK na mesma máquina com `.\scripts\preparar-release-android.ps1 -ApiBaseUrl <URL HTTPS aprovada terminando em /api>`. O comando não publica o app; valide a assinatura conforme a seção 3.

## 2. Ganhar confiança antes de gerar o arquivo

- Confirmar a URL HTTPS definitiva da API. Não embutir segredos no `--dart-define`.
- Validar as alterações no banco em ambiente isolado, com backup e restauração comprovados, antes de aplicar migrações reais.
- Conferir agenda no fuso da barbearia e a conta de produção que recebe o sinal. O app não deve confirmar horário apenas porque voltou da tela de pagamento.
- Revisar o aviso de cancelamento e a política de privacidade.
- Conferir ícone, splash, nome e número de versão antes da entrega. Para enviar atualização, usar número de build superior ao anterior.

## 3. Gerar e verificar sem publicar automaticamente

Na pasta `mobile`, com o Flutter configurado e usando a URL de produção aprovada:

```sh
flutter pub get
flutter analyze --no-fatal-infos
flutter test
flutter build apk --release --dart-define=API_BASE_URL=https://api.seudominio.com/api
flutter build appbundle --release --dart-define=API_BASE_URL=https://api.seudominio.com/api
```

- **APK para instalar diretamente:** `build/app/outputs/flutter-apk/app-release.apk`.
- **AAB para Play Console:** `build/app/outputs/bundle/release/app-release.aab`. AAB não é instalado diretamente.
- Validar o APK com `apksigner verify --verbose --print-certs build/app/outputs/flutter-apk/app-release.apk` e comparar o SHA-256 do certificado com o certificado autorizado para esse canal. Para o AAB, usar `jarsigner -verify -verbose -certs build/app/outputs/bundle/release/app-release.aab`; validar a integridade e confirmar que o certificado de upload é o esperado.
- Instalar somente após autorização, no Android indicado pelo Arthur. Conferir login, gestão simples, consulta da agenda, pagamento do sinal, confirmação e saldo, sem usar agenda ou pagamento de cliente por engano. Se a entrega escolher a Play Store, conferir a conta, a listagem, a política de privacidade, segurança dos dados e permissões antes do envio.

Referência de verificação: [Android apksigner](https://developer.android.com/tools/apksigner).
