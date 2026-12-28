package org.laplaceta.placetaid

import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

const val LEMA = "Seas como seas, todos somos La Placeta."

/** Pasos: 0 bienvenida, 1 DIP, 2 contraseña, 3 condiciones, 4 código (solo si la cuenta lo pide). */
@Composable
fun Acceso(app: MainActivity) {
    var dip by remember { mutableStateOf("") }
    var clave by remember { mutableStateOf("") }
    var totp by remember { mutableStateOf("") }
    var acepto by remember { mutableStateOf(false) }
    val paso = app.paso
    fun ir(n: Int) { app.mensaje = ""; app.paso = n }
    BackHandler(paso > 0) { ir(if (paso == 4) 2 else paso - 1) }

    fun vincular() = app.confirmar("Vincular este móvil") {
        try {
            val r = pedir("/app/link", cuerpo = cuerpo("dip" to dip, "password" to clave, "totp" to totp, "deviceName" to Build.MODEL, "acceptTerms" to true, "legalVersion" to VERSION_LEGAL))
            app.caja.guardar("token", r.getString("deviceToken"))
            app.token = r.getString("deviceToken")
            clave = ""
            app.paso = 0
            app.exito = "Móvil vinculado\n$LEMA"
            app.alEntrar()
        } catch (e: Fallo) {
            if (e.codigo == "TOTP_REQUIRED") app.paso = 4
            if (e.codigo != "TOTP_REQUIRED" || totp.isNotEmpty()) throw e
        }
    }

    Box(Modifier.fillMaxSize().background(Papel)) {
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding().padding(horizontal = 24.dp, vertical = 8.dp)) {
            if (paso > 0) Row(Modifier.fillMaxWidth().height(52.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                IconButton({ ir(if (paso == 4) 2 else paso - 1) }, Modifier.clip(CircleShape).background(Palido)) { Icon(Iconos.Atras, "Atrás", tint = Tinta) }
                Row(Modifier.weight(1f), Arrangement.spacedBy(6.dp)) {
                    (1..3).forEach { n -> Box(Modifier.weight(1f).height(6.dp).clip(CircleShape).background(if (n <= paso) Morado else Linea)) }
                }
                Text("${minOf(paso, 3)} de 3", color = Apagado, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
            AnimatedContent(paso, Modifier.weight(1f), label = "paso", transitionSpec = {
                val sentido = if (targetState > initialState) 1 else -1
                (slideInHorizontally(tween(420)) { sentido * it / 3 } + fadeIn(tween(420))) togetherWith (slideOutHorizontally(tween(260)) { -sentido * it / 3 } + fadeOut(tween(160)))
            }) { actual ->
                when (actual) {
                    0 -> Bienvenida(app) { ir(1) }
                    1 -> Paso(app, Iconos.Cuenta, "¿Cuál es tu DIP?", "Es tu número de identidad de La Placeta: 9 caracteres.", "Continuar", dip.length == 9, { ir(2) }, { app.hoja = app.ayudaAcceso(1, dip) }) {
                        CampoGrande(dip, "DIP") { dip = it.uppercase().take(9) }
                    }
                    2 -> Paso(app, Iconos.Candado, "Tu contraseña", "La misma que usas al entrar con PlacetaID. No se guarda en el móvil.", "Continuar", clave.isNotEmpty(), { ir(3) }, { app.hoja = app.ayudaAcceso(2, dip) }) {
                        CampoGrande(clave, "Contraseña", KeyboardType.Password, secreto = true) { clave = it.take(64) }
                    }
                    3 -> Paso(app, Iconos.Escudo, "Antes de vincular", "Léelo con calma. Puedes abrir cada documento.", "Vincular este móvil", acepto, ::vincular, { app.hoja = app.ayudaAcceso(3, dip) }, Iconos.Huella) {
                        listOf(TERMINOS, PRIVACIDAD, EN_ESTA_APP).forEach { d ->
                            Row(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color.White).border(1.dp, Linea, RoundedCornerShape(18.dp)).clickable { app.documento = d }.padding(14.dp),
                                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Icon(Iconos.Documento, null, Modifier.size(20.dp), tint = Morado)
                                Text(d.titulo, Modifier.weight(1f), color = Tinta, fontWeight = FontWeight.SemiBold)
                                Icon(Iconos.Siguiente, null, Modifier.size(18.dp), tint = Apagado)
                            }
                        }
                        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable { acepto = !acepto }, verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(acepto, { acepto = it }, colors = CheckboxDefaults.colors(checkedColor = Morado, uncheckedColor = Apagado))
                            Text("He leído y acepto los términos y la política de privacidad.", color = Tinta, fontSize = 13.sp, lineHeight = 18.sp)
                        }
                    }
                    4 -> Paso(app, Iconos.Llave, "Un código más", "Tu cuenta tiene Autentificador activado. Escribe los 6 números.", "Vincular este móvil", totp.length == 6, ::vincular, { app.hoja = app.ayudaAcceso(4, dip) }, Iconos.Huella) {
                        CampoGrande(totp, "Código", KeyboardType.Number) { totp = it.filter(Char::isDigit).take(6) }
                    }
                }
            }
        }
    }
}

