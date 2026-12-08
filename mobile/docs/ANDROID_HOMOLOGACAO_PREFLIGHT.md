# Preflight Android — Arthur · Homologação (offline)

Esta branch não cria uma variante, não gera APK e não altera o app publicado. O comando é um bloqueio conservador: se algo estiver ausente ou ambíguo, retorna 2. A situação esperada no PR #4 original é **BLOQUEADO**.

Da raiz do repositório:

```sh
python3 mobile/scripts/preflight-homologacao.py --source-root .
python3 -B -m unittest discover -s mobile/scripts/tests -p 'test_preflight_homologacao.py'
```

Para um APK de teste **já existente e de origem conhecida**, com `apksigner` e `apkanalyzer` do Android SDK no PATH:

```sh
python3 mobile/scripts/preflight-homologacao.py --source-root . --apk /caminho/para/homologacao.apk
```

O comando verifica primeiro o código-fonte. A variante precisa declarar sufixo `.homologacao`, cobrir o retorno do app legado e não carregar configuração Google ou fallbacks locais que o verificador não consegue distinguir. O verificador olha a presença do `google-services.json`, sem ler o conteúdo. Em seguida exige assinatura tecnicamente válida, ID exclusivo, rótulo literal `Arthur · Homologação`, ausência de INTERNET e ausência de marcadores conhecidos de Firebase. Não aceita callback de pagamentos do app anterior: nenhum link BROWSABLE é necessário para um teste offline; se existir um, deve ser somente `barbeariadoarthurhomologacao://payments/result`. Valida o manifesto final, não apenas os templates do código-fonte.

Um PASS comprova apenas esses sinais no artefato analisado. Não autentica o proprietário da assinatura, não comprova a origem do pacote, não inspeciona o código compilado, não testa a instalação, não valida uma API de homologação nem autoriza checkout, pagamentos, agenda, Firebase ou produção. Não use como homologação de rede. O fluxo com servidor, provedor de pagamento e dados de teste exige validação separada. Não execute contra APK de origem desconhecida.
