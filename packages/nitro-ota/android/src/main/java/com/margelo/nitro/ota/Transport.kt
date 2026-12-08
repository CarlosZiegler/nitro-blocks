package com.margelo.nitro.ota

import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URI

internal fun transfer(
  url: URI, output: OutputStream, limit: Int, envelope: Boolean = false, progress: ((Double) -> Unit)? = null,
): Int {
  val connection = url.toURL().openConnection() as HttpURLConnection
  val started = System.nanoTime()
  try {
    connection.instanceFollowRedirects = false
    connection.useCaches = false
    connection.connectTimeout = 15_000
    connection.readTimeout = 15_000
    if (envelope) connection.setRequestProperty("Accept", "application/json")
    val status = connection.responseCode
    if (status == HttpURLConnection.HTTP_NO_CONTENT && envelope) return status
    if (status != HttpURLConnection.HTTP_OK || connection.contentLengthLong > limit ||
      (envelope && connection.contentType?.substringBefore(';')?.trim()?.lowercase() != "application/json")
    ) reject(Failure.HTTP)
    connection.inputStream.use { input ->
      val chunk = ByteArray(64 * 1024)
      var count = 0
      var reportedPercent = 0
      while (true) {
        val read = input.read(chunk)
        if (read < 0) break
        count += read
        if (count > limit || System.nanoTime() - started > 60_000_000_000L) reject(Failure.HTTP)
        output.write(chunk, 0, read)
        if (progress != null && limit > 0) {
          val percent = (count.toLong() * 100 / limit).toInt()
          if (percent > reportedPercent) {
            reportedPercent = percent
            progress(percent / 100.0)
          }
        }
      }
    }
    return status
  } finally {
    connection.disconnect()
  }
}
