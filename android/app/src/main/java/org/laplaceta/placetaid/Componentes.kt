package org.laplaceta.placetaid

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.*
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

@Composable
fun giro(segundos: Int): Float {
    val angulo by rememberInfiniteTransition(label = "giro").animateFloat(0f, 360f, infiniteRepeatable(tween(segundos * 1000, easing = LinearEasing)), label = "angulo")
    return angulo
}

@Composable
fun Roseta(tamano: Dp, color: Color, modifier: Modifier = Modifier) =
    Image(painterResource(R.drawable.roseta), null, modifier.size(tamano), colorFilter = ColorFilter.tint(color))

/** Icono dentro de una roseta: la firma visual de la app. */
@Composable
fun Sello(icono: ImageVector, tamano: Dp = 48.dp, fondo: Color = Palido, tinta: Color = Morado) = Box(Modifier.size(tamano), contentAlignment = Alignment.Center) {
    Roseta(tamano, fondo)
    Icon(icono, null, Modifier.size(tamano * 0.46f), tint = tinta)
}

/** Aparición escalonada de cada bloque. */
@Composable
fun Entrada(orden: Int = 0, contenido: @Composable () -> Unit) {
    var visible by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { visible = true }
    AnimatedVisibility(visible, enter = fadeIn(tween(320, orden * 70)) + slideInVertically(tween(420, orden * 70, FastOutSlowInEasing)) { it / 5 }) { contenido() }
}

@Composable
fun Tarjeta(modifier: Modifier = Modifier, contenido: @Composable ColumnScope.() -> Unit) = Column(
    modifier.fillMaxWidth()
        .shadow(10.dp, RoundedCornerShape(24.dp), ambientColor = Tinta.copy(alpha = .10f), spotColor = Tinta.copy(alpha = .16f))
        .clip(RoundedCornerShape(24.dp)).background(Color.White).border(1.dp, Linea, RoundedCornerShape(24.dp)).animateContentSize().padding(20.dp),
    verticalArrangement = Arrangement.spacedBy(12.dp), content = contenido
)

enum class Estilo { PRINCIPAL, CONTORNO, TEXTO }

/** Píldora de la web, con icono y respuesta al toque. */
@Composable
fun Boton(texto: String, modifier: Modifier = Modifier, icono: ImageVector? = null, estilo: Estilo = Estilo.PRINCIPAL, activo: Boolean = true, pulsar: () -> Unit) {
    val toques = remember { MutableInteractionSource() }
    val pulsado by toques.collectIsPressedAsState()
    val escala by animateFloatAsState(if (pulsado) .96f else 1f, spring(dampingRatio = .5f), label = "pulsado")
    val colores = when (estilo) {
        Estilo.PRINCIPAL -> ButtonDefaults.buttonColors(Tinta, Color.White, Palido, Apagado.copy(alpha = .55f))
        else -> ButtonDefaults.buttonColors(Color.Transparent, Tinta, Color.Transparent, Apagado.copy(alpha = .5f))
    }
    Button(
        pulsar, modifier.scale(escala).heightIn(min = 50.dp), enabled = activo, colors = colores, interactionSource = toques,
        border = if (estilo == Estilo.CONTORNO) BorderStroke(2.dp, Linea) else null,
        contentPadding = PaddingValues(horizontal = if (estilo == Estilo.TEXTO) 8.dp else 20.dp)
    ) {
        icono?.let { Icon(it, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp)) }
        Text(texto, maxLines = 1)
    }
}

@Composable
fun Etiqueta(texto: String, fondo: Color = Palido, tinta: Color = Morado) =
    Text(texto, Modifier.clip(CircleShape).background(fondo).padding(horizontal = 12.dp, vertical = 4.dp), color = tinta, fontSize = 12.sp, fontWeight = FontWeight.Bold)

