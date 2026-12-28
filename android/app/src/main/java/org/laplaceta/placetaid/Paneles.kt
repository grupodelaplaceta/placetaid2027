package org.laplaceta.placetaid

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog

class Punto(val icono: ImageVector, val titulo: String, val texto: String)

/** Contenido de un panel deslizante. */
class Guia(val titulo: String, val entrada: String, val puntos: List<Punto>, val accion: String? = null, val hacer: (() -> Unit)? = null)

/** Ventana de «¿seguro?» antes de pedir la huella. */
class Pregunta(val icono: ImageVector, val titulo: String, val texto: String, val boton: String, val aceptar: () -> Unit)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Hoja(guia: Guia, cerrar: () -> Unit) = ModalBottomSheet(
    cerrar, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = Color.White,
    shape = RoundedCornerShape(topStart = 32.dp, topEnd = 32.dp)
) {
    Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 24.dp).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(guia.titulo, style = MaterialTheme.typography.headlineSmall)
        Text(guia.entrada, color = Apagado, lineHeight = 22.sp)
        guia.puntos.forEach { p ->
            Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                Sello(p.icono, 44.dp)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(p.titulo, fontWeight = FontWeight.Bold)
                    Text(p.texto, color = Apagado, lineHeight = 21.sp)
                }
            }
        }
        if (guia.accion != null && guia.hacer != null) {
            Boton(guia.accion, Modifier.fillMaxWidth()) { cerrar(); guia.hacer.invoke() }
            Boton("Cerrar", Modifier.fillMaxWidth(), estilo = Estilo.CONTORNO, pulsar = cerrar)
        } else Boton("Entendido", Modifier.fillMaxWidth(), pulsar = cerrar)
    }
}

@Composable
fun Ventana(pregunta: Pregunta, cerrar: () -> Unit) = Dialog(cerrar) {
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(32.dp)).background(Color.White).padding(24.dp),
        Arrangement.spacedBy(12.dp), Alignment.CenterHorizontally
    ) {
        Sello(pregunta.icono, 72.dp)
        Text(pregunta.titulo, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
        Text(pregunta.texto, color = Apagado, textAlign = TextAlign.Center, lineHeight = 22.sp)
        Boton(pregunta.boton, Modifier.fillMaxWidth()) { cerrar(); pregunta.aceptar() }
        Boton("Cancelar", Modifier.fillMaxWidth(), estilo = Estilo.TEXTO, pulsar = cerrar)
    }
}
