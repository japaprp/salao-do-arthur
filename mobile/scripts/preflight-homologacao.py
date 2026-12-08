#!/usr/bin/env python3
"""Read-only Arthur offline Android preflight. No device or network access."""
import argparse
import re
import subprocess
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

LEGACY_ID = "com.barbeariadoartur.barbearia_do_artur_mobile"
TEST_ID = LEGACY_ID + ".homologacao"
TEST_LABEL = "Arthur · Homologação"
LEGACY_CALLBACK = "barbeariadoartur"
TEST_CALLBACK = "barbeariadoarthurhomologacao"
ANDROID = "{http://schemas.android.com/apk/res/android}"
FIREBASE_XML = re.compile(
    r"firebase|google_app_id|gcm_defaultsenderid|com\.google\.android\.c2dm", re.I
)
FIREBASE_RESOURCES = ("google_app_id", "gcm_defaultSenderId", "google_api_key")


def inspect_manifest(text):
    """Inspect a merged APK manifest, not a manifest template."""
    root = ET.fromstring(text)
    findings = []
    if root.tag != "manifest" or root.get("package") != TEST_ID:
        findings.append("O ID do pacote não é o ID exclusivo de homologação.")
    apps = root.findall("application")
    if len(apps) != 1 or apps[0].get(ANDROID + "label") != TEST_LABEL:
        findings.append("O rótulo literal Arthur · Homologação não está confirmado.")
    if any(p.get(ANDROID + "name") == "android.permission.INTERNET"
           for p in root if p.tag.startswith("uses-permission")):
        findings.append("O APK declara INTERNET; este preflight é somente offline.")
    if FIREBASE_XML.search(text):
        findings.append("O manifesto contém marcador de Firebase/push.")
    for f in root.iter("intent-filter"):
        browsable = any(c.get(ANDROID + "name") == "android.intent.category.BROWSABLE"
                        for c in f.findall("category"))
        data = f.findall("data")
        if any(d.get(ANDROID + "scheme", "").lower() == LEGACY_CALLBACK for d in data):
            findings.append("O APK ainda pode receber o retorno do pagamento do app legado.")
        if browsable and (len(data) != 1 or any(
            d.attrib != {ANDROID + "scheme": TEST_CALLBACK,
                         ANDROID + "host": "payments", ANDROID + "path": "/result"}
            for d in data
        )):
            findings.append("Existe um link externo que não é o callback exclusivo de teste.")
    return findings


def inspect_sources(root):
    """Conservative source gate; the merged manifest remains mandatory for an APK."""
    app = root / "mobile/android/app"
    gradle = (app / "build.gradle.kts").read_text(encoding="utf-8")
    environment = (root / "mobile/lib/core/config/app_environment.dart").read_text(encoding="utf-8")
    if not (app / "src/main/AndroidManifest.xml").is_file():
        raise FileNotFoundError("AndroidManifest.xml não encontrado")
    findings = []
    if not re.search(r'\bapplicationIdSuffix\s*=\s*"\.homologacao"', gradle):
        findings.append("Nenhum sufixo Android .homologacao explícito no Gradle.")
    # Presence, not contents. Never read a local Google services configuration.
    if any(app.rglob("google-services.json")):
        findings.append("Existe configuração Google dentro do módulo Android.")
    if "return androidEmulatorApiBaseUrl;" in environment or "return localApiBaseUrl;" in environment:
        findings.append("Há fallback local no código da API; sua exclusão no build não foi comprovada.")
    manifest = (app / "src/main/AndroidManifest.xml").read_text(encoding="utf-8")
    if LEGACY_CALLBACK in manifest and not (app / "src/homologacao/AndroidManifest.xml").is_file():
        findings.append("Callback legado sem sobreposição declarada para homologação.")
    return findings


def inspect_resources(apk):
    findings = []
    with zipfile.ZipFile(apk) as archive:
        if any(p.name.lower() == "google-services.json"
               for p in map(Path, archive.namelist())):
            findings.append("O APK incorpora configuração Google.")
        if archive.namelist().count("resources.arsc") != 1:
            return findings + ["Tabela de recursos única não encontrada no APK."]
        if archive.getinfo("resources.arsc").file_size > 32 * 1024 * 1024:
            return findings + ["Tabela de recursos acima do limite do preflight."]
        raw = archive.read("resources.arsc")
        if any(key.encode("utf-8") in raw or key.encode("utf-16-le") in raw
               for key in FIREBASE_RESOURCES):
            findings.append("O APK incorpora marcadores de recursos do Google/Firebase.")
    return findings


def inspect_signed_apk(apk):
    subprocess.run(["apksigner", "verify", str(apk)], check=True, timeout=30,
                   stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    output = subprocess.run(["apkanalyzer", "manifest", "print", str(apk)],
                            check=True, timeout=30, text=True, encoding="utf-8",
                            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return inspect_manifest(output.stdout) + inspect_resources(apk)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-root", type=Path, required=True)
    parser.add_argument("--apk", type=Path)
    args = parser.parse_args(argv)
    try:
        findings = inspect_sources(args.source_root)
        if args.apk is None:
            findings.append("APK assinado e manifesto final ainda não inspecionados.")
        elif not findings:
            findings.extend(inspect_signed_apk(args.apk.resolve(strict=True)))
    except (OSError, RuntimeError, subprocess.SubprocessError, ET.ParseError, zipfile.BadZipFile):
        print("BLOQUEADO: não foi possível concluir a inspeção offline.", file=sys.stderr)
        return 2

    if findings:
        for finding in findings:
            print(f"BLOQUEADO: {finding}", file=sys.stderr)
        return 2
    print("PASS limitado: verificações offline passaram. Não autoriza instalação, "
          "não valida um servidor de teste e não comprova a origem da assinatura.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
