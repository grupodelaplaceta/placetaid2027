package org.laplaceta.placetaid

import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import org.json.JSONObject

private val pestanas = listOf("accesos" to "Accesos", "codigos" to "Códigos", "firmas" to "Firmas", "votaciones" to "Votar", "familia" to "Familia")

@Composable
fun Raiz(app: MainActivity) = TemaPlaceta {
    if (app.token == null) Scaffold(topBar = { Cabecera() }, containerColor = Papel) { margen ->
        Box(Modifier.padding(margen)) { Hoja("Tu identidad", "Vincular móvil", app) { Vincular(app) } }
    } else {
        val permitidas = app.yo?.optJSONArray("features")?.let { a -> (0 until a.length()).map { a.getString(it) } }.orEmpty()
        Scaffold(
            topBar = { Cabecera() }, containerColor = Papel,
            bottomBar = { BarraInferior(pestanas.filter { it.first in permitidas }, app.pestana) { app.pestana = it; app.mensaje = "" } }
        ) { margen ->
            Box(Modifier.padding(margen)) {
                Hoja(app.yo?.optString("name") ?: "PlacetaID", pestanas.first { it.first == app.pestana }.second, app) {
                    if (app.yo == null) Button({ app.alEntrar() }) { Text("Probar otra vez") }
                    else if (app.pestana in permitidas) when (app.pestana) {
                        "accesos" -> Accesos(app)
                        "codigos" -> Codigos(app)
                        "firmas" -> Firmas(app)
                        "votaciones" -> Votaciones(app)
                        "familia" -> Familia(app)
                    }
                }
            }
        }
    }
}

@Composable
private fun Hoja(antetitulo: String, titulo: String, app: MainActivity, contenido: @Composable ColumnScope.() -> Unit) {
    key(titulo) {
        Column(Modifier.fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Antetitulo(antetitulo)
            Titular(titulo)
            if (app.ocupado) LinearProgressIndicator(Modifier.fillMaxWidth(), color = Morado, trackColor = Palido)
            if (app.mensaje.isNotBlank()) Text(app.mensaje, color = MaterialTheme.colorScheme.error)
            contenido()
        }
    }
}

@Composable
private fun Campo(valor: String, etiqueta: String, tipo: KeyboardType = KeyboardType.Text, secreto: Boolean = false, cambiar: (String) -> Unit) = OutlinedTextField(
    valor, cambiar, Modifier.fillMaxWidth(), shape = androidx.compose.foundation.shape.RoundedCornerShape(16.dp), label = { Text(etiqueta) }, singleLine = true,
    keyboardOptions = KeyboardOptions(keyboardType = tipo, autoCorrectEnabled = false),
    visualTransformation = if (secreto) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None
)

@Composable
private fun Vincular(app: MainActivity) {
    var dip by remember { mutableStateOf("") }
    var clave by remember { mutableStateOf("") }
    var totp by remember { mutableStateOf("") }
    var pideTotp by remember { mutableStateOf(false) }
    var acepto by remember { mutableStateOf(false) }
    Text("Vincula este móvil para aprobar accesos, firmar y votar.")
    Campo(dip, "DIP") { dip = it.uppercase().take(9) }
    Campo(clave, "Contraseña", KeyboardType.Password, true) { clave = it.take(64) }
    if (pideTotp) Campo(totp, "Código del Autentificador", KeyboardType.Number) { totp = it.filter(Char::isDigit).take(6) }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Checkbox(acepto, { acepto = it })
        Text("Acepto los términos y la privacidad")
    }
    listOf("Aviso legal" to "https://www.laplaceta.org/aviso-legal.html", "Privacidad" to "https://www.laplaceta.org/privacidad.html").forEach { (nombre, url) ->
        TextButton({ app.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }) { Text(nombre) }
    }
    Button({
        app.confirmar("Vincular este móvil") {
            try {
                val r = pedir("/app/link", cuerpo = cuerpo("dip" to dip, "password" to clave, "totp" to totp, "deviceName" to Build.MODEL, "acceptTerms" to true))
                app.caja.guardar("token", r.getString("deviceToken"))
                app.token = r.getString("deviceToken")
                clave = ""
                app.alEntrar()
            } catch (e: Fallo) {
                if (e.codigo == "TOTP_REQUIRED") pideTotp = true
                throw e
            }
        }
    }, Modifier.fillMaxWidth(), enabled = dip.length == 9 && clave.isNotEmpty() && acepto && !app.ocupado) { Text("Vincular") }
}

