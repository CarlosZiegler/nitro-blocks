package com.margelo.nitro.uikit

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import android.widget.ImageView
import java.io.ByteArrayOutputStream
import java.net.URI
import java.util.concurrent.FutureTask
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import javax.net.ssl.HttpsURLConnection

internal class ActivityLogo(context: Context) : ImageView(context) {
  private var request = ""
  private var revision = 0
  private var task: FutureTask<Unit>? = null

  init {
    scaleType = ScaleType.FIT_CENTER
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
  }

  fun bind(url: String) {
    if (request == url && (task != null || drawable != null)) return
    reset()
    if (url.isEmpty()) return
    request = url
    val pixels = context.fintechDp(40)
    val cacheKey = "${pixels}:${url}"
    cache.get(cacheKey)?.let { setImageBitmap(it); return }
    val activeRevision = revision
    val download = FutureTask<Unit> {
      val bitmap = runCatching { load(url, pixels) }.getOrNull()
      if (bitmap != null) cache.put(cacheKey, bitmap)
      post {
        if (revision == activeRevision) {
          task = null
          if (bitmap != null) setImageBitmap(bitmap)
        }
      }
    }
    task = download
    downloads.execute(download)
  }

  fun reset() {
    revision++
    task?.let { download ->
      download.cancel(true)
      downloads.remove(download)
    }
    task = null
    request = ""
    setImageDrawable(null)
  }

  private fun load(url: String, pixels: Int): Bitmap? {
    val parsed = URI(url)
    if (parsed.scheme != "https" || parsed.host == null || parsed.userInfo != null) return null
    val connection = parsed.toURL().openConnection() as HttpsURLConnection
    try {
      connection.connectTimeout = 4000
      connection.readTimeout = 4000
      connection.instanceFollowRedirects = false
      if (connection.responseCode != 200) return null
      val limit = 256 * 1024
      val bytes = connection.inputStream.use { input ->
        val output = ByteArrayOutputStream()
        val chunk = ByteArray(8192)
        while (!Thread.currentThread().isInterrupted) {
          val count = input.read(chunk)
          if (count < 0) break
          if (output.size() + count > limit) return null
          output.write(chunk, 0, count)
        }
        output.toByteArray()
      }
      if (Thread.currentThread().isInterrupted) return null
      val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
      val dimension = maxOf(options.outWidth, options.outHeight)
      if (dimension <= 0 || pixels <= 0) return null
      var sample = 1
      while (dimension / (sample * 2) >= pixels) sample *= 2
      options.inJustDecodeBounds = false
      options.inSampleSize = sample
      return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
    } finally { connection.disconnect() }
  }

  companion object {
    private val cache = object : LruCache<String, Bitmap>(4 * 1024 * 1024) {
      override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount
    }
    private val downloads = ThreadPoolExecutor(2, 2, 5, TimeUnit.SECONDS, LinkedBlockingQueue()).apply {
      allowCoreThreadTimeOut(true)
    }
  }
}
