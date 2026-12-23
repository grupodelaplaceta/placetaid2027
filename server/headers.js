/**
 * Cabeceras de seguridad. La pasarela no puede mostrarse dentro de otra página
 * (clickjacking) ni filtrar por `Referer` los enlaces de cambio de contraseña.
 * `vercel.json` repite esta lista para los archivos estáticos; una prueba las compara.
 */
export const securityHeaders = {
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}