@Composable
private fun Accesos(app: MainActivity) {
    var solicitudes by remember { mutableStateOf<List<JSONObject>?>(null) }
    // Los avisos push pueden tardar o no estar: mientras la pantalla está abierta se consulta sola.
    LaunchedEffect(app.token) {
        while (true) {
            runCatching { pedir("/app/requests", app.token).lista("requests") }.onSuccess { solicitudes = it }
                .onFailure { if (it is Fallo && it.estado == 401) app.olvidar() }
            delay(5_000)
        }
    }
    fun decidir(id: String, si: Boolean) = app.confirmar(if (si) "Aprobar el acceso" else "Rechazar el acceso") {
        pedir("/mobil/authorize", app.token, cuerpo("dip" to app.yo?.optString("dip"), "requestId" to id, "authorized" to si))
        solicitudes = solicitudes?.filter { it.optString("_id") != id }
        app.codigoEnlace = ""
    }
    if (solicitudes?.isEmpty() == true) Text("No hay solicitudes de acceso.")
    solicitudes?.forEach { s ->
        Tarjeta {
            Text(s.optString("servicio"), fontSize = 18.sp, fontWeight = FontWeight.Bold)
            Text(s.optString("servicioUrl").takeIf { it != "null" }.orEmpty(), fontSize = 12.sp)
            Text(s.optString("codigo"), fontSize = 30.sp, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold)
            Text(if (app.codigoEnlace == s.optString("codigo")) "Es la solicitud que acabas de abrir." else "Aprueba solo si este código coincide con el de la pantalla.")
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button({ decidir(s.optString("_id"), true) }, enabled = !app.ocupado) { Text("Aprobar") }
                OutlinedButton({ decidir(s.optString("_id"), false) }, enabled = !app.ocupado) { Text("Rechazar") }
            }
        }
    }
}

@Composable
private fun Codigos(app: MainActivity) {
    var secreto by remember { mutableStateOf(app.caja.leer("totp")) }
    var visible by remember { mutableStateOf(false) }
    var clave by remember { mutableStateOf("") }
    var sustituir by remember { mutableStateOf(false) }
    var ahora by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var presentacion by remember { mutableStateOf<Pair<String, Long>?>(null) }
    var dispositivos by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    LaunchedEffect(Unit) {
        runCatching { dispositivos = pedir("/app/devices", app.token).lista("devices") }
        while (true) { ahora = System.currentTimeMillis(); delay(1_000) }
    }
    val dip = app.yo?.optString("dip").orEmpty()

    Tarjeta {
        Text("Código de acceso", fontWeight = FontWeight.Bold)
        val actual = secreto
        if (actual == null) {
            Text("Activa los códigos para entrar escribiéndolos en la pasarela.")
            Campo(clave, "Tu contraseña", KeyboardType.Password, true) { clave = it.take(64) }
            Button({
                app.confirmar("Activar los códigos") {
                    try {
                        val r = pedir("/app/authenticator", app.token, cuerpo("password" to clave, "replace" to sustituir))
                        secreto = r.getString("secret")
                        app.caja.guardar("totp", secreto)
                        clave = ""
                    } catch (e: Fallo) {
                        if (e.codigo == "AUTHENTICATOR_EXISTS") sustituir = true
                        throw e
                    }
                }
            }, enabled = clave.isNotEmpty() && !app.ocupado) { Text(if (sustituir) "Sustituir el anterior" else "Activar") }
        } else if (visible) {
            val codigo = codigoTotp(actual, ahora)
            Text("${codigo.take(3)} ${codigo.drop(3)}", fontSize = 40.sp, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold)
            Text("Cambia en ${30 - (ahora / 1000 % 30)} s")
        } else Button({ app.confirmar("Ver el código") { visible = true } }) { Text("Ver código") }
    }

    Tarjeta {
        Text("Identificarme en persona", fontWeight = FontWeight.Bold)
        val vigente = presentacion?.takeIf { it.second > ahora }
        if (vigente != null) {
            Text(dip)
            Text(vigente.first, fontSize = 34.sp, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold)
            Text("Un solo uso. Caduca en ${(vigente.second - ahora) / 1000} s")
        }
        Button({
            app.confirmar("Generar un código") {
                val r = pedir("/public/presentations", cuerpo = cuerpo("identities" to org.json.JSONArray().put(cuerpo("dip" to dip, "deviceToken" to app.token))))
                presentacion = r.lista("identities").first().getString("code") to System.currentTimeMillis() + r.optLong("ttlSeconds", 60) * 1000
            }
        }, enabled = !app.ocupado) { Text("Generar código") }
    }

    Tarjeta {
        Text("Dispositivos vinculados", fontWeight = FontWeight.Bold)
        dispositivos.forEach { d ->
            Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                Text(d.optString("name") + if (d.optBoolean("current")) " (este)" else "", Modifier.weight(1f))
                TextButton({
                    app.confirmar("Desvincular un dispositivo") {
                        pedir("/app/devices/${d.getString("id")}", app.token, metodo = "DELETE")
                        if (d.optBoolean("current")) app.olvidar() else dispositivos = dispositivos - d
                    }
                }) { Text("Desvincular") }
            }
        }
    }
}

