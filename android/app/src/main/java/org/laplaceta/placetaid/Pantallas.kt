package org.laplaceta.placetaid

import android.net.Uri
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import org.json.JSONArray
import org.json.JSONObject

private val destinos by lazy {
    listOf(
        Destino("accesos", "Accesos", Iconos.Escudo), Destino("codigos", "Códigos", Iconos.Llave), Destino("firmas", "Firmas", Iconos.Firma),
        Destino("votaciones", "Votar", Iconos.Voto), Destino("familia", "Familia", Iconos.Familia)
    )
}

@Composable
fun Raiz(app: MainActivity) = TemaPlaceta {
    Box(Modifier.fillMaxSize().background(Papel)) {
        val documento = app.documento
        when {
            documento != null -> Legal(app, documento)
            app.token == null -> Vincular(app)
            app.verCuenta -> Cuenta(app)
            else -> Principal(app)
        }
        app.exito?.let { Exito(it) { app.exito = null } }
    }
}

@Composable
private fun Principal(app: MainActivity) {
    val permitidas = app.yo?.optJSONArray("features")?.let { a -> (0 until a.length()).map { a.getString(it) } }.orEmpty()
    val actual = destinos.first { it.id == app.pestana }
    Scaffold(
        containerColor = Papel, contentWindowInsets = WindowInsets(0, 0, 0, 0),
        bottomBar = { BarraInferior(destinos.filter { it.id in permitidas }, app.pestana) { app.pestana = it; app.mensaje = "" } }
    ) { margen ->
        Column(Modifier.padding(margen).fillMaxSize()) {
            val nombre = app.yo?.optString("name").orEmpty()
            Cabecera(if (nombre.isBlank()) "PlacetaID" else "Hola, ${nombre.substringBefore(' ')}", actual.nombre, Iconos.Cuenta, "Tu cuenta") { app.verCuenta = true }
            AnimatedContent(app.pestana, label = "pestana", transitionSpec = {
                (fadeIn(tween(260, 60)) + slideInVertically(tween(320)) { it / 16 }) togetherWith fadeOut(tween(120))
            }) { pestana ->
                Cuerpo(app) {
                    if (app.yo == null) Boton("Probar otra vez") { app.alEntrar() }
                    else if (pestana in permitidas) when (pestana) {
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

/** Zona desplazable con el progreso y los errores. */
@Composable
private fun Cuerpo(app: MainActivity, contenido: @Composable ColumnScope.() -> Unit) = Column(
    Modifier.fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 16.dp),
    verticalArrangement = Arrangement.spacedBy(14.dp)
) {
    if (app.ocupado) LinearProgressIndicator(Modifier.fillMaxWidth().clip(CircleShape), color = Morado, trackColor = Palido)
    if (app.mensaje.isNotBlank()) Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(RojoClaro).padding(14.dp), Arrangement.spacedBy(10.dp)) {
        Icon(Iconos.Info, null, Modifier.size(20.dp), tint = Rojo)
        Text(app.mensaje, color = Rojo, fontWeight = FontWeight.SemiBold)
    }
    contenido()
}

@Composable
private fun Campo(
    valor: String, etiqueta: String, tipo: KeyboardType = KeyboardType.Text, icono: ImageVector? = null, secreto: Boolean = false, cambiar: (String) -> Unit
) {
    var ver by remember { mutableStateOf(false) }
    OutlinedTextField(
        valor, cambiar, Modifier.fillMaxWidth(), label = { Text(etiqueta) }, singleLine = true, shape = RoundedCornerShape(18.dp),
        leadingIcon = icono?.let { { Icon(it, null, Modifier.size(20.dp), tint = Morado) } },
        trailingIcon = if (secreto) ({ IconButton({ ver = !ver }) { Icon(if (ver) Iconos.OjoNo else Iconos.Ojo, if (ver) "Ocultar" else "Mostrar", Modifier.size(20.dp)) } }) else null,
        keyboardOptions = KeyboardOptions(keyboardType = tipo, autoCorrectEnabled = false),
        visualTransformation = if (secreto && !ver) PasswordVisualTransformation() else VisualTransformation.None,
        colors = OutlinedTextFieldDefaults.colors(unfocusedBorderColor = Linea, focusedBorderColor = Morado, unfocusedContainerColor = Papel, focusedContainerColor = Color.White)
    )
}

@Composable
private fun FilaEnlace(icono: ImageVector, titulo: String, detalle: String, pulsar: () -> Unit) = Row(
    Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).clickable(onClick = pulsar).padding(vertical = 6.dp),
    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)
) {
    Sello(icono, 42.dp)
    Column(Modifier.weight(1f)) {
        Text(titulo, fontWeight = FontWeight.Bold)
        Text(detalle, color = Apagado, fontSize = 12.sp, lineHeight = 16.sp)
    }
    Icon(Iconos.Siguiente, null, Modifier.size(20.dp), tint = Apagado)
}

@Composable
private fun Vincular(app: MainActivity) {
    var dip by remember { mutableStateOf("") }
    var clave by remember { mutableStateOf("") }
    var totp by remember { mutableStateOf("") }
    var pideTotp by remember { mutableStateOf(false) }
    var acepto by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().imePadding().verticalScroll(rememberScrollState())) {
        Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(bottomStart = 40.dp, bottomEnd = 40.dp)).background(Fondo)) {
            Roseta(220.dp, Color.White.copy(alpha = .06f), Modifier.align(Alignment.TopStart).offset((-90).dp, (-40).dp).rotate(giro(70)))
            Roseta(160.dp, Color.White.copy(alpha = .08f), Modifier.align(Alignment.BottomEnd).offset(50.dp, 40.dp).rotate(-giro(50)))
            Column(Modifier.fillMaxWidth().statusBarsPadding().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Entrada {
                    Box(contentAlignment = Alignment.Center) {
                        Roseta(112.dp, Color.White, Modifier.rotate(giro(30)))
                        Image(painterResource(R.drawable.marca_oscura), "Grupo de La Placeta", Modifier.size(58.dp))
                    }
                }
                Text("PlacetaID", color = Color.White, style = MaterialTheme.typography.headlineLarge)
                Text("Tu identidad de La Placeta, en tu móvil.", color = Suave, textAlign = TextAlign.Center)
            }
        }
        Column(Modifier.padding(16.dp).navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Entrada(1) {
                Tarjeta {
                    Text("Vincula este móvil", style = MaterialTheme.typography.titleLarge)
                    if (app.mensaje.isNotBlank()) Text(app.mensaje, color = Rojo, fontWeight = FontWeight.SemiBold)
                    if (app.ocupado) LinearProgressIndicator(Modifier.fillMaxWidth(), color = Morado, trackColor = Palido)
                    Campo(dip, "DIP", icono = Iconos.Cuenta) { dip = it.uppercase().take(9) }
                    Campo(clave, "Contraseña", KeyboardType.Password, Iconos.Candado, true) { clave = it.take(64) }
                    if (pideTotp) Campo(totp, "Código del Autentificador", KeyboardType.Number, Iconos.Llave) { totp = it.filter(Char::isDigit).take(6) }
                    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable { acepto = !acepto }, verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(acepto, { acepto = it })
                        Text("He leído y acepto los términos y la política de privacidad.", fontSize = 13.sp, lineHeight = 18.sp)
                    }
                    Boton("Vincular", Modifier.fillMaxWidth(), Iconos.Huella, activo = dip.length == 9 && clave.isNotEmpty() && acepto && !app.ocupado) {
                        app.confirmar("Vincular este móvil") {
                            try {
                                val r = pedir("/app/link", cuerpo = cuerpo("dip" to dip, "password" to clave, "totp" to totp, "deviceName" to Build.MODEL, "acceptTerms" to true, "legalVersion" to VERSION_LEGAL))
                                app.caja.guardar("token", r.getString("deviceToken"))
                                app.token = r.getString("deviceToken")
                                clave = ""
                                app.exito = "Móvil vinculado"
                                app.alEntrar()
                            } catch (e: Fallo) {
                                if (e.codigo == "TOTP_REQUIRED") pideTotp = true
                                throw e
                            }
                        }
                    }
                }
            }
            Entrada(2) { Documentos(app) }
        }
    }
}

