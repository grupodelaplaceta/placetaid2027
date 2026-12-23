# Seguridad

## Garantías de la pasarela

- Códigos de autorización de un solo uso, 90 s; se guarda solo su hash, igual que el del `client_secret`.
- Cada solicitud produce un único código o sesión y exige `pollToken`.
- Política de datos con fallo cerrado: un valor desconocido equivale a «Nunca».
- Secretos TOTP cifrados con AES-256-GCM.
- Cabeceras de seguridad (CSP, sin marcos, sin `Referer`) en la web y la API, y respuestas de la API sin caché.
- Los cambios de servicios se validan campo a campo.
- Las tablas v27 definidas en las migraciones activan RLS y retiran el acceso a `anon`/`authenticated`.

## Votaciones

Corregido: ya no se puede consultar sin autenticación cómo votó un DIP, salvo lo que ve la Junta en sus propias votaciones. Garantías y límites del voto en [VOTACIONES.md](VOTACIONES.md).

## Riesgos pendientes

Detectados al revisar el código y **no corregidos**, porque cambiarlos puede romper las aplicaciones móvil, Desktop o RSP. Por orden de prioridad:

| # | Riesgo | Dónde |
| --- | --- | --- |
| 1 | Sin autenticación, un DIP devuelve nombre, rol, edad y estado | `GET /mobil/status/:dip`, `/mobil/votaciones/pendientes/:dip` |
| 2 | Cualquiera puede crear solicitudes y notificaciones a un DIP | `POST /mobil/request` |
| 3 | El token de dispositivo lo elige el cliente (`deviceId`, mínimo 16 caracteres) | `POST /mobil/register` |
| 4 | La verificación de presentaciones no autentica al lector | `POST /public/presentations/verify` |
| 5 | El token de Administración vive en `localStorage` y es de clave única, sin usuarios individuales | Consola |
| 6 | Los límites de intentos son en memoria: en serverless no se comparten entre instancias | Toda la API |
| 7 | No hay PKCE (existen las columnas, pero no se usa) | Flujo de autorización |

## Cuentas de menores

Las cuentas de menores de 18 años, y las que no tienen edad registrada, solo sirven para identificarse en una aplicación desde la pasarela. El servidor no les crea sesión de titular y rechaza con `MINOR_GATEWAY_ONLY` las sesiones anteriores. Por ello no acceden al DIP digital, a sus datos ni a las votaciones web.
