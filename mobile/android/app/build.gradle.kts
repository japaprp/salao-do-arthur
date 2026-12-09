import java.util.Properties

plugins {
    id("com.android.application")
    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

val releaseKeyProperties = Properties()
val releaseKeyPropertiesFile = rootProject.file("key.properties")
if (releaseKeyPropertiesFile.isFile) {
    releaseKeyPropertiesFile.inputStream().use { releaseKeyProperties.load(it) }
}

val localSigningVariables = mapOf(
    "storeFile" to "ARTHUR_ANDROID_STORE_FILE",
    "storePassword" to "ARTHUR_ANDROID_STORE_PASSWORD",
    "keyAlias" to "ARTHUR_ANDROID_KEY_ALIAS",
    "keyPassword" to "ARTHUR_ANDROID_KEY_PASSWORD",
)

fun releaseSigningValue(name: String): String? {
    val environmentValue = localSigningVariables[name]?.let { System.getenv(it) }
    return environmentValue?.takeIf { it.isNotBlank() }
        ?: releaseKeyProperties.getProperty(name)?.takeIf { it.isNotBlank() }
}

val releaseStoreFile = releaseSigningValue("storeFile")?.let { rootProject.file(it) }
val verifyReleaseSigning by tasks.registering {
    group = "verification"
    description = "Checks that the owner's Android release signing configuration is present."
    doLast {
        val missing = listOf("storeFile", "storePassword", "keyAlias", "keyPassword")
            .filter { releaseSigningValue(it) == null }
        if (missing.isNotEmpty() || releaseStoreFile?.isFile != true) {
            throw GradleException(
                "Assinatura de release ausente ou incompleta. " +
                    "Configure android/key.properties com a chave do proprietário. " +
                    "Consulte mobile/docs/ANDROID_RELEASE_CHECKLIST.md."
            )
        }
    }
}

// A missing key must not block debug, analysis or unit tests, but no supported
// release command should silently emit or fall back to a debug-signed artifact.
val releaseArtifactTasks = setOf(
    "assembleRelease", "bundleRelease", "packageRelease", "packageReleaseBundle",
    "signReleaseBundle", "validateSigningRelease", "installRelease",
)
tasks.configureEach {
    if (name in releaseArtifactTasks) {
        dependsOn(verifyReleaseSigning)
    }
}

android {
    namespace = "com.barbeariadoartur.barbearia_do_artur_mobile"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_17.toString()
    }

    defaultConfig {
        applicationId = "com.barbeariadoartur.barbearia_do_artur_mobile"
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        create("release") {
            storeFile = releaseStoreFile
            storePassword = releaseSigningValue("storePassword")
            keyAlias = releaseSigningValue("keyAlias")
            keyPassword = releaseSigningValue("keyPassword")
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.getByName("release")
        }
    }
}

flutter {
    source = "../.."
}
