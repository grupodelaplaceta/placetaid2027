package org.laplaceta.placetaid

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject

/* Los textos siguen las reglas de PlacetaONE (Código, arts. 39-44 y 50) y su control parental. */
private val GUIA_FAMILIA = Guia(
    "Cómo funciona el control parental", "Las cuentas Junior son para menores. Tú las cuidas, pero el dinero es del menor.",
    listOf(
        Punto(Iconos.Familia, "Quién manda", "La persona tutora principal cambia los ajustes. El menor de 16 no usa esta app."),
        Punto(Iconos.Escudo, "Con quién puede mover Placetas", "Con otras cuentas Junior y con las cuentas oficiales que autorice la Junta. No con adultos ni empresas."),
        Punto(Iconos.Candado, "Qué puedes hacer", "Bloquear la cuenta, poner topes de gasto, revisar amigos y pagar la cuota."),
        Punto(Iconos.Info, "Sin deudas", "No hay créditos, ni descubierto, ni tarjeta de crédito."),
        Punto(Iconos.Cuenta, "Cuando crezca", "Desde los 16 puede pasar a Placeta Joven con tu consentimiento. A los 18 la cuenta pasa a ser solo suya.")
    )
)
private val GUIA_BLOQUEO = Guia(
    "Bloquear la cuenta", "Una pausa inmediata. La activas y la quitas cuando quieras.",
    listOf(
        Punto(Iconos.Candado, "Qué pasa", "El menor no puede gastar ni enviar Placetas. Su saldo no se pierde."),
        Punto(Iconos.Info, "No es un castigo", "No puede dejarle sin comida, transporte escolar o salud, ni frena los cobros obligatorios.")
    )
)
private val GUIA_LIMITES = Guia(
    "Límites de gasto", "Topes en Placetas. Lo que pase de un tope se rechaza solo.",
    listOf(
        Punto(Iconos.Voto, "Cada vez", "Lo máximo en una sola operación. Si lo dejas vacío, se aplica el tope general (normalmente 20 Pz)."),
        Punto(Iconos.Llave, "Al día", "La suma de lo gastado en un día. Vacío: sin tope diario."),
        Punto(Iconos.Documento, "Al mes", "La suma de lo gastado en un mes. Vacío: sin tope mensual.")
    )
)
private val GUIA_AMIGOS = Guia(
    "Amigos", "El menor solo puede enviar Placetas desde su app a sus amigos aprobados, que son otras cuentas Junior.",
    listOf(
        Punto(Iconos.Check, "Yo apruebo: activado", "Cada amigo nuevo espera tu respuesta. Si lo rechazas, sigue rechazado."),
        Punto(Iconos.Familia, "Yo apruebo: desactivado", "Los amigos que añada quedan aprobados al momento. Puedes quitarlos cuando quieras."),
        Punto(Iconos.Info, "Si no lo cambias", "Se activa para menores de 7 años y se desactiva a partir de esa edad.")
    )
)
private val GUIA_CUOTA = Guia(
    "Cuota de la cuenta", "La cuenta Junior puede tener una cuota periódica, que se paga con su propio saldo.",
    listOf(
        Punto(Iconos.Info, "Si no está al día", "El menor no puede gastar. Puede seguir recibiendo y conserva su saldo."),
        Punto(Iconos.Check, "Sin recargos", "Si falta saldo no se genera deuda ni interés.")
    )
)

val guiaDeMuestra get() = GUIA_FAMILIA