@Composable
private fun Documentos(app: MainActivity) = Tarjeta {
    FilaEnlace(Iconos.Escudo, TERMINOS.titulo, "Cómo se usa tu identidad y qué servicios abre") { app.documento = TERMINOS }
    FilaEnlace(Iconos.Candado, PRIVACIDAD.titulo, "Qué datos se usan y cómo los controlas") { app.documento = PRIVACIDAD }
    FilaEnlace(Iconos.Movil, EN_ESTA_APP.titulo, "Qué guarda la app y cómo avisa") { app.documento = EN_ESTA_APP }
}

@Composable
private fun Legal(app: MainActivity, documento: Documento) {
    BackHandler { app.documento = null }
    Column(Modifier.fillMaxSize()) {
        Cabecera("Versión $VERSION_LEGAL", documento.titulo, Iconos.Cerrar, "Cerrar") { app.documento = null }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp).navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            documento.apartados.forEachIndexed { i, (titulo, texto) ->
                Entrada(i) {
                    Tarjeta {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Box(contentAlignment = Alignment.Center) {
                                Roseta(32.dp, Palido)
                                Text("${i + 1}", color = Morado, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            }
                            Text(titulo, style = MaterialTheme.typography.titleMedium)
                        }
                        Text(texto, color = Apagado, lineHeight = 23.sp)
                    }
                }
            }
        }
    }
}

