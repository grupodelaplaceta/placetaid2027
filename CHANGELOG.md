# Cambios

## Sin publicar

- Placeta Junior: login rehecho como una sola tarjeta con el estilo de su web.
- Pasarela y portada más compactas.
- Móvil: botón «Abrir PlacetaID en este móvil» al aprobar desde el mismo teléfono (usa el enlace `placetaid://` del QR); botones apilados y pasos legibles en pantallas estrechas.
- Pasarela rehecha: la aplicación que pide el acceso y los pasos van junto al formulario, también al elegir tipo de cuenta; el DIP obligatorio se anuncia a la vista y la lista completa queda plegada; en móvil la cabecera se recoge al avanzar.
- Sistema visual 2027 del Grupo: tipografía Sora, paleta oficial, roseta y logotipos nuevos; portada, pasarela de escritorio a dos columnas, pie y consola renovados.
- La clave de Administración se pide en un formulario propio (antes, un cuadro del navegador que la mostraba en claro).
- Retirados los controles sin función de la consola (notificaciones, centro de ayuda, configuración global, «más opciones»).
- «Darme de alta» enlaza al alta pública de laplaceta.org para quien no tiene cuenta.
- Votaciones, fotos y su administración se cargan solo cuando se abren.
- Cabeceras de seguridad y validación de `PATCH /admin/services/:id`.
- El alta pide DNI o NIE cifrado en el navegador, valida la letra de control y guarda solo su huella para impedir duplicados. Requiere migración y dos variables nuevas.
- Alta pública `POST /api/public/register`: crea una identidad activa con DIP y contraseña, sin correo. Solo 16 años o más. Rol `visitante` salvo `PLACETAID_V27_REGISTRATION_ROLE=miembro`.
- Las identidades con rol `visitante` no entran en ningún censo de votación.
- El canje devuelve un comprobante de identidad temporal cuando incluye el DIP, y `/public/identity-proof/verify` lo comprueba.

## 2026-11-30 (corrección)

- Las migraciones de votaciones y fotos ya no bloquean el acceso si están pendientes (`/api/health` las lista en `missingOptionalTables`).

## 2026-11-30 (acceso y DIP)

- Login de Placeta Junior con el estilo de la web de Placeta Junior (Fredoka, barra morada, botón naranja).
- **Menores de 18 años** (o sin edad conocida): solo pueden identificarse en aplicaciones a través de la pasarela. No abren sesión de titular, no ven el DIP digital y no votan en la web.
- Selector de identificación rediseñado con cabecera oficial del Grupo de La Placeta.
- Foto en el DIP digital: la sube Administración y no se comparte con aplicaciones. Requiere la migración `20261201`.
- Se recomienda activar el Autentificador al entrar con contraseña y en la cartera.
- El aviso de cuenta sin método vinculado ya no se muestra como error.

## 2026-11-30

### Nuevo
- Carnet DIP rediseñado, panel del titular con accesos directos y aviso de votaciones abiertas, y portada con tarjeta de muestra.
- Área del titular al entrar: DIP digital (número oculto por defecto, copiable) y menús Mis datos, Autorizaciones, Aplicaciones, Seguridad y Votar.
- Sello decorativo basado en el logotipo (`src/votes/Seal.tsx`) y formato más compacto y redondeado.
- Votaciones oficiales por categorías (Generales, Usuario Pleno, Joven, Junior, Junta) con cabina, urna, justificante, papeleta y acta de escrutinio imprimibles y verificación por código. Requiere la migración `20261130`. Ver [docs/VOTACIONES.md](docs/VOTACIONES.md).
- Rediseño visual de toda la web: un único sistema de estilos nuevo en `src/styles/` que sustituye a las hojas anteriores; fondo claro, un morado de acento, sello en lo oficial; Sora en titulares y Plus Jakarta Sans en texto, incluidas en la compilación.
- En móvil, aspecto de aplicación: barra de navegación inferior y manifiesto para añadirla a la pantalla de inicio.
- Votaciones antiguas: ya no exponen cómo votó cada DIP salvo a la Junta.
- Modo **Obligatorio** para el DIP: se devuelve sin consentimiento, se anuncia en la pasarela y queda auditado.
- Pruebas de extremo a extremo (`npm test`) y documentación en `docs/`.

### Correcciones
- El acceso con Autentificador fallaba siempre: faltaban dos importaciones en el servidor.
- La consola no guardaba los cambios de los servicios (activación, edad, roles).
- No se podía escribir una segunda URL de callback; los errores al guardar pasaban en silencio.
- Cargar la pasarela gastaba los intentos de contraseña, y el canje se limitaba a 8 por 10 minutos compartidos con ellos.
- Detrás de Vercel los límites no distinguían la IP del visitante.
- Con contraseña sin solicitud previa, no se podía continuar tras las condiciones o permisos.
- `state` de más de 300 caracteres se truncaba; ahora admite 512 y rechaza los mayores.
- El enlace de cambio de contraseña devolvía un DIP inventado y fallaba con ciertas iniciales.
- `npm run dev` exigía un archivo `.env` de otro repositorio.

### Seguridad
- El `requestId` del QR ya no basta para completar una solicitud ni decidir permisos (`pollToken`).
- Una solicitud autorizada ya no puede generar códigos o sesiones repetidas.
- Sin secreto de sesión robusto no se firman ni aceptan tokens.
- Validación de los cambios de integraciones y saneado de la búsqueda de identidades.
- El enlace de cambio de contraseña se consume antes de cambiarla.

### Cambios de comportamiento
- Clientes propios de `GET /public/auth-requests/:id`, `accept-legal` o `consents` deben enviar `X-PLID-Poll-Token`.
- `PLID27_SESSION_SECRET` debe tener al menos 32 caracteres.
