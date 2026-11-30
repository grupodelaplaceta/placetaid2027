# Integrar una aplicación

PlacetaID usa un flujo de código de autorización: el navegador va a la pasarela, vuelve con un código y **tu servidor** lo canjea.

## 1. Registrar la aplicación

1. **Administración → Aplicaciones → Nueva integración** (clave `PLACETAID_V27_ADMIN_KEY`).
2. Indica nombre y URL de callback exacta. HTTPS obligatorio; HTTP solo en `localhost`.
3. Guarda el `client_id` y el `client_secret`. El secreto se muestra **una sola vez** y va únicamente en tu servidor.
4. La aplicación nace **pendiente**: autorízala en su ficha.
5. Decide en **Datos de la identidad** qué recibirá ([política de datos](POLITICA-DE-DATOS.md)).

## 2. Enviar al usuario a la pasarela

```text
https://placetaid.example/?client_id=plid27_...&redirect_uri=https%3A%2F%2Fapp.example%2Fauth%2Fcallback&service=general&state=<aleatorio>
```

| Parámetro | Obligatorio | Descripción |
| --- | --- | --- |
| `client_id` | Sí | Identificador de la integración |
| `redirect_uri` | Sí | Debe coincidir carácter a carácter con una URL registrada |
| `service` | No | Clave del servicio; por defecto, el primero activo |
| `state` | Muy recomendable | Aleatorio por intento, máximo 512 caracteres |

## 3. Recibir el callback

```text
https://app.example/auth/callback?code=...&state=...
```

Comprueba que `state` es el que generaste para esa sesión. El código caduca en **90 segundos** y es de un solo uso.

## 4. Canjear el código (solo servidor)

```js
const response = await fetch(`${process.env.PLACETAID_URL}/api/public/exchange`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    client_id: process.env.PLACETAID_CLIENT_ID,
    client_secret: process.env.PLACETAID_CLIENT_SECRET,
    code,
    redirect_uri: 'https://app.example/auth/callback',
  }),
})
if (!response.ok) throw new Error('Acceso no válido')
const { claims } = await response.json()
```

Respuesta con DIP obligatorio:

```json
{
  "login_correct": true,
  "claims": {
    "login_correct": true,
    "over_16": true,
    "over_18": true,
    "name": "Lucía",
    "surname": "Ríos Valle",
    "dip": "12345678Z"
  }
}
```

| Claim | Cuándo llega |
| --- | --- |
| `login_correct`, `over_16`, `over_18`, `name`, `surname` | Siempre |
| `dip` | Política «Obligatorio», o «Si acepta» con consentimiento |
| `email` | «Si acepta» con consentimiento |
| `identity_verified` | «Si acepta» con consentimiento y la identidad está verificada |

Con «Si acepta» tu aplicación debe funcionar (o rechazar el acceso con un mensaje claro) cuando el dato no llega. Con «Obligatorio», el `dip` llega en todo canje correcto.

## Comprobante de identidad

Si el canje devuelve el DIP, incluye además `identity_proof` (8 horas) e `identity_proof_expires_at`. Sirve para que otro servicio del Grupo (por ejemplo, el selector de cuentas de Placeta One) confirme quién se identificó, sin pedir otro acceso. **No es una sesión**: no da acceso a PlacetaID. Guárdalo cifrado y solo en tu servidor.

El servicio lo comprueba con `POST /api/public/identity-proof/verify` y `{ "proof": "…" }`; la respuesta es `{ "ok": true, "dip": "…" }`, o `401` si ha caducado o la cuenta o la aplicación están bloqueadas.

## Nexe

Nexe inicia el flujo en `/api/placetaid-login`, recibe el código en `https://nexe-web-plan2027.vercel.app/auth/callback` y lo canjea en su servidor con `PLACETAID_CLIENT_SECRET`. Para que reciba siempre el DIP, selecciona en su ficha **DIP → Obligatorio**. Nexe solo abre sesión a un perfil ya registrado y activo; autenticarse con PlacetaID no marca la verificación RSP.

## Compatibilidad PL26

`GET /api/auth/fase1?client_id=…&from=<callback>&state=…` convierte las solicitudes antiguas al flujo v27 (servicio `general`).

Usa `https://placetaid-web-plan2027.vercel.app` como origen (`PLACETAID_URL`, `PLACETAID_V27_API_URL`); en RSP, `PLACETAID_API_URL=https://placetaid-web-plan2027.vercel.app/api`.