@Composable
private fun Bienvenida(app: MainActivity, empezar: () -> Unit) = Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
    Spacer(Modifier.weight(1f))
    Entrada { LogoPlacetaID(96.dp, Modifier.fillMaxWidth()) }
    Spacer(Modifier.height(32.dp))
    Entrada(1) { Text(LEMA, color = Tinta, style = MaterialTheme.typography.headlineLarge, textAlign = TextAlign.Center) }
    Spacer(Modifier.weight(1f))
    Entrada(2) { LogoGrupo(150.dp) }
    Spacer(Modifier.weight(1f))
    Entrada(3) {
        Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp), Alignment.CenterHorizontally) {
            BotonGrande("Vincular este móvil", Iconos.Siguiente, true, empezar)
            Text("Necesitas tener 16 años o más y tu DIP.", color = Apagado, fontSize = 13.sp)
        }
    }
    Spacer(Modifier.height(16.dp))
}

@Composable
private fun Paso(
    app: MainActivity, icono: ImageVector, titulo: String, detalle: String, accion: String, activo: Boolean, pulsar: () -> Unit,
    ayuda: () -> Unit, iconoAccion: ImageVector = Iconos.Siguiente, contenido: @Composable ColumnScope.() -> Unit
) = Column(Modifier.fillMaxSize()) {
    Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Spacer(Modifier.height(12.dp))
        LogoPlacetaID(52.dp)
        Spacer(Modifier.height(8.dp))
        Sello(icono, 64.dp)
        Text(titulo, color = Tinta, style = MaterialTheme.typography.headlineLarge)
        Text(detalle, color = Apagado, lineHeight = 22.sp)
        Spacer(Modifier.height(4.dp))
        contenido()
        if (app.mensaje.isNotBlank()) Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(RojoClaro).padding(14.dp), Arrangement.spacedBy(10.dp)) {
            Icon(Iconos.Info, null, Modifier.size(20.dp), tint = Rojo)
            Text(app.mensaje, color = Rojo, fontWeight = FontWeight.SemiBold)
        }
    }
    if (app.ocupado) LinearProgressIndicator(Modifier.fillMaxWidth().padding(bottom = 10.dp).clip(CircleShape), color = Morado, trackColor = Palido)
    BotonGrande(accion, iconoAccion, activo && !app.ocupado, pulsar)
    TextButton(ayuda, Modifier.align(Alignment.CenterHorizontally)) { Text("No puedo entrar", color = Morado, fontWeight = FontWeight.Bold) }
    Spacer(Modifier.height(8.dp))
}

@Composable
private fun BotonGrande(texto: String, icono: ImageVector, activo: Boolean, pulsar: () -> Unit) = Button(
    pulsar, Modifier.fillMaxWidth().height(56.dp), enabled = activo,
    colors = ButtonDefaults.buttonColors(Tinta, Color.White, Palido, Apagado.copy(alpha = .55f))
) {
    Text(texto, fontSize = 16.sp)
    Spacer(Modifier.width(10.dp))
    Icon(icono, null, Modifier.size(20.dp))
}

@Composable
private fun CampoGrande(valor: String, etiqueta: String, tipo: KeyboardType = KeyboardType.Text, secreto: Boolean = false, cambiar: (String) -> Unit) {
    var ver by remember { mutableStateOf(false) }
    OutlinedTextField(
        valor, cambiar, Modifier.fillMaxWidth(), placeholder = { Text(etiqueta) }, singleLine = true, shape = RoundedCornerShape(20.dp),
        textStyle = MaterialTheme.typography.titleLarge,
        trailingIcon = if (secreto) ({ IconButton({ ver = !ver }) { Icon(if (ver) Iconos.OjoNo else Iconos.Ojo, if (ver) "Ocultar" else "Mostrar", Modifier.size(22.dp), tint = Morado) } }) else null,
        keyboardOptions = KeyboardOptions(keyboardType = tipo, autoCorrectEnabled = false),
        visualTransformation = if (secreto && !ver) PasswordVisualTransformation() else VisualTransformation.None,
        colors = OutlinedTextFieldDefaults.colors(
            focusedContainerColor = Color.White, unfocusedContainerColor = Color.White, focusedBorderColor = Morado, unfocusedBorderColor = Linea,
            focusedTextColor = Tinta, unfocusedTextColor = Tinta, cursorColor = Morado
        )
    )
}