@Composable
fun Familia(app: MainActivity) {
    var datos by remember { mutableStateOf<JSONObject?>(null) }
    suspend fun cargar() { datos = pedir("/app/public/family", app.token) }
    LaunchedEffect(Unit) { app.lanzar { cargar() } }
    fun ordenar(motivo: String, orden: JSONObject) = app.confirmar(motivo) {
        pedir("/app/public/family", app.token, orden)
        app.exito = "Guardado"
        cargar()
    }

    Entrada {
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(Tinta).clickable { app.hoja = GUIA_FAMILIA }.padding(16.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Sello(Iconos.Info, 48.dp, Color.White, Morado)
            Column(Modifier.weight(1f)) {
                Text("¿Cómo funciona?", color = Color.White, style = MaterialTheme.typography.titleMedium)
                Text("El control parental, explicado fácil", color = Suave, fontSize = 13.sp)
            }
            Icon(Iconos.Siguiente, null, tint = Color.White)
        }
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
        val nombre = c.optString("nombre")
        fun limite(campo: String) = if (c.isNull(campo)) "" else c.optString(campo)
        var operacion by remember(c.toString()) { mutableStateOf(limite("limiteOperacion")) }
        var dia by remember(c.toString()) { mutableStateOf(limite("limiteDia")) }
        var mes by remember(c.toString()) { mutableStateOf(limite("limiteMes")) }
        fun control(bloqueada: Boolean) = cuerpo(
            "accion" to "control", "iban" to iban, "bloqueada" to bloqueada,
            "limiteOperacion" to operacion.ifBlank { null }, "limiteDia" to dia.ifBlank { null }, "limiteMes" to mes.ifBlank { null }
        )
        Entrada(1) {
            Tarjeta {
                Text("Placetas de $nombre", color = Apagado)
                Text("${c.opt("saldo")} Pz", style = MaterialTheme.typography.headlineLarge)
                val bloqueada = c.optBoolean("bloqueada")
                Ajuste(Iconos.Candado, "Bloquear la cuenta", if (bloqueada) "Ahora mismo no puede gastar ni enviar." else "Para en seco gastos y envíos.", bloqueada, { app.hoja = GUIA_BLOQUEO }) { activar ->
                    app.pregunta = Pregunta(
                        Iconos.Candado, if (activar) "¿Bloquear la cuenta de $nombre?" else "¿Desbloquear la cuenta de $nombre?",
                        if (activar) "No podrá gastar ni enviar Placetas hasta que la desbloquees. Su saldo se conserva." else "Volverá a poder gastar dentro de sus límites.",
                        if (activar) "Bloquear" else "Desbloquear"
                    ) { ordenar("Cambiar el bloqueo", control(activar)) }
                }
                val apruebo = c.optBoolean("aprobarAmigos")
                Ajuste(Iconos.Familia, "Yo apruebo sus amigos", if (apruebo) "Cada amigo nuevo espera tu respuesta." else "Añade amigos sin preguntarte.", apruebo, { app.hoja = GUIA_AMIGOS }) {
                    ordenar("Cambiar quién aprueba", cuerpo("accion" to "modo", "iban" to iban, "aprobar" to it))
                }
            }
        }
        Entrada(2) {
            Tarjeta {
                Titulo("Límites de gasto", "Lo que pase del tope se rechaza.") { app.hoja = GUIA_LIMITES }
                Campo(operacion, "Cada vez (Pz)", KeyboardType.Decimal) { operacion = it }
                Campo(dia, "Al día (Pz)", KeyboardType.Decimal) { dia = it }
                Campo(mes, "Al mes (Pz)", KeyboardType.Decimal) { mes = it }
                Boton("Guardar límites", Modifier.fillMaxWidth(), activo = !app.ocupado) { ordenar("Guardar los límites", control(c.optBoolean("bloqueada"))) }
            }
        }
        val socio = c.optJSONObject("membresia")
        if (socio != null) Entrada(3) {
            Tarjeta {
                val alDia = socio.optString("estado") == "active"
                Titulo("Cuota de la cuenta", if (alDia) "Está al día." else "Pendiente: ahora no puede gastar.") { app.hoja = GUIA_CUOTA }
                if (!alDia) Boton("Pagar cuota (${socio.opt("cuota")} Pz)", Modifier.fillMaxWidth(), estilo = Estilo.CONTORNO) {
                    app.pregunta = Pregunta(Iconos.Check, "¿Pagar la cuota?", "Se cobran ${socio.opt("cuota")} Pz del saldo de $nombre.", "Pagar") {
                        ordenar("Pagar la cuota", cuerpo("accion" to "cuota", "iban" to iban))
                    }
                }
            }
        }
        val compras = c.lista("compras")
        if (compras.isNotEmpty()) Entrada(3) {
            Tarjeta {
                Text("Compras por aprobar", style = MaterialTheme.typography.titleMedium)
                compras.forEach { k ->
                    Text("${k.optString("titulo")} · ${k.opt("precio")} Pz", fontWeight = FontWeight.Bold)
                    fun decidir(si: Boolean) = ordenar(if (si) "Aprobar la compra" else "Rechazar la compra", cuerpo("accion" to "compra", "id" to k.getString("id"), "aprobar" to si))
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Boton("Rechazar", Modifier.weight(1f), estilo = Estilo.CONTORNO) { decidir(false) }
                        Boton("Aprobar", Modifier.weight(1f), Iconos.Check) {
                            app.pregunta = Pregunta(Iconos.Check, "¿Aprobar la compra?", "Se cobran ${k.opt("precio")} Pz del saldo de $nombre.", "Aprobar") { decidir(true) }
                        }
                    }
                }
            }
        }
        val amigos = c.lista("amigos").filter { it.optString("estado") != "rechazado" }
        Entrada(3) {
            Tarjeta {
                Titulo("Amigos", if (amigos.isEmpty()) "Todavía no tiene." else "A quién puede enviar Placetas.") { app.hoja = GUIA_AMIGOS }
                amigos.forEach { a ->
                    val pendiente = a.optString("estado") == "pendiente"
                    Text("${a.optString("alias")} · ${a.optString("nombre")}", fontWeight = FontWeight.Bold)
                    if (pendiente) Etiqueta("Pide ser su amigo", AmbarClaro, Ambar)
                    fun decidir(si: Boolean) = ordenar(if (si) "Aprobar amigo" else "Quitar amigo", cuerpo("accion" to "amigo", "id" to a.getString("id"), "aprobar" to si))
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Boton(if (pendiente) "Rechazar" else "Quitar", Modifier.weight(1f), estilo = Estilo.CONTORNO) {
                            app.pregunta = Pregunta(Iconos.Familia, "¿${if (pendiente) "Rechazar" else "Quitar"} a ${a.optString("alias")}?", "$nombre no podrá enviarle Placetas.", if (pendiente) "Rechazar" else "Quitar") { decidir(false) }
                        }
                        if (pendiente) Boton("Aprobar", Modifier.weight(1f), Iconos.Check) { decidir(true) }
                    }
                }
            }
        }
    }
}