@Composable
fun Vacio(icono: ImageVector, titulo: String, detalle: String) = Column(
    Modifier.fillMaxWidth().padding(vertical = 48.dp, horizontal = 24.dp), Arrangement.spacedBy(10.dp), Alignment.CenterHorizontally
) {
    Box(contentAlignment = Alignment.Center) {
        Roseta(120.dp, Palido, Modifier.rotate(giro(40)))
        Icon(icono, null, Modifier.size(44.dp), tint = Morado)
    }
    Text(titulo, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
    Text(detalle, color = Apagado, textAlign = TextAlign.Center)
}

/** Logotipo completo de PlacetaID, sin recortar ni recolorear. */
@Composable
fun LogoPlacetaID(alto: Dp, modifier: Modifier = Modifier) =
    Image(painterResource(R.drawable.logo_placetaid), "PlacetaID, identificación del Grupo de La Placeta", modifier.height(alto))

/** Logotipo completo del Grupo. */
@Composable
fun LogoGrupo(alto: Dp, modifier: Modifier = Modifier) =
    Image(painterResource(R.drawable.logo_grupo), "Grupo de La Placeta", modifier.height(alto))

/** Cabecera blanca de color plano. */
@Composable
fun Cabecera(antetitulo: String, titulo: String, accion: ImageVector? = null, nombreAccion: String = "", pulsar: () -> Unit = {}) {
    Column(Modifier.fillMaxWidth().background(Color.White)) {
        Column(Modifier.statusBarsPadding().padding(start = 24.dp, end = 16.dp, top = 8.dp, bottom = 16.dp)) {
            Row(Modifier.fillMaxWidth().height(52.dp), verticalAlignment = Alignment.CenterVertically) {
                LogoPlacetaID(40.dp)
                Spacer(Modifier.weight(1f))
                accion?.let {
                    IconButton(pulsar, Modifier.clip(CircleShape).background(Palido)) { Icon(it, nombreAccion, tint = Tinta) }
                }
            }
            Spacer(Modifier.height(14.dp))
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Roseta(12.dp, Medio)
                Text(antetitulo.uppercase(), color = Morado, fontSize = 12.sp, fontWeight = FontWeight.Bold, letterSpacing = .08.em)
            }
            Text(titulo, color = Tinta, style = MaterialTheme.typography.headlineLarge)
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(Linea))
    }
}

class Destino(val id: String, val nombre: String, val icono: ImageVector)

/** Barra flotante: la píldora de la pestaña actual se anima. */
@Composable
fun BarraInferior(destinos: List<Destino>, actual: String, elegir: (String) -> Unit) = Box(Modifier.background(Papel).navigationBarsPadding().padding(horizontal = 12.dp, vertical = 8.dp)) {
    Row(
        Modifier.fillMaxWidth().shadow(16.dp, RoundedCornerShape(28.dp), spotColor = Tinta.copy(alpha = .22f)).clip(RoundedCornerShape(28.dp)).background(Color.White).padding(6.dp),
        Arrangement.SpaceBetween
    ) {
        destinos.forEach { destino ->
            val activa = destino.id == actual
            val ancho by animateDpAsState(if (activa) 56.dp else 40.dp, spring(dampingRatio = .6f), label = "ancho")
            val fondo by androidx.compose.animation.animateColorAsState(if (activa) Tinta else Color.Transparent, label = "fondo")
            Column(
                Modifier.weight(1f).clip(RoundedCornerShape(22.dp)).selectable(activa, role = androidx.compose.ui.semantics.Role.Tab) { elegir(destino.id) }.padding(vertical = 4.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Box(Modifier.width(ancho).height(32.dp).clip(CircleShape).background(fondo), contentAlignment = Alignment.Center) {
                    Icon(destino.icono, null, Modifier.size(20.dp), tint = if (activa) Color.White else Apagado)
                }
                Text(destino.nombre, fontSize = 11.sp, fontWeight = if (activa) FontWeight.Bold else FontWeight.Medium, color = if (activa) Tinta else Apagado, maxLines = 1)
            }
        }
    }
}

/** Confirmación a pantalla completa: la roseta entra girando con el visto. */
@Composable
fun Exito(texto: String, cerrar: () -> Unit) {
    val entrada = remember { Animatable(0f) }
    LaunchedEffect(texto) {
        entrada.animateTo(1f, spring(dampingRatio = .55f, stiffness = 220f))
        kotlinx.coroutines.delay(1100)
        cerrar()
    }
    Column(Modifier.fillMaxSize().background(Noche.copy(alpha = .93f)).clickable(onClick = cerrar), Arrangement.Center, Alignment.CenterHorizontally) {
        Box(Modifier.scale(entrada.value), contentAlignment = Alignment.Center) {
            Roseta(150.dp, Color.White, Modifier.rotate(entrada.value * 90f))
            Icon(Iconos.Check, null, Modifier.size(68.dp), tint = Morado)
        }
        Spacer(Modifier.height(24.dp))
        Text(texto, color = Color.White, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center, modifier = Modifier.padding(horizontal = 32.dp))
    }
}