@Composable
private fun Cuenta(app: MainActivity) {
    BackHandler { app.verCuenta = false }
    var dispositivos by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    LaunchedEffect(Unit) { app.lanzar { dispositivos = pedir("/app/devices", app.token).lista("devices") } }
    Column(Modifier.fillMaxSize()) {
        Cabecera("DIP ${app.yo?.optString("dip").orEmpty()}", app.yo?.optString("name") ?: "Tu cuenta", Iconos.Cerrar, "Cerrar") { app.verCuenta = false }
        Cuerpo(app) {
            Entrada {
                Tarjeta {
                    Text("Dispositivos vinculados", style = MaterialTheme.typography.titleMedium)
                    dispositivos.forEach { d ->
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Sello(if (d.optString("method") == "desktop") Iconos.Pantalla else Iconos.Movil, 42.dp)
                            Column(Modifier.weight(1f)) {
                                Text(d.optString("name"), fontWeight = FontWeight.Bold)
                                if (d.optBoolean("current")) Etiqueta("Este móvil", VerdeClaro, Verde)
                            }
                            Boton("Desvincular", estilo = Estilo.TEXTO) {
                                app.confirmar("Desvincular un dispositivo") {
                                    pedir("/app/devices/${d.getString("id")}", app.token, metodo = "DELETE")
                                    if (d.optBoolean("current")) app.olvidar() else dispositivos = dispositivos - d
                                    app.exito = "Dispositivo desvinculado"
                                }
                            }
                        }
                    }
                }
            }
            Entrada(1) { Documentos(app) }
            Spacer(Modifier.navigationBarsPadding())
        }
    }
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
        app.exito = if (si) "Acceso aprobado" else "Acceso rechazado"
    }
    if (solicitudes?.isEmpty() == true) Vacio(Iconos.Escudo, "Todo en orden", "Cuando alguien quiera entrar con tu PlacetaID, lo verás aquí.")
    solicitudes?.forEachIndexed { i, s ->
        Entrada(i) {
            Tarjeta {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Sello(Iconos.Huella)
                    Column(Modifier.weight(1f)) {
                        Text(s.optString("servicio"), style = MaterialTheme.typography.titleMedium)
                        Text(s.optString("servicioUrl").takeIf { it != "null" }.orEmpty(), color = Apagado, fontSize = 12.sp)
                    }
                }
                CodigoEnCasillas(s.optString("codigo"))
                Text(
                    if (app.codigoEnlace == s.optString("codigo")) "Es la solicitud que acabas de abrir." else "Aprueba solo si este código coincide con el de la pantalla.",
                    Modifier.fillMaxWidth(), color = Apagado, textAlign = TextAlign.Center
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Boton("Rechazar", Modifier.weight(1f), Iconos.Cerrar, Estilo.CONTORNO, !app.ocupado) { decidir(s.optString("_id"), false) }
                    Boton("Aprobar", Modifier.weight(1f), Iconos.Check, activo = !app.ocupado) { decidir(s.optString("_id"), true) }
                }
            }
        }
    }
}

