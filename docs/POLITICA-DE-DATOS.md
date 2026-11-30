# Política de datos y DIP obligatorio

Se configura por aplicación en **Administración → Aplicaciones → ficha → Datos de la identidad**.

## Modos

| Modo en el panel | Valor en `scopes` | ¿Se pide permiso? | ¿Se envía? |
| --- | --- | --- | --- |
| Nunca | `false` | No | No |
| Si acepta | `true` | Sí | Solo si el titular lo permite |
| **Obligatorio** (solo DIP) | `"required"` | **No** | **Siempre** |

Datos con política: DIP, correo electrónico e identidad verificada. Teléfono y fotografía no se transmiten en v27.

## Qué ocurre con «DIP → Obligatorio»

- El DIP se incluye en cada canje, sin pantalla de consentimiento.
- Un rechazo o revocación anterior no lo retiene.
- La pasarela lo anuncia **antes** de identificarse: «obligatorio: se envía siempre».
- El titular no puede revocarlo; en «Mis permisos» figura como obligatorio. Su alternativa es no continuar el acceso.
- Cada envío genera un evento `required_data_disclosed` en `plid_v27_audit` (titular, aplicación, campos y solicitud, sin el valor del DIP).
- El cambio de política genera `integration_policy_updated` con los modos guardados.

Se aplica a los accesos que se completen a partir del cambio. Volver a «Si acepta» recupera los consentimientos guardados; lo que la aplicación ya recibió no se puede retirar desde PlacetaID.

## Antes de activarlo

Al no haber consentimiento, el envío necesita otra base que lo justifique (por ejemplo, que el servicio no pueda prestarse sin el DIP). Conviene que el responsable de protección de datos la deje por escrito, en especial si la aplicación la usan menores (Placeta Junior).

Los textos de términos y privacidad de la pasarela ya describen la excepción, pero la versión legal sigue siendo `v27-2026-10`: quien ya aceptó no vuelve a aceptar. Si se quiere una nueva aceptación hay que cambiar la versión a la vez en `server/api.js`, `src/App.tsx` y las aplicaciones móvil y Desktop, que si no recibirán `LEGAL_VERSION_OUTDATED`.