@Composable
private fun Firmas(app: MainActivity) {
    var documentos by remember { mutableStateOf<List<JSONObject>?>(null) }
    var abierto by remember { mutableStateOf("") }
    suspend fun cargar() { documentos = pedir("/app/documents", app.token).lista("documents") }
    LaunchedEffect(Unit) { app.lanzar { cargar() } }
    if (documentos?.isEmpty() == true) Text("No tienes documentos.")
    documentos?.forEach { d ->
        val id = d.getString("id")
        Tarjeta {
            Text(d.optString("title"), fontWeight = FontWeight.Bold)
            Text(d.optString("status").replaceFirstChar(Char::uppercase))
            if (abierto == id) {
                Text(d.optString("content").ifBlank { "Este documento no trae texto: fírmalo solo si lo has leído por otra vía." })
                if (d.optString("status") == "pendiente") Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("sign" to "Firmar", "reject" to "Rechazar").forEach { (accion, nombre) ->
                        Button({
                            app.confirmar("$nombre «${d.optString("title")}»") {
                                pedir("/app/documents/${Uri.encode(id)}/$accion", app.token, cuerpo("hash" to d.getString("hash")))
                                cargar()
                            }
                        }, enabled = !app.ocupado) { Text(nombre) }
                    }
                }
            } else TextButton({ abierto = id }) { Text("Leer") }
        }
    }
}

@Composable
private fun Votaciones(app: MainActivity) {
    var votaciones by remember { mutableStateOf<List<JSONObject>?>(null) }
    suspend fun cargar() { votaciones = pedir("/app/public/elections", app.token).lista("elections") }
    LaunchedEffect(Unit) { app.lanzar { cargar() } }
    if (votaciones?.isEmpty() == true) Text("No hay votaciones para ti ahora.")
    votaciones?.forEach { v ->
        var eleccion by remember(v.optString("id")) { mutableStateOf("") }
        Tarjeta {
            Text(v.optString("categoryLabel"), fontSize = 12.sp)
            Text(v.optString("title"), fontWeight = FontWeight.Bold)
            Text(v.optString("description"))
            val justificante = v.optString("receipt").takeIf { !v.isNull("receipt") }
            if (justificante != null) Text("Ya has votado. Justificante: $justificante")
            else if (v.optString("status") != "open") Text("Urna cerrada.")
            else {
                v.lista("choices").forEach { o ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        RadioButton(eleccion == o.getString("id"), { eleccion = o.getString("id") })
                        Text(o.optString("label"))
                    }
                }
                Button({
                    app.confirmar("Depositar tu voto. No se puede cambiar.") {
                        pedir("/app/public/elections/${v.getString("id")}/vote", app.token, cuerpo("choice" to eleccion))
                        cargar()
                    }
                }, enabled = eleccion.isNotEmpty() && !app.ocupado) { Text("Votar") }
            }
        }
    }
}

