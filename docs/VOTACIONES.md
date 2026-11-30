# Votaciones oficiales

## Puesta en marcha

Aplica `supabase/migrations/20261130_placetaid_v27_elections.sql` y comprueba que `GET /api/health` responde `"ok": true`.

## Categorías

La regla vive en `server/categories.js`. Una persona puede estar en varias.

| Categoría | Número | Censo | Voto |
| --- | --- | --- | --- |
| Generales | GE | Todas las identidades activas | Secreto |
| Usuario Pleno | UP | 18 años o más | Secreto |
| Joven | JV | De 16 a 31 años, ambos incluidos | Secreto |
| Junior | JR | Menores de 16 | Secreto |
| Junta | JU | Rol `administrador` o `moderador` | Nominal |

Sin fecha de nacimiento ni edad registrada, solo se puede estar en Generales y Junta.

## Ciclo de una votación

1. **Borrador** (Administración → Votaciones): categoría, tipo (entre 2 y 12 propuestas, o consulta Sí/No), cierre y, en cada propuesta, quién la propone. Siempre existe el voto en blanco.
2. **Apertura**: se anota el tamaño del censo y se genera el código de verificación. La papeleta ya no se puede editar.
3. **Voto**: el titular entra con su DIP (sin venir desde otra aplicación) y abre «Votaciones» (`/?votar`). Papeleta → sobre → urna → justificante.
4. **Cierre**: manual o al llegar la fecha. Hasta entonces nadie ve resultados, tampoco Administración; solo cuántas personas han votado.
5. **Acta de escrutinio**: censo, participación, votos y, en la Junta, la lista nominal. Se imprime o guarda como PDF desde el navegador.

La elegibilidad se comprueba al votar. El censo del acta es la foto de la apertura: si después cambian edades, roles o altas, los votantes pueden no cuadrar exactamente con él.

## Secreto del voto

- La participación (quién) y las papeletas (qué) están en tablas distintas, sin hora ni referencia común. Fuera de la Junta la papeleta no guarda nombre.
- El justificante acredita la participación, no el sentido del voto.

Límites:

- Quien administre la base de datos podría intentar correlacionar por orden físico de inserción o registros de Supabase. No es voto criptográfico.
- Con un censo muy pequeño o unanimidad, el propio resultado revela el voto.
- La Administración controla el censo (edades y roles).

## Verificación

El código de 12 caracteres es un HMAC del contenido de la papeleta con `PLID27_SESSION_SECRET`. En `/?verificar=CÓDIGO` cualquiera puede comprobar que esos datos no cambiaron desde la apertura. No certifica los resultados ni un PDF concreto: hay que comparar lo impreso con lo que muestra la web. Si se cambia el secreto, los códigos antiguos dejan de validar.

## API

| Método y ruta | Acceso |
| --- | --- |
| `GET /api/public/elections` | Sesión web: censo y votaciones propias |
| `GET /api/public/elections/:id` | Sesión web y censo; resultados si está cerrada |
| `POST /api/public/elections/:id/vote` `{choice}` | Sesión web y censo |
| `GET /api/public/elections/verify/:code` | Público |
| `GET, POST /api/admin/elections` | Administración |
| `POST /api/admin/elections/:id/open` y `/close` | Administración |
| `DELETE /api/admin/elections/:id` | Administración, solo borradores |

## Votaciones antiguas (PL26/RSP)

Siguen en sus tablas y la aplicación móvil actual **no muestra las nuevas**. Cambios: usan las mismas categorías; el detalle ya no expone votos individuales salvo en la Junta (dispositivo vinculado de un miembro, o `x-api-key`); las listas no devuelven destinatarios; y `verificar` exige el dispositivo del propio titular. Un cliente antiguo que dependiera de esos datos debe actualizarse.
