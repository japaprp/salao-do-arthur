[CmdletBinding()]
param([switch]$CriarChave, [switch]$SoPrepararChave, [string]$ApiBaseUrl)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (-not $env:LOCALAPPDATA) { throw 'Execute no PowerShell do Windows, no computador responsavel pelo app.' }
$mobile = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath (Join-Path $mobile 'pubspec.yaml') -PathType Leaf)) {
    throw 'Execute este arquivo a partir da copia oficial do projeto.'
}
$localDir = Join-Path $env:LOCALAPPDATA 'BarbeariaDoArthur\Android'
$storeFile = Join-Path $localDir 'arthur-release.p12'
$exists = Test-Path -LiteralPath $storeFile -PathType Leaf
if ($exists -and $CriarChave) { throw 'Ja existe uma chave. Nada foi sobrescrito.' }
if ((-not $exists) -and (-not $CriarChave)) { throw 'Primeira vez: use -CriarChave -SoPrepararChave.' }
if ($SoPrepararChave -and -not $CriarChave) { throw 'Use -SoPrepararChave junto de -CriarChave.' }

if (-not $SoPrepararChave) {
    $parsed = $null
    if ((-not [Uri]::TryCreate($ApiBaseUrl, [UriKind]::Absolute, [ref]$parsed)) -or
        $parsed.Scheme -ne 'https' -or $parsed.IsLoopback -or
        $parsed.UserInfo -or $parsed.Query -or $parsed.Fragment) {
        throw 'Informe a URL HTTPS da API aprovada, usando -ApiBaseUrl.'
    }
    $flutter = Get-Command flutter -CommandType Application -ErrorAction Stop | Select-Object -First 1
}
if ($CriarChave) {
    $keytool = Get-Command keytool -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $keytool -and $env:JAVA_HOME) {
        $path = Join-Path $env:JAVA_HOME 'bin\keytool.exe'
        if (Test-Path -LiteralPath $path -PathType Leaf) {
            $keytool = Get-Command $path -CommandType Application
        }
    }
    if (-not $keytool) { throw 'Nao achei o Java keytool. Configure o JDK do Android Studio.' }
    New-Item -Path $localDir -ItemType Directory -Force | Out-Null
}

$secret = Read-Host 'Senha da chave Android (nao aparece na tela)' -AsSecureString
if ($secret.Length -lt 12) {
    $secret.Dispose()
    throw 'Use uma senha com pelo menos 12 caracteres.'
}
$names = @('ARTHUR_ANDROID_STORE_FILE', 'ARTHUR_ANDROID_STORE_PASSWORD',
    'ARTHUR_ANDROID_KEY_ALIAS', 'ARTHUR_ANDROID_KEY_PASSWORD', 'GRADLE_OPTS')
$original = @{}
foreach ($name in $names) { $original[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }

$pointer = [IntPtr]::Zero
try {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    $env:ARTHUR_ANDROID_STORE_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    $env:ARTHUR_ANDROID_KEY_PASSWORD = $env:ARTHUR_ANDROID_STORE_PASSWORD
    $env:ARTHUR_ANDROID_KEY_ALIAS = 'arthur-release'
    $env:ARTHUR_ANDROID_STORE_FILE = $storeFile
    if ($CriarChave) {
        $confirmation = Read-Host 'Repita a senha para confirmar' -AsSecureString
        $confirmationPointer = [IntPtr]::Zero
        try {
            $confirmationPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($confirmation)
            if ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($confirmationPointer) -cne $env:ARTHUR_ANDROID_STORE_PASSWORD) {
                throw 'As senhas nao coincidem. Nenhuma chave foi criada.'
            }
        } finally {
            if ($confirmationPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($confirmationPointer) }
            $confirmation.Dispose()
        }
        $argsForKeytool = @('-genkeypair', '-storetype', 'PKCS12', '-keystore', $storeFile,
            '-alias', 'arthur-release', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000',
            '-dname', 'CN=Barbearia do Arthur, C=BR',
            '-storepass:env', 'ARTHUR_ANDROID_STORE_PASSWORD', '-keypass:env', 'ARTHUR_ANDROID_KEY_PASSWORD')
        & $keytool.Source @argsForKeytool
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $storeFile -PathType Leaf)) {
            throw 'A criacao da chave falhou. Nenhum app foi publicado.'
        }
        Write-Host "Chave criada localmente em: $storeFile"
        Write-Host 'Faca a copia privada da chave e guarde a senha separadamente.'
    }
    if (-not $SoPrepararChave) {
        $env:GRADLE_OPTS = "$($original['GRADLE_OPTS']) -Dorg.gradle.daemon=false"
        Push-Location $mobile
        try {
            & $flutter.Source build apk --release "--dart-define=API_BASE_URL=$ApiBaseUrl"
            if ($LASTEXITCODE -ne 0) { throw 'O build falhou. Nada foi publicado.' }
            $apk = Join-Path $mobile 'build\app\outputs\flutter-apk\app-release.apk'
            if (-not (Test-Path -LiteralPath $apk -PathType Leaf)) { throw 'O APK nao foi encontrado.' }
            Write-Host "APK gerado: $apk"
            Write-Host 'Valide a assinatura com apksigner antes de entregar.'
        } finally {
            Pop-Location
        }
    }
} finally {
    if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    $secret.Dispose()
    foreach ($name in $names) {
        [Environment]::SetEnvironmentVariable($name, $original[$name], 'Process')
    }
}
