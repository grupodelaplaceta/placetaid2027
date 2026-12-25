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
        // Cada compilación sube el número: es el que se escribe en SILP para publicar o bloquear.
        val numero = System.getenv("PLACETAID_VERSION_CODE")?.toIntOrNull() ?: 270001
        versionCode = numero
        versionName = "27.0.${numero - 270000}"
        buildConfigField("String", "ORIGEN", "\"${findProperty("ORIGEN") ?: "https://placetaid-web-plan2027.vercel.app"}\"")
        for (nombre in listOf("FCM_APP_ID", "FCM_API_KEY", "FCM_PROJECT_ID", "FCM_SENDER_ID")) buildConfigField("String", nombre, dato(nombre))
    }
    // Para que una versión se instale encima de la anterior las dos tienen que ir firmadas con la misma clave.
    // La clave no está en el repositorio: llega por secreto (ver README). Sin ella, clave de depuración.
    System.getenv("PLACETAID_KEYSTORE")?.takeIf { it.isNotBlank() }?.let { ruta ->
        signingConfigs.create("placeta") {
            storeFile = file(ruta)
            storePassword = System.getenv("PLACETAID_KEYSTORE_PASSWORD")
            keyAlias = "placetaid"
            keyPassword = System.getenv("PLACETAID_KEYSTORE_PASSWORD")
        }
        buildTypes.configureEach { signingConfig = signingConfigs.getByName("placeta") }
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
