package com.margelo.nitro.observe

import java.io.IOException
import java.net.URI
import java.util.concurrent.TimeUnit
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

internal object ObserveHttp : ObserveTransport {
  private val json = "application/json".toMediaType()
  private val client = OkHttpClient.Builder()
    .connectTimeout(15, TimeUnit.SECONDS)
    .readTimeout(15, TimeUnit.SECONDS)
    .callTimeout(30, TimeUnit.SECONDS)
    // Keep the ingest key and body on the configured origin.
    .followRedirects(false)
    .followSslRedirects(false)
    .retryOnConnectionFailure(false)
    .build()

  override fun prepare(url: URI, ingestKey: String, body: ByteArray): ObserveUpload {
    val request = Request.Builder()
      .url(url.toString())
      .header("x-nitro-ingest-key", ingestKey)
      .post(body.toRequestBody(json))
      .build()
    val call = client.newCall(request)
    return ObserveUpload(
      awaitResponse = {
        try {
          call.execute().use { response ->
            ObserveResponse(response.code, ObserveUploadPolicy.parseRetryAfter(response.header("retry-after")))
          }
        } catch (_: IOException) {
          ObserveResponse(null, null)
        }
      },
      cancel = call::cancel,
    )
  }
}
