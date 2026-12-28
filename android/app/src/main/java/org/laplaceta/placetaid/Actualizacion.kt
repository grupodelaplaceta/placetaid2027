package org.laplaceta.placetaid

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import org.json.JSONObject

/** Lo que manda SILP (Innovación > Control de aplicaciones) frente a la versión instalada. */
class Version(datos: JSONObject) {
    val bloqueada = BuildConfig.VERSION_CODE < datos.optInt("version_minima")
    val hayNueva = BuildConfig.VERSION_CODE < datos.optInt("version_ultima")
    val url = datos.optString("url").takeIf { it.startsWith("https://") }
    val mensaje = datos.optString("mensaje")
}

private fun MainActivity.actualizar(url: String) {
    runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }.onFailure { mensaje = "No se ha podido abrir el enlace de descarga." }
}

/** Versión bloqueada: no se puede pasar de aquí. */
@Composable
fun Bloqueada(app: MainActivity, version: Version) {
    BackHandler { app.finishAffinity() }
    Surface(Modifier.fillMaxSize(), color = Papel) {
        Column(Modifier.fillMaxSize().systemBarsPadding().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), Arrangement.spacedBy(16.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
                LogoPlacetaID(72.dp)
                Spacer(Modifier.height(16.dp))
                Text("Actualiza para continuar", style = MaterialTheme.typography.headlineLarge, textAlign = TextAlign.Center)
                Text(version.mensaje.ifBlank { "Esta versión de la app ya no está disponible." }, color = Apagado, textAlign = TextAlign.Center, lineHeight = 23.sp)
                Tarjeta {
                    Text("Qué puedes hacer", style = MaterialTheme.typography.titleMedium)
                    Text("1. Pulsa «Actualizar» o busca PlacetaID Móvil en Google Play.", color = Apagado, lineHeight = 21.sp)
                    Text("2. Si no aparece la actualización, espera unas horas y vuelve a mirar.", color = Apagado, lineHeight = 21.sp)
                    Text("3. ¿Es urgente? Entra por la web de PlacetaID o escribe a $CORREO_AYUDA.", color = Apagado, lineHeight = 21.sp)
                }
            }
            version.url?.let { url -> Boton("Actualizar", Modifier.fillMaxWidth()) { app.actualizar(url) } }
            Spacer(Modifier.height(8.dp))
            Boton("Cerrar", Modifier.fillMaxWidth(), estilo = Estilo.CONTORNO) { app.finishAffinity() }
        }
    }
}

/** Hay una versión nueva pero la instalada sigue valiendo. */
@Composable
fun AvisoNueva(app: MainActivity, version: Version, url: String) = Dialog({ app.avisoCerrado = true }) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(32.dp)).background(Color.White).padding(24.dp), Arrangement.spacedBy(12.dp), Alignment.CenterHorizontally) {
        LogoPlacetaID(48.dp)
        Text("Hay una versión nueva", style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
        Text(version.mensaje.ifBlank { "Actualiza la app para tener las últimas mejoras." }, color = Apagado, textAlign = TextAlign.Center, lineHeight = 22.sp)
        Boton("Actualizar", Modifier.fillMaxWidth()) { app.actualizar(url) }
        Boton("Cerrar", Modifier.fillMaxWidth(), estilo = Estilo.TEXTO) { app.avisoCerrado = true }
    }
}
