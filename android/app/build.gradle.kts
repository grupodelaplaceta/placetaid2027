plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Datos públicos del proyecto de Firebase. Sin ellos la app compila y funciona, pero sin avisos push.
fun dato(nombre: String) = "\"" + (System.getenv(nombre) ?: (findProperty(nombre) as String?) ?: "") + "\""

android {
    namespace = "org.laplaceta.placetaid"
    compileSdk = 35
    defaultConfig {
        applicationId = "org.laplaceta.placetaid"
        minSdk = 26
        targetSdk = 35
        versionCode = 270001
        versionName = "27.0.0-dev"
        buildConfigField("String", "ORIGEN", "\"${findProperty("ORIGEN") ?: "https://placetaid-web-plan2027.vercel.app"}\"")
        for (nombre in listOf("FCM_APP_ID", "FCM_API_KEY", "FCM_PROJECT_ID", "FCM_SENDER_ID")) buildConfigField("String", nombre, dato(nombre))
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

// AndroidX y Firebase Messaging (Apache 2.0; usa Google Play Services). Sin analítica ni publicidad.
dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.animation:animation")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.biometric:biometric:1.1.0")
    implementation("androidx.fragment:fragment-ktx:1.8.5")
    implementation("com.google.firebase:firebase-messaging:24.1.0")
}
