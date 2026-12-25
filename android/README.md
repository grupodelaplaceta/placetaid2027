# PlacetaID · app Android (v27)

Primera versión en desarrollo. Kotlin y Jetpack Compose.

| Pestaña | Qué hace | Edad |
| --- | --- | --- |
| Accesos | Aprobar o rechazar inicios de sesión comparando el código | 16+ |
| Códigos | Código del Autentificador, código presencial de un solo uso y dispositivos | 16+ |
| Firmas | Leer, firmar o rechazar documentos | 18+ |
| Votar | Votaciones oficiales de v27 | 18+ |
| Familia | Control parental de las cuentas Junior | 18+ |

Cada decisión pide huella, cara o PIN. La pantalla no se puede capturar. Los menores de 16 no vinculan la app.

## Para que funcione
1. Fusionar esta rama (incluye Control Parental) y aplicar las migraciones `20261225_placetaid_v27_parental.sql` y `20261226_placetaid_v27_app.sql`.
2. Avisos push: crear un proyecto de Firebase con la app `org.laplaceta.placetaid`.
   - En Vercel: `PLACETAID_V27_FCM_SERVICE_ACCOUNT` (JSON de la cuenta de servicio).
   - Al compilar (variables del repositorio en GitHub): `FCM_APP_ID`, `FCM_API_KEY`, `FCM_PROJECT_ID`, `FCM_SENDER_ID`.
3. Visto bueno de protección de datos (y de Firebase como encargado).
4. Firma de publicación.

## Compilar
`./gradlew assembleDebug` (JDK 17 y Android SDK 35). Para otro servidor: `-PORIGEN=https://…`.
GitHub Actions lo compila en cada cambio de `android/`.

## Diseño
El de laplaceta.org (sistema visual 2027): tinta #250e62, morado #6d28d9, papel, roseta; Sora en titulares y Plus Jakarta Sans en texto (OFL), iconos Lucide (ISC). Ver `licencias/`.
Los textos legales son los de la pasarela (`Legal.kt`); «Datos en este móvil» está pendiente de revisión.

## Actualizaciones y versiones bloqueadas

Se gobiernan en SILP: **Innovación > Control de aplicaciones**. El número que se escribe allí es el `versionCode`
(270000 + número de ejecución del flujo `android`; sale en su registro).

Para que una actualización se instale encima de la anterior hace falta una clave de firma fija. Se crea una vez y se
guarda fuera del repositorio:

```bash
keytool -genkeypair -keystore placetaid.keystore -alias placetaid -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 placetaid.keystore   # secreto PLACETAID_KEYSTORE_BASE64
```

La contraseña va en el secreto `PLACETAID_KEYSTORE_PASSWORD`. Si se pierde la clave, habrá que desinstalar para actualizar.

En el servidor de PlacetaID, `PLACETAID_V27_SILP_URL` indica dónde está SILP (por defecto `https://silp-pi.vercel.app`).