@Composable
private fun Ayuda(tema: String, abrir: () -> Unit) = IconButton(abrir, Modifier.size(40.dp).clip(CircleShape).background(Palido)) {
    Icon(Iconos.Info, "Qué es: $tema", Modifier.size(20.dp), tint = Morado)
}

@Composable
private fun Titulo(titulo: String, detalle: String, ayuda: () -> Unit) = Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
    Column(Modifier.weight(1f)) {
        Text(titulo, style = MaterialTheme.typography.titleMedium)
        Text(detalle, color = Apagado, fontSize = 13.sp)
    }
    Ayuda(titulo, ayuda)
}

/** Un ajuste con su explicación corta, el botón de ayuda y el interruptor. */
@Composable
private fun Ajuste(icono: ImageVector, titulo: String, detalle: String, activo: Boolean, ayuda: () -> Unit, cambiar: (Boolean) -> Unit) =
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Papel).padding(12.dp), Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Icon(icono, null, Modifier.size(20.dp), tint = Morado)
            Text(titulo, Modifier.weight(1f), fontWeight = FontWeight.Bold)
            Switch(activo, cambiar, colors = SwitchDefaults.colors(checkedTrackColor = Morado))
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(detalle, Modifier.weight(1f), color = Apagado, fontSize = 13.sp, lineHeight = 18.sp)
            Ayuda(titulo, ayuda)
        }
    }
