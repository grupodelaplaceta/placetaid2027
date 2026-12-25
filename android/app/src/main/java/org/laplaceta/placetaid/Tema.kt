package org.laplaceta.placetaid

// Sistema visual 2027 de laplaceta.org: tinta, morados, papel y roseta. Sora en titulares, Plus Jakarta Sans en texto.
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

val Tinta = Color(0xFF250E62)
val Noche = Color(0xFF150640)
val Morado = Color(0xFF6D28D9)
val Medio = Color(0xFF8B5CF6)
val Suave = Color(0xFFC4B5FD)
val Palido = Color(0xFFEFE8FF)
val Papel = Color(0xFFFAF8FF)
val Linea = Color(0xFFDDD2F7)
val Apagado = Color(0xFF5B4A86)
val Verde = Color(0xFF0F7B55)
val VerdeClaro = Color(0xFFDDF5EA)
val Ambar = Color(0xFF8A5300)
val AmbarClaro = Color(0xFFFFEFD2)
val Rojo = Color(0xFFB42318)
val RojoClaro = Color(0xFFFDE7E4)

val Fondo = Brush.linearGradient(listOf(Noche, Tinta, Color(0xFF4A1FA8)))

val Sora = FontFamily(
    Font(R.font.sora_400, FontWeight.Normal), Font(R.font.sora_600, FontWeight.SemiBold),
    Font(R.font.sora_700, FontWeight.Bold), Font(R.font.sora_800, FontWeight.ExtraBold)
)
val Jakarta = FontFamily(
    Font(R.font.jakarta_400, FontWeight.Normal), Font(R.font.jakarta_500, FontWeight.Medium),
    Font(R.font.jakarta_600, FontWeight.SemiBold), Font(R.font.jakarta_700, FontWeight.Bold)
)

private val colores = lightColorScheme(
    primary = Tinta, onPrimary = Color.White, secondary = Morado, secondaryContainer = Palido, onSecondaryContainer = Tinta,
    background = Papel, onBackground = Tinta, surface = Color.White, onSurface = Tinta, onSurfaceVariant = Apagado,
    surfaceVariant = Palido, outline = Linea, error = Rojo
)

private val letra = Typography().let { t ->
    fun TextStyle.texto() = copy(fontFamily = Jakarta, letterSpacing = 0.sp)
    fun TextStyle.titular() = copy(fontFamily = Sora, fontWeight = FontWeight.Bold, letterSpacing = (-0.015).em)
    t.copy(
        headlineLarge = t.headlineLarge.titular().copy(fontSize = 30.sp, lineHeight = 36.sp, fontWeight = FontWeight.ExtraBold),
        headlineSmall = t.headlineSmall.titular(), titleLarge = t.titleLarge.titular().copy(fontSize = 19.sp),
        titleMedium = t.titleMedium.titular().copy(fontSize = 16.sp),
        bodyLarge = t.bodyLarge.texto(), bodyMedium = t.bodyMedium.texto().copy(fontSize = 14.sp, lineHeight = 21.sp), bodySmall = t.bodySmall.texto(),
        labelLarge = t.labelLarge.texto().copy(fontWeight = FontWeight.Bold), labelMedium = t.labelMedium.texto(), labelSmall = t.labelSmall.texto()
    )
}

@Composable
fun TemaPlaceta(contenido: @Composable () -> Unit) = MaterialTheme(colorScheme = colores, typography = letra, content = contenido)
