# Correo de PlacetaID (plan de comunicaciones)

Todo sale por la cola (`server/correo/`) y Gmail API. Tope propio de 1.000 al día (200 la primera semana, 500 la segunda),
tramos 700 / 900 / 1.000 y resumen diario a SILP. P0 sale en el acto (un código de 10 minutos no puede esperar al lote).

Mientras Google no esté configurado, el aviso de cuenta Junior y el de contraseña siguen por Resend si tenía variables.

## Puesta en marcha
1. Aplicar `supabase/migrations/20261227_placetaid_v27_correo.sql` en PlacetaID y `0010_auditoria_correo.sql` en SILP.
2. Crear el usuario `id@laplaceta.org`. Activar SPF, DKIM y DMARC en el dominio.
3. En Google Cloud (sin cuenta de facturación): activar Gmail API, pantalla de consentimiento **interna** y un cliente OAuth
   «Aplicación web» con `https://developers.google.com/oauthplayground` como URI de redirección.
4. En OAuth Playground (engranaje: «Use your own OAuth credentials»), autorizar `https://www.googleapis.com/auth/gmail.send`
   entrando como `id@` y copiar el *refresh token*.
5. Variables en Vercel: `CORREO_BUZON=id@laplaceta.org`, `CORREO_GOOGLE_CLIENT_ID`, `CORREO_GOOGLE_CLIENT_SECRET`,
   `CORREO_GOOGLE_REFRESH_TOKEN`, `CORREO_CRON_SECRET` (cadena larga al azar), `SILP_CORREO_TOKEN` (SILP > Auditoría >
   Correo electrónico > Conectar) y, opcionales, `CORREO_TOPE`, `CORREO_RESPONDER_A`, `SILP_CORREO_URL`.
6. Reloj cada 15 minutos. En el SQL de Supabase (extensiones `pg_cron` y `pg_net`), con el secreto real:
   ```sql
   select cron.schedule('correo', '*/15 * * * *', $$
     select net.http_post(url := 'https://placetaid-web-plan2027.vercel.app/api/correo/procesar',
       headers := '{"Authorization":"Bearer SECRETO"}'::jsonb, timeout_milliseconds := 60000) $$);
   ```

## Código de correo en el alta
Se activa con `PLACETAID_V27_REGISTRATION_EMAIL=true`, **después** de que el formulario de alta de la web lo pida:
`GET /api/public/register/key` devuelve `emailRequired`; `POST /api/public/register/email-code {email}` envía el código y
`POST /api/public/register` recibe además `email` y `emailCode`.

## Otra plataforma
Copiar `server/correo/{cola,gmail,limites}.js` y las tres tablas `correo_*` de la migración; `crearCola(supabase)`.
