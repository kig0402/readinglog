package com.ilgu.readinglog

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var rootContainer: FrameLayout
    private val appUrl = "https://kig0402.github.io/readinglog/"
    private val lightBg = Color.parseColor("#FFFFFF")
    private val darkBg = Color.parseColor("#0B0D10")
    private val httpExecutor = Executors.newCachedThreadPool()

    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var pendingCameraUri: Uri? = null
    private var pendingFileParams: WebChromeClient.FileChooserParams? = null

    private val fileChooserLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val cb = fileUploadCallback
            fileUploadCallback = null
            val cameraUri = pendingCameraUri
            pendingCameraUri = null

            if (result.resultCode != Activity.RESULT_OK) {
                cb?.onReceiveValue(null)
                return@registerForActivityResult
            }

            val data = result.data
            val clipData = data?.clipData
            val dataUri = data?.data

            when {
                clipData != null && clipData.itemCount > 0 -> {
                    val uris = Array(clipData.itemCount) { i -> clipData.getItemAt(i).uri }
                    cb?.onReceiveValue(uris)
                }
                dataUri != null -> {
                    cb?.onReceiveValue(arrayOf(dataUri))
                }
                cameraUri != null -> {
                    cb?.onReceiveValue(arrayOf(cameraUri))
                }
                else -> {
                    cb?.onReceiveValue(null)
                }
            }
        }

    private val cameraPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { _ ->
            val params = pendingFileParams
            pendingFileParams = null
            launchFileOrCameraChooser(params)
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        WindowCompat.setDecorFitsSystemWindows(window, false)
        val isNight = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES
        applySystemBars(isNight, if (isNight) darkBg else lightBg)

        rootContainer = FrameLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(if (isNight) darkBg else lightBg)
        }

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.TRANSPARENT)
        }

        rootContainer.addView(webView)
        setContentView(rootContainer)

        // Apply Galaxy S25 edge-to-edge safe insets cleanly
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { v, insets ->
            val sysBars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()
            )
            v.setPadding(sysBars.left, sysBars.top, sysBars.right, sysBars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        configureWebView()
        setupBackNavigation()

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            webView.loadUrl(appUrl)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = true
        settings.allowContentAccess = true
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.setSupportZoom(false)
        settings.mediaPlaybackRequiresUserGesture = false

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

        webView.addJavascriptInterface(ReadingLogBridge(), "ReadingLogNative")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                val host = uri.host.orEmpty().lowercase()
                if (
                    host == "kig0402.github.io" ||
                    host.endsWith(".firebaseapp.com") ||
                    host.endsWith(".googleapis.com") ||
                    host.endsWith(".google.com")
                ) {
                    return false
                }
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) {
                    false
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback

                val acceptTypes = fileChooserParams?.acceptTypes?.joinToString(",") ?: "*/*"
                val wantsImage = acceptTypes.contains("image") || fileChooserParams?.isCaptureEnabled == true

                if (wantsImage && ContextCompat.checkSelfPermission(
                        this@MainActivity,
                        Manifest.permission.CAMERA
                    ) != PackageManager.PERMISSION_GRANTED
                ) {
                    pendingFileParams = fileChooserParams
                    cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                    return true
                }

                launchFileOrCameraChooser(fileChooserParams)
                return true
            }
        }
    }

    private fun launchFileOrCameraChooser(params: WebChromeClient.FileChooserParams?) {
        val acceptTypes = params?.acceptTypes?.filter { it.isNotBlank() } ?: emptyList()
        val mimeType = when {
            acceptTypes.any { it.contains("image") } -> "image/*"
            acceptTypes.any { it.contains("json") } -> "application/json"
            else -> "*/*"
        }

        val contentIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = if (mimeType == "application/json") "*/*" else mimeType
        }

        val initialIntents = mutableListOf<Intent>()
        if (mimeType == "image/*" && ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.CAMERA
            ) == PackageManager.PERMISSION_GRANTED
        ) {
            try {
                val photoDir = File(cacheDir, "toc_photos").apply { mkdirs() }
                val photoFile = File(photoDir, "toc_${System.currentTimeMillis()}.jpg")
                val uri = FileProvider.getUriForFile(
                    this,
                    "com.ilgu.readinglog.fileprovider",
                    photoFile
                )
                pendingCameraUri = uri
                val cameraIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                    putExtra(MediaStore.EXTRA_OUTPUT, uri)
                    addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                if (params?.isCaptureEnabled == true) {
                    fileChooserLauncher.launch(cameraIntent)
                    return
                }
                initialIntents.add(cameraIntent)
            } catch (_: Exception) {
                pendingCameraUri = null
            }
        }

        val chooser = Intent.createChooser(contentIntent, "파일 또는 카메라 선택").apply {
            if (initialIntents.isNotEmpty()) {
                putExtra(Intent.EXTRA_INITIAL_INTENTS, initialIntents.toTypedArray())
            }
        }
        try {
            fileChooserLauncher.launch(chooser)
        } catch (_: Exception) {
            fileUploadCallback?.onReceiveValue(null)
            fileUploadCallback = null
        }
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    private fun applySystemBars(isDark: Boolean, bgColor: Int) {
        @Suppress("DEPRECATION")
        window.statusBarColor = bgColor
        @Suppress("DEPRECATION")
        window.navigationBarColor = bgColor
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.isAppearanceLightStatusBars = !isDark
        controller.isAppearanceLightNavigationBars = !isDark
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        super.onDestroy()
        httpExecutor.shutdownNow()
    }

    inner class ReadingLogBridge {

        @JavascriptInterface
        fun isNativeApp(): Boolean = true

        @JavascriptInterface
        fun setSystemTheme(isDark: Boolean, bgHex: String) {
            runOnUiThread {
                val color = try {
                    Color.parseColor(bgHex)
                } catch (_: Exception) {
                    if (isDark) darkBg else lightBg
                }
                rootContainer.setBackgroundColor(color)
                applySystemBars(isDark, color)
            }
        }

        /**
         * CORS-free Native HTTPS fetch restricted strictly to allowed book API hosts.
         */
        @JavascriptInterface
        fun httpGet(rawUrl: String, callbackId: String) {
            httpGetWithHeaders(rawUrl, "{}", callbackId)
        }

        @JavascriptInterface
        fun httpGetWithHeaders(rawUrl: String, headersJson: String, callbackId: String) {
            httpExecutor.execute {
                var ok = false
                var body = ""
                try {
                    val normalized = rawUrl.replaceFirst(Regex("^http://", RegexOption.IGNORE_CASE), "https://")
                    val parsedUri = URI(normalized)
                    val host = parsedUri.host?.lowercase().orEmpty()
                    val allowedHosts = setOf(
                        "apis.yes24.com",
                        "www.googleapis.com",
                        "www.aladin.co.kr",
                        "aladin.co.kr"
                    )
                    if (host !in allowedHosts) {
                        throw SecurityException("허용되지 않은 API 호스트입니다: $host")
                    }

                    val conn = (URL(normalized).openConnection() as HttpURLConnection).apply {
                        requestMethod = "GET"
                        connectTimeout = 10000
                        readTimeout = 12000
                        setRequestProperty("Accept", "application/json, */*")
                        setRequestProperty("User-Agent", "ReadingLogAndroid/1.1")
                    }

                    if (headersJson.isNotBlank()) {
                        try {
                            val headerObj = JSONObject(headersJson)
                            val keys = headerObj.keys()
                            while (keys.hasNext()) {
                                val k = keys.next()
                                val v = headerObj.optString(k, "")
                                if (k.isNotBlank() && v.isNotBlank()) {
                                    conn.setRequestProperty(k, v)
                                }
                            }
                        } catch (_: Exception) {
                            // Ignore malformed header JSON
                        }
                    }

                    val code = conn.responseCode
                    val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                    body = if (stream != null) {
                        BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { it.readText() }
                    } else {
                        ""
                    }
                    conn.disconnect()
                    ok = code in 200..299
                    if (!ok && body.isBlank()) {
                        body = "HTTP 오류 ($code)"
                    }
                } catch (e: Exception) {
                    ok = false
                    body = e.message ?: "네이티브 네트워크 요청 실패"
                }

                val jsSafeId = JSONObject.quote(callbackId)
                val jsSafeBody = JSONObject.quote(body)
                val js = "window.__readingLogNativeCb && window.__readingLogNativeCb[$jsSafeId] && window.__readingLogNativeCb[$jsSafeId]($ok, $jsSafeBody);"
                runOnUiThread {
                    webView.evaluateJavascript(js, null)
                }
            }
        }

        /**
         * Saves JSON backup file directly into Android Downloads folder via MediaStore.
         */
        @JavascriptInterface
        fun saveTextFile(filename: String, mimeType: String, content: String): Boolean {
            return try {
                val safeName = filename.replace(Regex("[^a-zA-Z0-9._-]"), "_")
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                        put(MediaStore.Downloads.MIME_TYPE, mimeType)
                        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: return false
                    contentResolver.openOutputStream(uri)?.use { out ->
                        out.write(content.toByteArray(Charsets.UTF_8))
                    }
                    true
                } else {
                    @Suppress("DEPRECATION")
                    val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                    if (!dir.exists()) dir.mkdirs()
                    File(dir, safeName).writeText(content, Charsets.UTF_8)
                    true
                }
            } catch (_: Exception) {
                false
            }
        }
    }
}