@Composable
private fun Familia(app: MainActivity) {
    var datos by remember { mutableStateOf<JSONObject?>(null) }
    suspend fun cargar() { datos = pedir("/app/public/family", app.token) }
    LaunchedEffect(Unit) { app.lanzar { cargar() } }
    fun ordenar(motivo: String, orden: JSONObject) = app.confirmar(motivo) {
        pedir("/app/public/family", app.token, orden)
        cargar()
    }
    val d = datos ?: return
    if (d.lista("minors").isEmpty()) Text("No tienes menores dados de alta.")
    d.lista("minors").forEach { m -> Tarjeta { Text(m.optString("name"), fontWeight = FontWeight.Bold); Text("DIP ${m.optString("dip")}") } }
    d.lista("accounts").forEach { c ->
        val iban = c.getString("iban")
        fun limite(nombre: String) = if (c.isNull(nombre)) "" else c.optString(nombre)
        var operacion by remember(c.toString()) { mutableStateOf(limite("limiteOperacion")) }
        var dia by remember(c.toString()) { mutableStateOf(limite("limiteDia")) }
        var mes by remember(c.toString()) { mutableStateOf(limite("limiteMes")) }
        fun control(bloqueada: Boolean) = cuerpo(
            "accion" to "control", "iban" to iban, "bloqueada" to bloqueada,
            "limiteOperacion" to operacion.ifBlank { null }, "limiteDia" to dia.ifBlank { null }, "limiteMes" to mes.ifBlank { null }
        )
        Tarjeta {
            Text("${c.optString("nombre")} · ${c.opt("saldo")} Pz", fontWeight = FontWeight.Bold)
            Interruptor("Bloquear la cuenta", c.optBoolean("bloqueada")) { ordenar("Cambiar el bloqueo", control(it)) }
            Interruptor("Yo apruebo sus amigos", c.optBoolean("aprobarAmigos")) { ordenar("Cambiar quién aprueba", cuerpo("accion" to "modo", "iban" to iban, "aprobar" to it)) }
            Campo(operacion, "Límite cada vez (Pz)", KeyboardType.Decimal) { operacion = it }
            Campo(dia, "Límite al día (Pz)", KeyboardType.Decimal) { dia = it }
            Campo(mes, "Límite al mes (Pz)", KeyboardType.Decimal) { mes = it }
            Button({ ordenar("Guardar los límites", control(c.optBoolean("bloqueada"))) }, enabled = !app.ocupado) { Text("Guardar límites") }
            val socio = c.optJSONObject("membresia")
            if (socio != null && socio.optString("estado") != "active") OutlinedButton({ ordenar("Pagar la cuota", cuerpo("accion" to "cuota", "iban" to iban)) }) { Text("Pagar cuota (${socio.opt("cuota")} Pz)") }
            c.lista("amigos").filter { it.optString("estado") != "rechazado" }.forEach { a ->
                val pendiente = a.optString("estado") == "pendiente"
                Text("${a.optString("alias")} · ${a.optString("nombre")}" + if (pendiente) " (pide ser su amigo)" else "")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (pendiente) Button({ ordenar("Aprobar amigo", cuerpo("accion" to "amigo", "id" to a.getString("id"), "aprobar" to true)) }) { Text("Aprobar") }
                    OutlinedButton({ ordenar("Quitar amigo", cuerpo("accion" to "amigo", "id" to a.getString("id"), "aprobar" to false)) }) { Text(if (pendiente) "Rechazar" else "Quitar") }
                }
            }
        }
    }
}

@Composable
private fun Interruptor(texto: String, activo: Boolean, cambiar: (Boolean) -> Unit) = Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
    Text(texto, Modifier.weight(1f))
    Switch(activo, cambiar)
}
