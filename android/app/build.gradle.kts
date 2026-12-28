plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.ilgu.readinglog"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.ilgu.readinglog"
        minSdk = 26
        targetSdk = 35
        // 빌드마다 versionCode가 자동 증가해 기존 설치 앱 삭제 없이 덮어쓰기 업데이트 가능
        // 1.1.x: 왓챠피디아 전용 최상위 네이티브 WebView(로그인 유지) 추가 — 서명키는 그대로 유지
        val runNumber = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 0
        versionCode = 1000 + runNumber
        versionName = "1.1.${runNumber}"
    }

    val keystorePath = System.getenv("READINGLOG_KEYSTORE_PATH") ?: "readinglog-signing.p12"
    val keystorePassword = System.getenv("READINGLOG_KEYSTORE_PASSWORD") ?: ""
    val keyAliasVal = System.getenv("READINGLOG_KEY_ALIAS") ?: "readinglog"
    val keyPasswordVal = System.getenv("READINGLOG_KEY_PASSWORD") ?: keystorePassword
    val hasReleaseKeystore = file(keystorePath).exists() && keystorePassword.isNotBlank()

    signingConfigs {
        if (hasReleaseKeystore) {
            create("readinglogRelease") {
                storeFile = file(keystorePath)
                storeType = "PKCS12"
                storePassword = keystorePassword
                keyAlias = keyAliasVal
                keyPassword = keyPasswordVal
            }
        }
    }

    buildTypes {
        getByName("debug") {
            if (hasReleaseKeystore) {
                signingConfig = signingConfigs.getByName("readinglogRelease")
            }
        }
        release {
            isMinifyEnabled = false
            if (hasReleaseKeystore) {
                signingConfig = signingConfigs.getByName("readinglogRelease")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
}
