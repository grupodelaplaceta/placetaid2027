package org.laplaceta.placetaid

import android.app.Application
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

private const val CANAL = "placetaid"

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(CANAL, "Accesos, firmas y votaciones", NotificationManager.IMPORTANCE_HIGH))
        if (BuildConfig.FCM_APP_ID.isNotBlank()) FirebaseApp.initializeApp(
            this,
            FirebaseOptions.Builder().setApplicationId(BuildConfig.FCM_APP_ID).setApiKey(BuildConfig.FCM_API_KEY)
                .setProjectId(BuildConfig.FCM_PROJECT_ID).setGcmSenderId(BuildConfig.FCM_SENDER_ID).build()
        )
    }
}

/** Envía a PlacetaID el token de avisos de este móvil. Sin Firebase configurado no hace nada. */
fun registrarAvisos(contexto: Context) {
    if (FirebaseApp.getApps(contexto).isEmpty()) return
    FirebaseMessaging.getInstance().token.addOnSuccessListener { enviarToken(contexto.applicationContext, it) }
}

private fun enviarToken(contexto: Context, aviso: String) {
    val token = Caja(contexto).leer("token") ?: return
    CoroutineScope(Dispatchers.IO).launch { runCatching { pedir("/app/push-token", token, cuerpo("token" to aviso), "PUT") } }
}

class Avisos : FirebaseMessagingService() {
    override fun onNewToken(token: String) = enviarToken(applicationContext, token)

    override fun onMessageReceived(mensaje: RemoteMessage) {
        if (Caja(this).leer("token") == null) return
        val tipo = mensaje.data["type"] ?: return
        val abrir = Intent(this, MainActivity::class.java).putExtra("tipo", tipo).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val aviso = Notification.Builder(this, CANAL)
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentTitle(mensaje.data["title"])
            .setContentText(mensaje.data["body"])
            .setContentIntent(PendingIntent.getActivity(this, tipo.hashCode(), abrir, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            .setAutoCancel(true)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .build()
        getSystemService(NotificationManager::class.java).notify(tipo.hashCode(), aviso)
    }
}
