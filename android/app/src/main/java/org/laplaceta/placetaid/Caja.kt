package org.laplaceta.placetaid

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Guarda la vinculación y el secreto del Autentificador cifrados con una clave que no sale del móvil. */
class Caja(contexto: Context) {
    private val prefs = contexto.getSharedPreferences("caja", Context.MODE_PRIVATE)

    private fun llave(): SecretKey {
        val almacen = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (almacen.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val generador = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generador.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build()
        )
        return generador.generateKey()
    }

    fun guardar(nombre: String, valor: String?) {
        if (valor == null) {
            prefs.edit().remove(nombre).apply()
            return
        }
        val cifrador = Cipher.getInstance(MODO).apply { init(Cipher.ENCRYPT_MODE, llave()) }
        val datos = cifrador.iv + cifrador.doFinal(valor.toByteArray())
        prefs.edit().putString(nombre, Base64.encodeToString(datos, Base64.NO_WRAP)).apply()
    }

    fun leer(nombre: String): String? = try {
        prefs.getString(nombre, null)?.let {
            val datos = Base64.decode(it, Base64.NO_WRAP)
            val cifrador = Cipher.getInstance(MODO)
            cifrador.init(Cipher.DECRYPT_MODE, llave(), GCMParameterSpec(128, datos, 0, 12))
            String(cifrador.doFinal(datos, 12, datos.size - 12))
        }
    } catch (e: Exception) {
        null
    }

    private companion object {
        const val ALIAS = "placetaid"
        const val MODO = "AES/GCM/NoPadding"
    }
}
