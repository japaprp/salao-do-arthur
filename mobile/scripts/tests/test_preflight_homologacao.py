"""Synthetic tests only; no SDK tools, server, keys or device needed."""
import importlib.util
import io
import subprocess
import unittest
import zipfile
from pathlib import Path
from unittest.mock import MagicMock, patch

FILE = Path(__file__).resolve().parents[1] / "preflight-homologacao.py"
SPEC = importlib.util.spec_from_file_location("preflight_homologacao", FILE)
job = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(job)


def manifest(package=job.TEST_ID, *, label=job.TEST_LABEL, link="", extra=""):
    return (
        f'<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="{package}">'
        f'{extra}<application android:label="{label}">'
        f'<activity>{link}</activity></application></manifest>'
    )


def browsable(scheme):
    return (
        '<intent-filter><action android:name="android.intent.action.VIEW"/>'
        '<category android:name="android.intent.category.BROWSABLE"/>'
        f'<data android:scheme="{scheme}" android:host="payments" android:path="/result"/>'
        '</intent-filter>'
    )


def apk_fixture(entries):
    member = io.BytesIO()
    with zipfile.ZipFile(member, "w") as archive:
        for name, data in entries.items():
            archive.writestr(name, data)
    member.seek(0)
    return member


class OfflinePreflightTest(unittest.TestCase):
    def test_offline_manifest_with_no_callback_or_exclusive_callback(self):
        self.assertEqual(job.inspect_manifest(manifest()), [])
        self.assertEqual(job.inspect_manifest(manifest(link=browsable(job.TEST_CALLBACK))), [])

    def test_production_and_arbitrary_package_rejected(self):
        for pkg in (job.LEGACY_ID, "example.arbitrary"):
            with self.subTest(pkg=pkg):
                self.assertTrue(job.inspect_manifest(manifest(pkg)))

    def test_prod_callback_and_unexpected_links_rejected(self):
        for scheme in (job.LEGACY_CALLBACK, "https"):
            with self.subTest(scheme=scheme):
                self.assertTrue(job.inspect_manifest(manifest(link=browsable(scheme))))

    def test_label_internet_and_firebase_rejected(self):
        self.assertTrue(job.inspect_manifest(manifest(label="@string/app_name")))
        self.assertTrue(job.inspect_manifest(manifest(
            extra='<uses-permission android:name="android.permission.INTERNET"/>')))
        self.assertTrue(job.inspect_manifest(manifest(
            link='</activity><provider android:name="com.google.firebase.provider.FirebaseInitProvider"/><activity>')))

    def test_google_resources_in_both_string_encodings_rejected(self):
        for enc in ("utf-8", "utf-16-le"):
            with self.subTest(enc=enc):
                self.assertTrue(job.inspect_resources(apk_fixture({
                    "resources.arsc": "google_app_id".encode(enc)})))
        self.assertEqual(job.inspect_resources(apk_fixture({"resources.arsc": b"fixture"})), [])
        self.assertTrue(job.inspect_resources(apk_fixture({"classes.dex": b"fixture"})))

    def test_source_fails_closed_for_fallback_and_missing_overlay(self):
        src = MagicMock(spec=Path)
        app = src.__truediv__.return_value
        file = app.__truediv__.return_value
        file.read_text.side_effect = [
            "applicationId = \"" + job.LEGACY_ID + "\"",
            'return localApiBaseUrl;',
            f'android:scheme="{job.LEGACY_CALLBACK}"',
        ]
        file.is_file.side_effect = [True, False]
        src.__truediv__.return_value.read_text = file.read_text
        app.rglob.return_value = []
        got = job.inspect_sources(src)
        self.assertEqual(len(got), 3)
        self.assertTrue(any("fallback" in item for item in got))

    @patch.object(job.subprocess, "run")
    def test_invalid_signature_stops_before_apkanalyzer(self, run):
        run.side_effect = subprocess.CalledProcessError(1, ["apksigner", "verify"])
        with self.assertRaises(subprocess.CalledProcessError):
            job.inspect_signed_apk(Path("synthetic.apk"))
        self.assertEqual(run.call_count, 1)


if __name__ == "__main__":
    unittest.main()
