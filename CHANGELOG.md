# Cambios

## 2026-12-31 · Fecha de nacimiento en la pasarela

- Nuevo dato protegido `birthDate`: «Nunca», «Si acepta» u «Obligatorio» por aplicación. El canje lo devuelve en `claims.birth_date`.
- Si es obligatorio, o la aplicación tiene edad mínima, la pasarela pide la fecha a quien no la tenga. Se guarda una vez; después solo la corrige Administración.
- Corregido: a quien no tenía fecha se le calculaba una edad de 0 años (valor por defecto de la columna) y se le trataba como menor. Ahora su edad consta como desconocida.
- No requiere migración. Hay que marcar la fecha como «Obligatoria» en el Banco desde Administración > Aplicaciones.

## 2026-12-26 · La letra del DIP

- Los DIP nuevos terminan en la inicial del nombre, no del apellido. Los ya asignados no cambian.

## 2026-12-26 · Menores: confirma la persona adulta

- Un menor dado de alta por Control Parental que entra en un aparato nuevo necesita que lo confirme su persona tutora: aprobando en su PlacetaID o escribiendo el código de su Autentificador. Después ese aparato queda de confianza un año, o hasta que cambie la contraseña. No requiere cambios en la base ni una app de PlacetaID nueva.
- Placeta Junior puede abrir la sesión de un menor desde su propia pantalla (`/public/junior/*`, solo aplicaciones de `PLACETAID_V27_PARENTAL_APPS`): el menor no ve PlacetaID.
- Las aplicaciones pueden pedir directamente una entrada con `account=junior` o `account=id`, sin la pantalla para elegir.

## Sin publicar

- Familia: el tutor aprueba o rechaza las compras de Placeta Junior que superan el límite del menor.
- App móvil: actualizaciones y versiones bloqueadas desde SILP (Innovación > Control de aplicaciones).
- App Android PlacetaID (`android/`): accesos, códigos, firmas, votaciones y Familia, con avisos push. Requiere la migración `20261226_placetaid_v27_app.sql`.
- API `/api/app/*`: el token del dispositivo lo genera el servidor.
- Con la app vinculada, la pasarela admite también el código del Autentificador, con bloqueo tras 5 fallos.
- Control Parental: alta inmediata sin aprobación, cuenta Junior en PlacetaONE y sección Familia para el tutor: el tutor pide el alta de un menor de 16 desde una aplicación permitida, el tutor fija su contraseña (cifrada) y PlacetaID asigna el DIP al momento. Requiere migración y `PLACETAID_V27_PARENTAL_APPS`.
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
