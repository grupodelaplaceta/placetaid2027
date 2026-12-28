package org.laplaceta.placetaid

import android.content.Intent
import android.net.Uri

const val CORREO_AYUDA = "innovacion@laplaceta.org"

/** Abre el correo con el asunto puesto. Nunca se rellenan contraseñas ni códigos. */
fun MainActivity.escribirAdministracion(asunto: String) {
    val correo = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:$CORREO_AYUDA?subject=${Uri.encode(asunto)}"))
    runCatching { startActivity(correo) }.onFailure { mensaje = "Escribe desde tu correo a $CORREO_AYUDA." }
}

/** Qué hacer cuando no se puede vincular, según el paso en el que se está. */
fun MainActivity.ayudaAcceso(paso: Int, dip: String): Guia {
    val asunto = "No puedo entrar en PlacetaID" + if (dip.length == 9) " (DIP $dip)" else ""
    val puntos = when (paso) {
        4 -> listOf(
            Punto(Iconos.Movil, "1. ¿Lo tienes en otro sitio?", "Si activaste el Autentificador en otro móvil o en otra aplicación, ábrelo allí y escribe los 6 números."),
            Punto(Iconos.Info, "2. Si el código no vale", "Pon la fecha y la hora del móvil en automático y prueba con el siguiente código."),
            Punto(Iconos.Llave, "3. Si borraste la app", "El código se perdió con ella. Pide a Administración que lo restablezca: comprobará que eres tú."),
            Punto(Iconos.Check, "4. Después", "Vincula el móvil con tu DIP y contraseña y vuelve a activar el Autentificador.")
        )
        2 -> listOf(
            Punto(Iconos.Candado, "¿No recuerdas la contraseña?", "Administración te envía un enlace de un solo uso para cambiarla. Al cambiarla se desvinculan tus otros dispositivos."),
            Punto(Iconos.Info, "Demasiados intentos", "Espera 15 minutos antes de volver a probar."),
            Punto(Iconos.Escudo, "Cuenta bloqueada", "Si tu identidad está suspendida o pendiente, solo Administración puede revisarla.")
        )
        else -> listOf(
            Punto(Iconos.Cuenta, "Tu DIP", "Son 8 números y la inicial de tu nombre. Si no lo sabes, pídelo a Administración."),
            Punto(Iconos.Familia, "Menores de 16", "Esta app no se vincula. Se entra por la pasarela y lo autoriza su persona adulta."),
            Punto(Iconos.Info, "¿Cambiaste de móvil?", "Vincula este con tu DIP y contraseña. Luego quita el antiguo en «Tu cuenta».")
        )
    }
    return Guia("¿No puedes entrar?", "Sigue estos pasos. Nunca envíes a nadie tu contraseña ni tus códigos.", puntos, "Escribir a Administración") {
        escribirAdministracion(asunto)
    }
}
