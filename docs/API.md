# Referencia de la API

Base: `/api`. Cuerpos en JSON. Errores de v27: `{ "error": "CODIGO", "message": "texto" }`.

## Pasarela y aplicaciones

| Método y ruta | Autenticación | Uso | Límite / 10 min por IP |
| --- | --- | --- | --- |
| `GET /health` | — | Estado de esquema y configuración | — |
| `GET /public/authorize/preview` | — | Valida `client_id` y callback; devuelve `disclosure` y requisitos | 120 |
| `POST /public/identify` | — | Crea la solicitud; devuelve `requestId`, `pollToken`, método y código | 8 |
| `POST /public/password-authenticate` | DIP + contraseña | Acceso temporal con contraseña | 8 |
| `POST /public/authenticate` | `requestId` + TOTP | Código del Autentificador | 8 |
| `GET /public/auth-requests/:id` | `pollToken` | Consulta y completa la solicitud | — |
| `POST /public/accept-legal` | `pollToken` | Acepta términos y privacidad | — |
| `POST /public/birth-date` | `pollToken` | Registra la fecha de nacimiento (`birthDate`, AAAA-MM-DD) de quien no la tiene. Solo una vez | — |
| `POST /public/consents` | `pollToken` | Decide sobre un dato «Si acepta» | — |
| `POST /public/exchange` | `client_id` + `client_secret` | Canjea el código por las claims | 60 fallos |

### `pollToken`

Se envía en la cabecera `X-PLID-Poll-Token`. Solo lo recibe quien inició la solicitud; no viaja en el QR. Sin él se responde `401 INVALID_POLL_TOKEN`. Una solicitud completada no puede reutilizarse (`410 REQUEST_EXPIRED`); internamente queda con estado `expired`.

### `disclosure`

```json
{ "base": ["login_correct","over_16","over_18","name","surname"],
  "required": ["dip"], "optional": ["email"], "unavailable": [] }
```

### Etapas de respuesta

`waiting`, `legal_required`, `birth_date_required`, `consent_required` (con `fields`), `complete` (con `redirectUrl`) y `denied` (con `reason`).

## Titular con sesión (cookie `plid_v27`)

| Ruta | Uso |
| --- | --- |
| `GET /public/session` | Perfil, permisos e integraciones |
| `PATCH /public/session/consents` | Conceder o revocar. `409 FIELD_REQUIRED` si el dato es obligatorio |
| `POST /public/logout` | Cierra la sesión |

## Dispositivos (móvil y Desktop, con `deviceToken`)

| Ruta | Uso |
| --- | --- |
| `POST /public/auth-requests/:id/approve` · `/deny` | Resolver una solicitud |
| `POST /public/device-legal` | Registrar aceptación legal |
| `POST /public/presentations` | Emitir códigos QR/NFC (60 s, un uso) |
| `POST /public/presentations/verify` | Comprobar DIP + código |
| `GET /public/password-reset/validate` · `POST /public/password-reset` | Enlace de cambio de contraseña (48 h, un uso) |

## Administración (`Authorization: Bearer <token>`)

| Ruta | Uso |
| --- | --- |
| `POST /admin/session` | Cambia la clave por un token de 8 h |
| `GET` / `POST /admin/apps` | Listar y registrar integraciones |
| `PATCH /admin/apps/:id` | `name`, `description`, `category`, `redirect_uris`, `status`, `min_age` (0, 16, 18), `allowed_roles`, `scopes`, `brand_color` |
| `POST /admin/apps/:id/rotate-secret` · `/logo` · `/services` | Secreto, logo y servicios |
| `PATCH /admin/services/:id` | `name`, `description`, `enabled`, `minAge`, `roles` |
| `GET /admin/users` | Directorio (`?q=`) |
| `PATCH /admin/users/:id` · `/personal-data` · `/access/:appId` | Estado, datos y bloqueo por aplicación |
| `POST /admin/users/:id/revoke-sessions` · `/password-reset-link` | Sesiones y recuperación |

`scopes` admite `dip`, `email`, `birthDate`, `phone`, `photo`, `identityVerified` con `true`/`false`; `dip` y `birthDate` admiten además `"required"`. Con `birthDate`, el canje incluye `birth_date` (AAAA-MM-DD); si es obligatoria y no consta, la pasarela la pide antes de seguir. Se guarda el objeto completo: lo omitido queda en `false`.

## Interno y compatibilidad

- `/internal/devices/*` y `/internal/legacy/credentials/import`: servidor a servidor, cabecera `X-PlacetaID-Device-Key`.
- `/auth/fase1`, `/auth/session`, `/mobil/*`: contrato PL26/RSP en `server/legacy/api.js` (cabecera `Deprecation: true`). Los `/admin/documentos*`, `/admin/votaciones*` y `/admin/cambiar-password` usan `x-api-key`.

## Alta pública

`POST /api/public/register` · 10 intentos por hora e IP (en memoria de cada instancia).

Cuerpo: `name`, `surname`, `birthDate` (AAAA-MM-DD), `password`, `encryptedDocument`, `acceptPrivacy: true`. Los términos se aceptan en la pasarela en el primer acceso. Respuesta `201`: `{ "ok": true, "dip": "…" }`.

`encryptedDocument` es el DNI/NIE cifrado con RSA-OAEP (SHA-256), en base64, usando la clave de `GET /api/public/register/key`. El servidor comprueba formato y letra, guarda solo un HMAC-SHA256 y responde `409 DOCUMENT_ALREADY_REGISTERED` si ya existe. No comprueba que el documento exista ni quién es su titular. Requiere la migración `20261202_placetaid_v27_identity_documents.sql`.

Solo responde con CORS a `PLACETAID_V27_REGISTRATION_ORIGINS`. No verifica identidad ni correo: el control de origen no frena peticiones desde un servidor.
