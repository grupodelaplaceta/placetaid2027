# Operación y despliegue

## Variables de entorno

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `SUPABASE_URL` | Sí | Proyecto Supabase |
| `SUPABASE_SERVICE_KEY` | Sí | Clave de servicio (solo servidor, nunca la `anon`) |
| `PLID27_SESSION_SECRET` | Sí, ≥ 32 | Sesiones, `pollToken` y huellas. Más corto: no se permite iniciar sesión |
| `PLID27_ENCRYPTION_KEY` | Sí, ≥ 32 | Cifrado de secretos TOTP. No cambiarla sin volver a cifrar |
| `PLACETAID_V27_ADMIN_KEY` | Sí | Consola de Administración (y API legacy si no hay `PLACETAID_ADMIN_KEY`) |
| `PLACETAID_V27_DEVICE_KEY` | Para móvil/PL26, ≥ 32 | Compartida solo con el servidor heredado |
| `PLACETAID_V27_LEGACY_AUTH_URL` | No | Por defecto `https://id.laplaceta.org` |
| `PLACETAID_V27_PASSWORD_LOGIN_ENABLED` | No | `false` desactiva el acceso con contraseña |
| `PUBLIC_BASE_URL` | Recomendada | Origen usado en los enlaces de cambio de contraseña |
| `TRUST_PROXY` | Con `npm start` tras un proxy | Número de proxies. En Vercel es automático |
| `API_PORT`, `NODE_ENV` | No | `production` marca la cookie como `Secure` |

En local, si faltan las de Supabase, se leen de `PLID27_ENV_FILE` (por defecto `../rsp-web/server/.env`).

## Migraciones

Ejecuta en el SQL Editor de Supabase, en este orden:

1. `20261004_placetaid_v27.sql`
2. `20261005_placetaid_v27_app_branding_password_auth.sql`
3. `20261005_placetaid_v27_explicit_dip_consent.sql`
4. `20261006_placetaid_v27_repair_missing_tables.sql`
5. `20261007_placetaid_legacy_rsp.sql`
6. `20261008_placetaid_password_reset_links.sql`
7. `20261009_placetaid_v27_presentations.sql`
8. `20261130_placetaid_v27_elections.sql` (votaciones; sin ella `/api/health` indica migración pendiente)

El DIP obligatorio **no necesita migración**: se guarda en el campo `scopes` existente.

## Comprobación tras desplegar

1. `GET /api/health`: `ok: true` y `securityConfigured: true`.
2. Un acceso completo desde una aplicación de prueba, incluido el canje.
3. En su ficha, **DIP → Obligatorio**: el canje devuelve `claims.dip` sin pedir permiso.

## Métodos de autenticación y migración PL26

Cada titular necesita un dispositivo v27 vigente en `plid_v27_devices` (`mobile`, `desktop` o `authenticator`); para TOTP, además un autenticador activo en `plid_v27_authenticators`. El DIP por sí solo nunca inicia sesión.

El acceso temporal con contraseña consulta PL26 por HTTPS, importa el perfil si falta y actualiza el hash bcrypt. Si PL26 no responde, solo vale un hash ya importado.

Desde `plid26-main` (otro repositorio):

- `npm run migrate:legacy-v27` (simulación) y después `-- --apply`: transfiere hashes bcrypt, enlaza por DIP y mantiene bloqueos.
- `npm run migrate:methods-v27 -- --apply`: dispositivos activos y TOTP verificados.

Configura allí `PLACETAID_V27_API_URL` y la misma `PLACETAID_V27_DEVICE_KEY`. Los dispositivos ya vinculados deben registrarse de nuevo una vez.

## Problemas frecuentes

| Respuesta | Causa |
| --- | --- |
| `SCHEMA_MIGRATION_REQUIRED` / `SCHEMA_OUTDATED` | Falta una migración; mira `missingTables` en `/health` |
| `SESSION_SECRET_NOT_CONFIGURED` | `PLID27_SESSION_SECRET` ausente o corto |
| `INVALID_POLL_TOKEN` | Cliente antiguo en caché: recargar la página |
| `NO_ACTIVE_METHOD` | El titular no tiene dispositivo vigente |
| `APP_NOT_AUTHORIZED` | Aplicación sin autorizar o callback distinto del registrado |

## Foto del DIP

Aplica `supabase/migrations/20261201_placetaid_v27_photos.sql`. La foto se sube en Administración → Usuarios → ficha → Foto del DIP. Se guarda como JPEG (máximo 150 KB) y solo la reciben Administración y el propio titular.
