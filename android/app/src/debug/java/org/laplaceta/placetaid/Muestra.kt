package org.laplaceta.placetaid

import android.view.WindowManager
import org.json.JSONObject

/** Solo en la versión de pruebas: pantallas con datos inventados para fotografiarlas, sin servidor ni cuenta. */
object Muestra {
    private var activa = false

    fun preparar(app: MainActivity): Boolean {
        val pantalla = app.intent.getStringExtra("muestra") ?: return false
        activa = true
        app.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        val pasos = listOf("vincular", "paso-dip", "paso-clave", "paso-condiciones")
        if (pantalla == "bloqueada" || pantalla == "actualizar") {
            app.version = Version(JSONObject().put(if (pantalla == "bloqueada") "version_minima" else "version_ultima", Int.MAX_VALUE).put("url", "https://laplaceta.org").put("mensaje", "Mensaje de ejemplo escrito en SILP."))
        }
        if (pantalla in pasos) app.paso = pasos.indexOf(pantalla)
        else if (pantalla != "bloqueada" && pantalla != "actualizar") {
            app.token = "muestra"
            app.caja.guardar("totp", "JBSWY3DPEHPK3PXP")
            when (pantalla) {
                "cuenta" -> app.verCuenta = true
                "legal" -> app.documento = PRIVACIDAD
                "panel", "ventana" -> {
                    app.pestana = "familia"
                    if (pantalla == "panel") app.hoja = guiaDeMuestra
                    else app.pregunta = Pregunta(Iconos.Candado, "¿Bloquear la cuenta de Lucía?", "No podrá gastar ni enviar Placetas hasta que la desbloquees. Su saldo se conserva.", "Bloquear") {}
                }
                else -> app.pestana = pantalla
            }
            app.yo = respuesta("/app/me")
        }
        return true
    }

    fun respuesta(ruta: String): JSONObject? = if (!activa) null else JSONObject(
        when (ruta) {
            "/app/me" -> """{"dip":"00000000T","name":"Marta Soler","features":["accesos","codigos","firmas","votaciones","familia"]}"""
            "/app/requests" -> """{"requests":[{"_id":"1","servicio":"Nexe · Acceso general","servicioUrl":"https://nexe.example","codigo":"4F9A2C7B"},{"_id":"2","servicio":"Placeta Junior · Familias","servicioUrl":"https://junior.example","codigo":"8D31E5A0"}]}"""
            "/app/devices" -> """{"devices":[{"id":"1","name":"Pixel 6","current":true},{"id":"2","name":"Ordenador de casa","current":false}]}"""
            "/app/documents" -> """{"documents":[{"id":"1","title":"Autorización de salida","status":"pendiente","content":"","hash":""},{"id":"2","title":"Acta de la reunión","status":"firmado","content":"","hash":""},{"id":"3","title":"Cesión de sala para el taller","status":"pendiente","content":"","hash":""},{"id":"4","title":"Inscripción en la asamblea","status":"firmado","content":"","hash":""}]}"""
            "/app/public/elections" -> """{"elections":[{"id":"1","categoryLabel":"Usuario Pleno","title":"Nombre de la sala","description":"Elige cómo se llamará.","status":"open","receipt":null,"choices":[{"id":"a","label":"Sala Mirador"},{"id":"b","label":"Sala Comuna"},{"id":"blanco","label":"Voto en blanco"}]},{"id":"2","categoryLabel":"Usuario Pleno","title":"Horario del taller","description":"Elige el día que mejor te vaya.","status":"open","receipt":null,"choices":[{"id":"a","label":"Sábado por la mañana"},{"id":"b","label":"Viernes por la tarde"},{"id":"blanco","label":"Voto en blanco"}]}]}"""
            "/app/public/family" -> """{"minors":[{"name":"Lucía Ríos","dip":"00000001R"}],"accounts":[{"iban":"PZ-0000-0001","nombre":"Lucía","saldo":120,"bloqueada":false,"aprobarAmigos":true,"limiteOperacion":10,"limiteDia":20,"limiteMes":null,"membresia":null,"amigos":[{"id":"1","alias":"Pol","nombre":"Pol Vidal","estado":"pendiente"}]}]}"""
            else -> "{}"
        }
    )
}
