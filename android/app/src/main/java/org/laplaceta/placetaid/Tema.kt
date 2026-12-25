package org.laplaceta.placetaid

// Sistema visual 2027 de laplaceta.org (site/css/site.css): tinta, morados planos, papel claro, roseta y Sora.
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

val Tinta = Color(0xFF250E62)
val Morado = Color(0xFF6D28D9)
val Suave = Color(0xFFC4B5FD)
val Palido = Color(0xFFEFE8FF)
val Papel = Color(0xFFFAF8FF)
val Linea = Color(0xFFDDD2F7)
val Apagado = Color(0xFF5B4A86)

val Sora = FontFamily(
    Font(R.font.sora_400, FontWeight.Normal), Font(R.font.sora_600, FontWeight.SemiBold),
    Font(R.font.sora_700, FontWeight.Bold), Font(R.font.sora_800, FontWeight.ExtraBold)
)

private val colores = lightColorScheme(
    primary = Tinta, onPrimary = Color.White, secondary = Morado, secondaryContainer = Palido, onSecondaryContainer = Tinta,
    background = Papel, onBackground = Tinta, surface = Color.White, onSurface = Tinta, onSurfaceVariant = Apagado,
    surfaceVariant = Palido, outline = Linea, error = Color(0xFFB42318)
)

private val letra = Typography().let { t ->
    fun TextStyle.sora() = copy(fontFamily = Sora)
    t.copy(
        bodyLarge = t.bodyLarge.sora(), bodyMedium = t.bodyMedium.sora(), bodySmall = t.bodySmall.sora(),
        labelLarge = t.labelLarge.sora().copy(fontWeight = FontWeight.Bold), labelMedium = t.labelMedium.sora(), labelSmall = t.labelSmall.sora(),
        titleLarge = t.titleLarge.sora(), titleMedium = t.titleMedium.sora()
    )
}

@Composable
fun TemaPlaceta(contenido: @Composable () -> Unit) = MaterialTheme(colorScheme = colores, typography = letra, content = contenido)

/** h1/h2 de la web: 800 y letra apretada. */
@Composable
fun Titular(texto: String) = Text(texto, fontSize = 34.sp, lineHeight = 37.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.025).em)

/** .kick: roseta y mayúsculas moradas. */
@Composable
fun Antetitulo(texto: String) = Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    Image(painterResource(R.drawable.roseta), null, Modifier.size(14.dp), colorFilter = ColorFilter.tint(Morado))
    Text(texto.uppercase(), color = Morado, fontSize = 12.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.06.em)
}

/** .top: marca sobre papel con línea inferior. */
@Composable
fun Cabecera() = Column {
    Row(Modifier.fillMaxWidth().background(Papel).statusBarsPadding().height(60.dp).padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
        Image(painterResource(R.drawable.marca_oscura), "Grupo de La Placeta", Modifier.height(30.dp))
        Spacer(Modifier.width(10.dp))
        Text("PlacetaID", fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, color = Tinta)
    }
    HorizontalDivider(color = Linea)
}

/** .card: blanca, borde de 2 y esquinas de 24. */
@Composable
fun Tarjeta(contenido: @Composable ColumnScope.() -> Unit) = Card(
    Modifier.fillMaxWidth(), shape = RoundedCornerShape(24.dp), colors = CardDefaults.cardColors(containerColor = Color.White), border = BorderStroke(2.dp, Linea)
) { Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp), content = contenido) }

/** .nav: píldoras; la actual en tinta. */
@Composable
fun BarraInferior(opciones: List<Pair<String, String>>, actual: String, elegir: (String) -> Unit) = Column(Modifier.background(Papel)) {
    HorizontalDivider(color = Linea)
    Row(Modifier.fillMaxWidth().navigationBarsPadding().padding(8.dp), Arrangement.SpaceEvenly) {
        opciones.forEach { (id, nombre) ->
            val activa = id == actual
            Box(
                Modifier.clip(RoundedCornerShape(50)).background(if (activa) Tinta else Color.Transparent).clickable { elegir(id) }
                    .heightIn(min = 48.dp).padding(horizontal = 10.dp), contentAlignment = Alignment.Center
            ) { Text(nombre, color = if (activa) Color.White else Tinta, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1) }
        }
    }
}
