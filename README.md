# PlacetaID v27 · Plan 2027

Pasarela de identificación de La Placeta: autentica a un titular y entrega a cada aplicación autorizada solo los datos que su política permite. Incluye la consola de Administración y una capa de compatibilidad con PL26.

**Stack:** React 18 + Vite (cliente), Express 5 (API), Supabase (datos), Vercel (despliegue).

## Documentación

| Documento | Para quién |
| --- | --- |
| [Integrar una aplicación](docs/INTEGRACION.md) | Equipos que añaden «Entrar con PlacetaID» |
| [Política de datos y DIP obligatorio](docs/POLITICA-DE-DATOS.md) | Administración |
| [Referencia de la API](docs/API.md) | Desarrollo |
| [Votaciones oficiales](docs/VOTACIONES.md) | Junta Electoral y desarrollo |
| [Operación y despliegue](docs/OPERACION.md) | Quien despliega y mantiene |
| [Seguridad y riesgos pendientes](docs/SEGURIDAD.md) | Responsables del servicio |
| [Cambios](CHANGELOG.md) | Todos |

## Puesta en marcha

Requiere Node 22 o posterior y un proyecto Supabase que ya tenga la tabla `public.solicitantes`.

```bash
cp .env.example .env     # y rellena las variables
npm install
npm run dev              # API en :4174 y cliente Vite con proxy a /api
```

Antes del primer acceso aplica las [migraciones](docs/OPERACION.md#migraciones) y comprueba que `GET /api/health` responde `"ok": true` y `"securityConfigured": true`.

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | API y cliente en desarrollo |
| `npm test` | Pruebas unitarias y de la pasarela (usan un Supabase simulado) |
| `npm run typecheck` | Comprobación de tipos del cliente |
| `npm run build` | Tipos y compilación en `dist/` |
| `npm start` | Sirve API y `dist/` en un único proceso |

## Estructura

```text
api/index.js          Entrada serverless (Vercel)
server/app.js         Aplicación Express compartida
server/api.js         Pasarela, canje y Administración
server/elections.js   Votaciones, censo y escrutinio
server/categories.js  Quién vota en cada categoría
server/disclosure.js  Qué datos protegidos se entregan (única fuente de verdad)
server/security.js    Cifrado, TOTP, sesiones y tokens
server/legacy/        Compatibilidad con PL26, móvil y RSP
src/                  Cliente React
supabase/migrations/  Esquema
```

## Qué es persistente

- En Supabase: catálogo, credenciales de aplicación, reglas de acceso, identidades, sesiones, aceptaciones legales, consentimientos y auditoría.
- Solo en el navegador y con datos sintéticos: el **Simulador de acceso** y el **Registro de actividad** de la vista previa. No autentican a nadie ni sirven como auditoría.
- La sesión de Administración es un token temporal (8 h) que el navegador guarda en `localStorage`. Los secretos de aplicación no se guardan.
- El campo «Plataformas compatibles» de la ficha es informativo y todavía no se guarda.
