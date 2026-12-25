package org.laplaceta.placetaid

import android.Manifest
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import org.json.JSONObject

class MainActivity : FragmentActivity() {
    lateinit var caja: Caja
    var token by mutableStateOf<String?>(null)
    var yo by mutableStateOf<JSONObject?>(null)
    var pestana by mutableStateOf("accesos")
    var codigoEnlace by mutableStateOf("")
    var mensaje by mutableStateOf("")
    var ocupado by mutableStateOf(false)
    var exito by mutableStateOf<String?>(null)
    var documento by mutableStateOf<Documento?>(null)
    var verCuenta by mutableStateOf(false)
    var paso by mutableStateOf(0)
    var hoja by mutableStateOf<Guia?>(null)
    var pregunta by mutableStateOf<Pregunta?>(null)
    var version by mutableStateOf<Version?>(null)
    var avisoCerrado by mutableStateOf(false)
    private var muestra = false

    private val permiso = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    override fun onCreate(estado: Bundle?) {
        super.onCreate(estado)
        // Fondos claros: iconos oscuros arriba y abajo.
        enableEdgeToEdge(SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT), SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT))
        // Sin capturas ni vista previa en recientes: aquí hay códigos y documentos.
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        caja = Caja(this)
        token = caja.leer("token")
        abrir(intent)
        // Lo último que se supo: una versión bloqueada lo sigue estando sin conexión.
        caja.leer("version")?.let { version = runCatching { Version(JSONObject(it)) }.getOrNull() }
        muestra = Muestra.preparar(this)
        setContent { Raiz(this) }
        if (token != null && !muestra) alEntrar()
    }

    override fun onResume() {
        super.onResume()
        if (!muestra) comprobarVersion()
    }

    private fun comprobarVersion() {
        lifecycleScope.launch {
            runCatching { pedir("/app/version") }.onSuccess {
                caja.guardar("version", it.toString())
                version = Version(it)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        abrir(intent)
    }

    private fun abrir(intent: Intent?) {
        intent?.data?.takeIf { it.scheme == "placetaid" }?.let {
            pestana = "accesos"
            codigoEnlace = it.getQueryParameter("code").orEmpty().take(8)
        }
        when (intent?.getStringExtra("tipo")) {
            "auth_request" -> pestana = "accesos"
            "documento" -> pestana = "firmas"
            "votacion" -> pestana = "votaciones"
            "dispositivo" -> verCuenta = true
        }
    }

    fun alEntrar() {
        lanzar { yo = pedir("/app/me", token) }
        if (Build.VERSION.SDK_INT >= 33) permiso.launch(Manifest.permission.POST_NOTIFICATIONS)
        registrarAvisos(this)
    }

    fun olvidar() {
        listOf("token", "totp").forEach { caja.guardar(it, null) }
        token = null
        yo = null
        verCuenta = false
        hoja = null
        pregunta = null
        paso = 0
        pestana = "accesos"
    }

    /** Ejecuta una llamada; si el móvil ya no está vinculado, borra lo guardado. */
    fun lanzar(tarea: suspend () -> Unit) {
        lifecycleScope.launch {
            ocupado = true
            mensaje = ""
            try {
                tarea()
            } catch (e: Fallo) {
                if (e.codigo == "DEVICE_NOT_LINKED" || e.codigo == "DEVICE_AUTHENTICATION_REQUIRED") olvidar()
                if (e.codigo == "UPDATE_REQUIRED") comprobarVersion()
                mensaje = e.message.orEmpty()
            } finally {
                ocupado = false
            }
        }
    }

    /** Huella, cara o PIN del móvil antes de cualquier decisión. */
    fun confirmar(motivo: String, tarea: suspend () -> Unit) {
        val dialogo = BiometricPrompt(this, ContextCompat.getMainExecutor(this), object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = lanzar(tarea)
            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                mensaje = if (errorCode == BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL) "Pon un bloqueo de pantalla en el móvil para usar PlacetaID." else errString.toString()
            }
        })
        dialogo.authenticate(
            BiometricPrompt.PromptInfo.Builder().setTitle("Confirma que eres tú").setSubtitle(motivo)
                .setAllowedAuthenticators(BIOMETRIC_WEAK or DEVICE_CREDENTIAL).build()
        )
    }
}
