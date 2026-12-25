package org.laplaceta.placetaid

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class Fallo(val estado: Int, val codigo: String, mensaje: String) : Exception(mensaje)

/** Llamada a PlacetaID. El token del dispositivo viaja en cabecera, nunca en la dirección. */
suspend fun pedir(ruta: String, token: String? = null, cuerpo: JSONObject? = null, metodo: String = if (cuerpo == null) "GET" else "POST"): JSONObject =
    withContext(Dispatchers.IO) {
        Muestra.respuesta(ruta)?.let { return@withContext it }
        val conexion = URL(BuildConfig.ORIGEN + "/api" + ruta).openConnection() as HttpURLConnection
        try {
            conexion.requestMethod = metodo
            conexion.connectTimeout = 10_000
            conexion.readTimeout = 20_000
            conexion.instanceFollowRedirects = false
            conexion.setRequestProperty("X-App-Version", BuildConfig.VERSION_CODE.toString())
            token?.let { conexion.setRequestProperty("X-Device-Token", it) }
            if (cuerpo != null) {
                conexion.doOutput = true
                conexion.setRequestProperty("Content-Type", "application/json")
                conexion.outputStream.use { it.write(cuerpo.toString().toByteArray()) }
            }
            val estado = conexion.responseCode
            val texto = (if (estado < 400) conexion.inputStream else conexion.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
            val json = runCatching { JSONObject(texto) }.getOrElse { JSONObject() }
            if (estado !in 200..299) {
                val codigo = json.optString("error")
                throw Fallo(estado, codigo, json.optString("message").ifBlank { codigo.ifBlank { "No se pudo completar la operación." } })
            }
            json
        } catch (e: java.io.IOException) {
            throw Fallo(0, "SIN_CONEXION", "No hay conexión con PlacetaID.")
        } finally {
            conexion.disconnect()
        }
    }

fun cuerpo(vararg pares: Pair<String, Any?>) = JSONObject().apply { pares.forEach { (clave, valor) -> put(clave, valor ?: JSONObject.NULL) } }

fun JSONObject.lista(nombre: String): List<JSONObject> =
    optJSONArray(nombre)?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } } ?: emptyList()
