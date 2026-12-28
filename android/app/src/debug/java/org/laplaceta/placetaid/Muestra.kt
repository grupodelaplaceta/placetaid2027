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
        if (pantalla == "ayuda") { app.paso = 4; app.hoja = app.ayudaAcceso(4, "48213905S") }
        else if (pantalla in pasos) app.paso = pasos.indexOf(pantalla)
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
            "/app/me" -> """{"dip":"48213905S","name":"Marta Soler","features":["accesos","codigos","firmas","votaciones","familia"]}"""
            "/app/requests" -> """{"requests":[{"_id":"1","servicio":"Nexe · Acceso general","servicioUrl":"https://nexe.example","codigo":"4F9A2C7B"},{"_id":"2","servicio":"Placeta Junior · Familias","servicioUrl":"https://junior.example","codigo":"8D31E5A0"},{"_id":"3","plataforma":"junior","servicio":"Lucía quiere entrar en Placeta Junior","codigo":"7C2E91AB"}]}"""
            "/app/devices" -> """{"devices":[{"id":"1","name":"Pixel 6","current":true},{"id":"2","name":"Ordenador de casa","current":false}]}"""
            "/app/documents" -> """{"documents":[{"id":"1","title":"Salida de Placeta Junior","status":"pendiente","content":"","hash":""},{"id":"2","title":"Acta del Pleno de La Placeta","status":"firmado","content":"","hash":""},{"id":"3","title":"Cesión de sala en Nexe","status":"pendiente","content":"","hash":""},{"id":"4","title":"Alta en la asamblea Joven","status":"firmado","content":"","hash":""}]}"""
            "/app/public/elections" -> """{"elections":[{"id":"1","categoryLabel":"Usuario Pleno","title":"Plan 2027: ¿qué abrimos primero?","description":"Consulta del Grupo de La Placeta.","status":"open","receipt":null,"choices":[{"id":"a","label":"Nuevas salas en Nexe"},{"id":"b","label":"Talleres de Placeta Junior"},{"id":"blanco","label":"Voto en blanco"}]},{"id":"2","categoryLabel":"Joven","title":"Mercadillo de La Placeta","description":"¿Cuándo lo celebramos?","status":"open","receipt":null,"choices":[{"id":"a","label":"Primer sábado del mes"},{"id":"b","label":"Último viernes del mes"},{"id":"blanco","label":"Voto en blanco"}]}]}"""
            "/app/public/family" -> """{"accountsState":"ready","minors":[{"name":"Lucía Ríos","dip":"73950162L","age":9}],"accounts":[{"iban":"PZ-0000-0001","nombre":"Lucía","saldo":120,"bloqueada":false,"aprobarAmigos":true,"limiteOperacion":10,"limiteDia":20,"limiteMes":null,"membresia":null,"amigos":[{"id":"1","alias":"Pol","nombre":"Pol Vidal","estado":"pendiente"}]}]}"""
            else -> "{}"
        }
    )
}