@Composable
private fun CodigoEnCasillas(codigo: String) = Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(5.dp)) {
    codigo.forEach { letra ->
        Box(Modifier.weight(1f).height(48.dp).clip(RoundedCornerShape(12.dp)).background(Palido), contentAlignment = Alignment.Center) {
            Text(letra.toString(), style = MaterialTheme.typography.titleLarge, color = Tinta)
        }
    }
}

/** Anillo de cuenta atrás con el contenido en el centro. */
@Composable
private fun CuentaAtras(resto: Float, segundos: Long) = Box(contentAlignment = Alignment.Center) {
    CircularProgressIndicator(progress = { resto }, Modifier.size(52.dp), color = Morado, trackColor = Palido, strokeWidth = 5.dp)
    Text("$segundos", fontWeight = FontWeight.Bold, fontSize = 13.sp)
}

@Composable
private fun Codigos(app: MainActivity) {
    var secreto by remember { mutableStateOf(app.caja.leer("totp")) }
    var visible by remember { mutableStateOf(false) }
    var clave by remember { mutableStateOf("") }
    var sustituir by remember { mutableStateOf(false) }
    var ahora by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var presentacion by remember { mutableStateOf<Pair<String, Long>?>(null) }
    LaunchedEffect(Unit) { while (true) { ahora = System.currentTimeMillis(); delay(500) } }
    val dip = app.yo?.optString("dip").orEmpty()

    Entrada {
        Tarjeta {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Sello(Iconos.Llave)
                Text("Código de acceso", style = MaterialTheme.typography.titleMedium)
            }
            val actual = secreto
            if (actual == null) {
                Text("Actívalo para entrar escribiendo el código en la pasarela.", color = Apagado)
                Campo(clave, "Tu contraseña", KeyboardType.Password, Iconos.Candado, true) { clave = it.take(64) }
                Boton(if (sustituir) "Sustituir el anterior" else "Activar", Modifier.fillMaxWidth(), activo = clave.isNotEmpty() && !app.ocupado) {
                    app.confirmar("Activar los códigos") {
                        try {
                            val r = pedir("/app/authenticator", app.token, cuerpo("password" to clave, "replace" to sustituir))
                            secreto = r.getString("secret")
                            app.caja.guardar("totp", secreto)
                            clave = ""
                            app.exito = "Códigos activados"
                        } catch (e: Fallo) {
                            if (e.codigo == "AUTHENTICATOR_EXISTS") sustituir = true
                            throw e
                        }
                    }
                }
            } else if (visible) {
                val codigo = codigoTotp(actual, ahora)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    AnimatedContent(codigo, Modifier.weight(1f), label = "codigo") {
                        Text("${it.take(3)} ${it.drop(3)}", style = MaterialTheme.typography.headlineLarge, fontSize = 42.sp, letterSpacing = .04.em)
                    }
                    CuentaAtras(1f - (ahora % 30_000) / 30_000f, 30 - (ahora / 1000 % 30))
                }
            } else Boton("Ver código", Modifier.fillMaxWidth(), Iconos.Ojo) { app.confirmar("Ver el código") { visible = true } }
        }
    }

    Entrada(1) {
        Tarjeta {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Sello(Iconos.Qr)
                Column {
                    Text("Identificarme en persona", style = MaterialTheme.typography.titleMedium)
                    Text("Código de un solo uso", color = Apagado, fontSize = 12.sp)
                }
            }
            val vigente = presentacion?.takeIf { it.second > ahora }
            if (vigente != null) {
                Text("DIP $dip", color = Apagado)
                CodigoEnCasillas(vigente.first)
                Text("Caduca en ${(vigente.second - ahora) / 1000} s", color = Apagado)
            }
            Boton("Generar código", Modifier.fillMaxWidth(), estilo = Estilo.CONTORNO, activo = !app.ocupado) {
                app.confirmar("Generar un código") {
                    val r = pedir("/public/presentations", cuerpo = cuerpo("identities" to JSONArray().put(cuerpo("dip" to dip, "deviceToken" to app.token))))
                    presentacion = r.lista("identities").first().getString("code") to System.currentTimeMillis() + r.optLong("ttlSeconds", 60) * 1000
                }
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
    if (documentos?.isEmpty() == true) Vacio(Iconos.Firma, "Nada que firmar", "Los documentos que te envíen aparecerán aquí.")
    documentos?.forEachIndexed { i, d ->
        val id = d.getString("id")
        val estado = d.optString("status")
        Entrada(i) {
            Tarjeta {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Sello(Iconos.Documento)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(d.optString("title"), style = MaterialTheme.typography.titleMedium)
                        when (estado) {
                            "firmado" -> Etiqueta("Firmado", VerdeClaro, Verde)
                            "rechazado" -> Etiqueta("Rechazado", RojoClaro, Rojo)
                            else -> Etiqueta("Pendiente", AmbarClaro, Ambar)
                        }
                    }
                }
                if (abierto == id) {
                    Text(d.optString("content").ifBlank { "Este documento no trae texto: fírmalo solo si lo has leído por otra vía." }, lineHeight = 23.sp)
                    if (estado == "pendiente") Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        listOf("reject" to "Rechazar", "sign" to "Firmar").forEach { (accion, nombre) ->
                            val firma = accion == "sign"
                            Boton(nombre, Modifier.weight(1f), if (firma) Iconos.Firma else Iconos.Cerrar, if (firma) Estilo.PRINCIPAL else Estilo.CONTORNO, !app.ocupado) {
                                app.confirmar("$nombre «${d.optString("title")}»") {
                                    pedir("/app/documents/${Uri.encode(id)}/$accion", app.token, cuerpo("hash" to d.getString("hash")))
                                    app.exito = if (firma) "Documento firmado" else "Documento rechazado"
                                    cargar()
                                }
                            }
                        }
                    }
                } else Boton("Leer documento", Modifier.fillMaxWidth(), estilo = Estilo.CONTORNO) { abierto = id }
            }
        }
    }
}

