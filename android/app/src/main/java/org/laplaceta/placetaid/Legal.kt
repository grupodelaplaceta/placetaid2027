package org.laplaceta.placetaid

// Generado a partir de los textos de la pasarela web (src/App.tsx). Si cambian allí, cambian aquí y la versión.
const val VERSION_LEGAL = "v27-2026-10"

class Documento(val titulo: String, val apartados: List<Pair<String, String>>)

val TERMINOS = Documento(
    "Términos y condiciones", listOf(
        "Servicio y autenticación" to
            "PlacetaID localiza la cuenta con el DIP y confirma la identidad mediante un método de autenticación previamente vinculado. El DIP por sí solo no permite iniciar sesión. El acceso a cada aplicación depende de sus reglas, del estado de la cuenta y de la aprobación del titular.",
        "Información compartida" to
            "Antes de confirmar una solicitud, PlacetaID identifica la aplicación y el servicio solicitante e informa de los datos que se transmitirán. Se incluyen el resultado de autenticación, indicadores de edad y nombre y apellidos. Los datos protegidos solo se transmiten cuando la aplicación está autorizada y el titular presta consentimiento específico, salvo el DIP cuando Administración lo ha marcado como obligatorio para esa aplicación; en ese caso se anuncia antes de identificarte y se envía en cada acceso. Las contraseñas, códigos temporales y tokens de dispositivo no se entregan a la aplicación solicitante.",
        "Uso responsable y seguridad" to
            "El titular debe mantener bajo su control sus dispositivos y códigos de autenticación y comunicar cualquier pérdida. No debe compartir códigos ni intentar acceder a cuentas ajenas. PlacetaID puede suspender temporalmente una cuenta o integración ante riesgos de seguridad o incumplimientos; las decisiones de acceso y seguridad pueden registrarse para prevenir fraude y resolver incidencias.",
        "Permisos y finalización" to
            "El titular puede rechazar una solicitud de acceso y revisar o revocar los permisos de datos protegidos desde «Mis permisos» (un dato obligatorio no se puede revocar mientras se use esa aplicación). La revocación evita que se incluyan esos datos en nuevas respuestas de PlacetaID; no elimina copias que la aplicación receptora ya hubiera obtenido, por lo que las solicitudes de supresión de esas copias deben dirigirse también a dicha aplicación."
    )
)

val PRIVACIDAD = Documento(
    "Política de privacidad", listOf(
        "Responsable y finalidad" to
            "Responsable: Grupo de La Placeta. PlacetaID trata los datos de identidad para localizar la cuenta solicitada, autenticar al titular, calcular los indicadores de edad necesarios y aplicar las reglas de acceso de la aplicación y el servicio identificados en pantalla.",
        "Datos tratados y destinatarios" to
            "Se utilizan el DIP para localizar la cuenta, los datos necesarios para verificar el método de autenticación, el nombre y apellidos y los indicadores «mayor de 16» y «mayor de 18». La aplicación y el servicio indicados en cada solicitud reciben la respuesta de autenticación y esos datos básicos. El DIP, el correo electrónico, la fecha de nacimiento y el estado de identidad verificada son datos protegidos: solo se envían si la aplicación está autorizada para solicitarlos y el titular los permite expresamente. Excepción: Administración puede marcar el DIP o la fecha de nacimiento como obligatorios para una aplicación concreta; entonces se envían en cada acceso sin pedir consentimiento, se anuncian antes de identificarte y queda registrado. Si no quieres compartirlos, no continúes con ese acceso. El teléfono y la fotografía no se comparten en este flujo. Las contraseñas, códigos temporales y tokens de dispositivo no se entregan a la aplicación solicitante. Los servicios del Grupo de La Placeta autorizados que verifican un comprobante de identidad de PlacetaID reciben además tu DIP y, si consta, tu fecha de nacimiento.",
        "Base, conservación y seguridad" to
            "La autenticación se realiza para atender la solicitud iniciada por el titular y aplicar los controles de seguridad de la cuenta. El consentimiento es la base para compartir cada dato protegido, excepto el DIP o la fecha de nacimiento marcados como obligatorios, que se comunican por ser requisito de acceso a la aplicación. Los registros de autenticación y seguridad se conservan mientras sean necesarios para proteger el servicio, investigar incidencias y cumplir obligaciones aplicables; los permisos se mantienen hasta su revocación o el cierre de la cuenta. Se aplican controles de acceso, cifrado de secretos de autenticación y auditoría de operaciones sensibles.",
        "Derechos y contacto" to
            "Puedes solicitar acceso, rectificación, supresión, limitación u oposición al tratamiento, y retirar un consentimiento desde «Mis permisos» sin afectar a los tratamientos anteriores. Para ejercer otros derechos, contacta con Administración de La Placeta a través de sus canales oficiales. También puedes reclamar ante la autoridad de protección de datos competente. La revocación en PlacetaID no borra los datos que la aplicación receptora ya haya recibido; solicita su supresión directamente a esa aplicación."
    )
)

/** Descripción de lo que hace la app. Pendiente de revisión por protección de datos. */
val EN_ESTA_APP = Documento(
    "Datos en este móvil", listOf(
        "Qué guarda la app" to "El identificador de vinculación y, si activas los códigos, su secreto. Se guardan cifrados con una clave que no sale del móvil y se borran al desvincular.",
        "Huella, cara o PIN" to "La comprobación la hace Android. La app no recibe ni guarda tus datos biométricos.",
        "Avisos" to "Para avisarte se usa Firebase Cloud Messaging, de Google. El aviso no lleva tu DIP, tu nombre ni códigos.",
        "Dispositivos" to "PlacetaID guarda el modelo del móvil y la fecha del último uso para que puedas reconocerlo y desvincularlo."
    )
)
