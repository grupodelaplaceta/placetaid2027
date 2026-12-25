package org.laplaceta.placetaid

import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** Código de seis cifras cada 30 segundos (RFC 6238, SHA-1), el mismo que comprueba PlacetaID. */
fun codigoTotp(secreto: String, ahora: Long = System.currentTimeMillis()): String {
    val bits = secreto.map { "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(it).toString(2).padStart(5, '0') }.joinToString("")
    val llave = bits.chunked(8).filter { it.length == 8 }.map { it.toInt(2).toByte() }.toByteArray()
    var contador = ahora / 30_000
    val mensaje = ByteArray(8)
    for (i in 7 downTo 0) { mensaje[i] = (contador and 0xff).toByte(); contador = contador shr 8 }
    val resumen = Mac.getInstance("HmacSHA1").apply { init(SecretKeySpec(llave, "HmacSHA1")) }.doFinal(mensaje)
    val desde = resumen.last().toInt() and 0x0f
    var numero = 0
    for (i in 0..3) numero = (numero shl 8) or (resumen[desde + i].toInt() and 0xff)
    return ((numero and 0x7fffffff) % 1_000_000).toString().padStart(6, '0')
}