@Composable
private fun Votaciones(app: MainActivity) {
    var votaciones by remember { mutableStateOf<List<JSONObject>?>(null) }
    suspend fun cargar() { votaciones = pedir("/app/public/elections", app.token).lista("elections") }
    LaunchedEffect(Unit) { app.lanzar { cargar() } }
    if (votaciones?.isEmpty() == true) Vacio(Iconos.Voto, "Sin votaciones", "Cuando se abra una urna en la que puedas votar, te avisaremos.")
    votaciones?.forEachIndexed { i, v ->
        var eleccion by remember(v.optString("id")) { mutableStateOf("") }
        Entrada(i) {
            Tarjeta {
                Etiqueta(v.optString("categoryLabel"))
                Text(v.optString("title"), style = MaterialTheme.typography.titleLarge)
                Text(v.optString("description"), color = Apagado)
                val justificante = v.optString("receipt").takeIf { !v.isNull("receipt") }
                if (justificante != null) {
                    Etiqueta("Ya has votado", VerdeClaro, Verde)
                    Text("Justificante: $justificante", fontWeight = FontWeight.Bold)
                } else if (v.optString("status") != "open") Etiqueta("Urna cerrada")
                else {
                    v.lista("choices").forEach { o ->
                        val elegida = eleccion == o.getString("id")
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(if (elegida) Palido else Papel)
                                .border(2.dp, if (elegida) Morado else Linea, RoundedCornerShape(16.dp)).clickable { eleccion = o.getString("id") }.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(o.optString("label"), Modifier.weight(1f), fontWeight = FontWeight.SemiBold)
                            if (elegida) Sello(Iconos.Check, 28.dp, Morado, Color.White) else Roseta(28.dp, Linea)
                        }
                    }
                    Boton("Votar", Modifier.fillMaxWidth(), Iconos.Voto, activo = eleccion.isNotEmpty() && !app.ocupado) {
                        app.confirmar("Depositar tu voto. No se puede cambiar.") {
                            pedir("/app/public/elections/${v.getString("id")}/vote", app.token, cuerpo("choice" to eleccion))
                            app.exito = "Voto depositado"
                            cargar()
                        }
                    }
                }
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
        app.exito = "Guardado"
        cargar()
    }
    val d = datos ?: return
    if (d.lista("minors").isEmpty()) Vacio(Iconos.Familia, "Sin menores a tu cargo", "Las cuentas Junior que des de alta aparecerán aquí.")
    d.lista("minors").forEachIndexed { i, m ->
        Entrada(i) {
            Tarjeta {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(contentAlignment = Alignment.Center) {
                        Roseta(52.dp, Morado)
                        Text(m.optString("name").take(1), color = Color.White, style = MaterialTheme.typography.titleLarge)
                    }
                    Column {
                        Text(m.optString("name"), style = MaterialTheme.typography.titleMedium)
                        Text("DIP ${m.optString("dip")}", color = Apagado)
                    }
                }
            }
        }
    }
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
        Entrada(1) {
            Tarjeta {
                Text("Placetas de ${c.optString("nombre")}", color = Apagado)
                Text("${c.opt("saldo")} Pz", style = MaterialTheme.typography.headlineLarge)
                Interruptor(Iconos.Candado, "Bloquear la cuenta", c.optBoolean("bloqueada")) { ordenar("Cambiar el bloqueo", control(it)) }
                Interruptor(Iconos.Familia, "Yo apruebo sus amigos", c.optBoolean("aprobarAmigos")) { ordenar("Cambiar quién aprueba", cuerpo("accion" to "modo", "iban" to iban, "aprobar" to it)) }
            }
        }
        Entrada(2) {
            Tarjeta {
                Text("Límites de gasto", style = MaterialTheme.typography.titleMedium)
                Campo(operacion, "Cada vez (Pz)", KeyboardType.Decimal) { operacion = it }
                Campo(dia, "Al día (Pz)", KeyboardType.Decimal) { dia = it }
                Campo(mes, "Al mes (Pz)", KeyboardType.Decimal) { mes = it }
                Boton("Guardar límites", Modifier.fillMaxWidth(), activo = !app.ocupado) { ordenar("Guardar los límites", control(c.optBoolean("bloqueada"))) }
                val socio = c.optJSONObject("membresia")
                if (socio != null && socio.optString("estado") != "active") Boton("Pagar cuota (${socio.opt("cuota")} Pz)", Modifier.fillMaxWidth(), estilo = Estilo.CONTORNO) {
                    ordenar("Pagar la cuota", cuerpo("accion" to "cuota", "iban" to iban))
                }
            }
        }
        val amigos = c.lista("amigos").filter { it.optString("estado") != "rechazado" }
        if (amigos.isNotEmpty()) Entrada(3) {
            Tarjeta {
                Text("Amigos", style = MaterialTheme.typography.titleMedium)
                amigos.forEach { a ->
                    val pendiente = a.optString("estado") == "pendiente"
                    Text("${a.optString("alias")} · ${a.optString("nombre")}", fontWeight = FontWeight.Bold)
                    if (pendiente) Etiqueta("Pide ser su amigo", AmbarClaro, Ambar)
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Boton(if (pendiente) "Rechazar" else "Quitar", Modifier.weight(1f), estilo = Estilo.CONTORNO) {
                            ordenar("Quitar amigo", cuerpo("accion" to "amigo", "id" to a.getString("id"), "aprobar" to false))
                        }
                        if (pendiente) Boton("Aprobar", Modifier.weight(1f), Iconos.Check) { ordenar("Aprobar amigo", cuerpo("accion" to "amigo", "id" to a.getString("id"), "aprobar" to true)) }
                    }
                }
            }
        }
    }
}

@Composable
private fun Interruptor(icono: ImageVector, texto: String, activo: Boolean, cambiar: (Boolean) -> Unit) = Row(
    Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)
) {
    Icon(icono, null, Modifier.size(20.dp), tint = Morado)
    Text(texto, Modifier.weight(1f), fontWeight = FontWeight.SemiBold)
    Switch(activo, cambiar, colors = SwitchDefaults.colors(checkedTrackColor = Morado))
}
