package com.ilgu.readinglog

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.view.Gravity
import android.view.View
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
import android.widget.LinearLayout
import android.widget.TextView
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
    private lateinit var watchaOverlay: LinearLayout
    private lateinit var watchaToolbar: LinearLayout
    private lateinit var watchaWebView: WebView
    private lateinit var watchaBackButton: TextView
    private lateinit var watchaHomeButton: TextView
    private lateinit var watchaExternalButton: TextView
    private var watchaLoaded = false
    private val appUrl = "https://kig0402.github.io/medialog/"
    private val watchaHomeUrl = "https://pedia.watcha.com/ko"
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

        watchaOverlay = buildWatchaOverlay(isNight)
        configureWatchaWebView()

        rootContainer.addView(webView)
        rootContainer.addView(watchaOverlay)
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

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    /**
     * 왓챠피디아 전용 최상위 오버레이: 슬림 툴바 + 최상위 WebView.
     * iframe과 달리 first-party 컨텍스트라 SameSite=Lax 로그인 쿠키가 정상 저장·유지된다.
     */
    private fun buildWatchaOverlay(isNight: Boolean): LinearLayout {
        watchaToolbar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(6), dp(4), dp(6), dp(4))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        }

        watchaBackButton = TextView(this).apply {
            text = "← 미디어로그"
            textSize = 13f
            setTypeface(typeface, Typeface.BOLD)
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(8), dp(8), dp(8), dp(8))
            isClickable = true
            contentDescription = "미디어로그로 돌아가기"
            setOnClickListener { hideWatchaOverlay() }
        }
        val leftBox = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            addView(watchaBackButton)
        }

        val titleView = TextView(this).apply {
            text = "왓챠피디아"
            textSize = 15f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(Color.parseColor("#FF0558"))
            gravity = Gravity.CENTER
            maxLines = 1
            setPadding(dp(4), 0, dp(4), 0)
        }

        watchaHomeButton = TextView(this).apply {
            text = "홈"
            textSize = 13f
            setTypeface(typeface, Typeface.BOLD)
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(8), dp(8), dp(8), dp(8))
            isClickable = true
            contentDescription = "왓챠피디아 홈"
            setOnClickListener {
                watchaLoaded = true
                watchaWebView.loadUrl(watchaHomeUrl)
            }
        }
        watchaExternalButton = TextView(this).apply {
            text = "외부 열기"
            textSize = 13f
            setTypeface(typeface, Typeface.BOLD)
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(8), dp(8), dp(8), dp(8))
            isClickable = true
            contentDescription = "외부 브라우저나 앱으로 열기"
            setOnClickListener { openCurrentWatchaExternally() }
        }
        val rightBox = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL or Gravity.END
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            addView(watchaHomeButton)
            addView(watchaExternalButton)
        }

        watchaToolbar.addView(leftBox)
        watchaToolbar.addView(titleView)
        watchaToolbar.addView(rightBox)

        watchaWebView = WebView(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
            setBackgroundColor(if (isNight) darkBg else lightBg)
        }

        val overlay = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            isClickable = true
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            addView(watchaToolbar)
            addView(watchaWebView)
        }
        applyToolbarTheme(overlay, isNight, if (isNight) darkBg else lightBg)
        return overlay
    }

    private fun applyToolbarTheme(overlay: LinearLayout, isDark: Boolean, bgColor: Int) {
        overlay.setBackgroundColor(bgColor)
        watchaToolbar.setBackgroundColor(bgColor)
        watchaWebView.setBackgroundColor(bgColor)
        val fg = if (isDark) Color.parseColor("#F4F4F5") else Color.parseColor("#18181B")
        watchaBackButton.setTextColor(fg)
        watchaHomeButton.setTextColor(fg)
        watchaExternalButton.setTextColor(fg)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWatchaWebView() {
        val settings = watchaWebView.settings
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
        settings.setSupportMultipleWindows(false)
        settings.javaScriptCanOpenWindowsAutomatically = false
        // WebView 기본 UA의 "; wv" / "Version/4.0" 표식을 걷어내 표준 모바일 Chrome UA에 가깝게 맞춘다.
        // (일부 소셜 로그인이 WebView UA를 차단하기 때문. 왓챠 이메일·카카오 로그인 안정성 우선)
        settings.userAgentString?.let { ua ->
            settings.userAgentString = ua.replace("; wv", "").replace("Version/4.0 ", "")
        }

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(watchaWebView, true)

        watchaWebView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                return handleWatchaUrl(uri)
            }

            @Deprecated("Deprecated in Java")
            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                val uri = url?.let { Uri.parse(it) } ?: return false
                return handleWatchaUrl(uri)
            }
        }
        watchaWebView.webChromeClient = WebChromeClient()
    }

    /** 왓챠·소셜 로그인(카카오/구글/네이버/애플) 도메인은 WebView 안에서 그대로 진행시킨다. */
    private fun isWatchaInternalHost(rawHost: String): Boolean {
        val host = rawHost.lowercase()
        if (host.isEmpty()) return false
        val allowedDomains = listOf(
            "watcha.com",
            "watchapedia.com",
            "kakao.com",
            "kakao.co.kr",
            "kakaocorp.com",
            "daum.net",
            "daumcorp.com",
            "google.com",
            "google.co.kr",
            "googleusercontent.com",
            "gstatic.com",
            "naver.com",
            "naver.net",
            "pstatic.net",
            "apple.com",
            "icloud.com"
        )
        return allowedDomains.any { host == it || host.endsWith(".$it") }
    }

    private fun handleWatchaUrl(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase().orEmpty()
        if (scheme == "http" || scheme == "https") {
            if (isWatchaInternalHost(uri.host.orEmpty())) return false
            return try {
                startActivity(Intent(Intent.ACTION_VIEW, uri))
                true
            } catch (_: Exception) {
                true
            }
        }
        // kakaotalk://, intent:// 등 외부 앱 스킴은 외부 앱으로 넘긴다 (앱이 없으면 그대로 소비)
        return try {
            val intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME)
            intent.addCategory(Intent.CATEGORY_BROWSABLE)
            startActivity(intent)
            true
        } catch (_: Exception) {
            true
        }
    }

    private fun normalizeWatchaUrl(rawUrl: String?): String {
        val candidate = rawUrl?.trim().orEmpty()
        if (candidate.isEmpty()) return watchaHomeUrl
        return try {
            val uri = Uri.parse(candidate)
            val scheme = uri.scheme?.lowercase()
            val host = uri.host?.lowercase().orEmpty()
            val allowed = host == "pedia.watcha.com" || host == "watcha.com"
            if ((scheme == "https" || scheme == "http") && allowed) {
                val path = uri.encodedPath?.takeIf { it.isNotEmpty() } ?: "/ko"
                // 검색 주소(query=%EA%B2%80...)처럼 인코딩된 질의 문자열은 그대로 보존해야
                // 공백·&·+가 깨지지 않는다(uri.query는 디코딩된 값이라 쓰지 않는다).
                val query = uri.encodedQuery?.let { "?$it" } ?: ""
                "https://$host$path$query"
            } else {
                watchaHomeUrl
            }
        } catch (_: Exception) {
            watchaHomeUrl
        }
    }

    private fun openCurrentWatchaExternally() {
        val current = watchaWebView.url?.takeIf { it.startsWith("http") } ?: watchaHomeUrl
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(current)))
        } catch (_: Exception) {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(watchaHomeUrl)))
            } catch (_: Exception) {
                // 열 수 있는 외부 브라우저가 없음
            }
        }
    }

    /**
     * 왓챠피디아 오버레이 표시.
     * - rawUrl이 비어 있으면(하단 왓챠피디아 탭): 최초 1회만 홈을 로드하고, 이후에는 숨겨 둔 WebView를
     *   그대로 다시 보여준다(보던 화면·로그인 세션·스크롤 유지).
     * - rawUrl이 명시되면(작품 상세의 왓챠피디아 칩 → 작품 페이지/검색): 이미 로드돼 있어도 그 URL로
     *   이동한다. 지금 보고 있는 주소와 같으면 불필요한 재로딩 없이 오버레이만 다시 보여준다.
     */
    private fun showWatchaOverlay(rawUrl: String? = null) {
        val requested = rawUrl?.trim().orEmpty()
        runOnUiThread {
            if (!watchaLoaded) {
                watchaLoaded = true
                watchaWebView.loadUrl(normalizeWatchaUrl(requested))
            } else if (requested.isNotEmpty()) {
                val target = normalizeWatchaUrl(requested)
                if (watchaWebView.url != target) {
                    watchaWebView.loadUrl(target)
                }
            }
            watchaOverlay.visibility = View.VISIBLE
        }
    }

    private fun hideWatchaOverlay() {
        runOnUiThread {
            watchaOverlay.visibility = View.GONE
            CookieManager.getInstance().flush()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Suppress("DEPRECATION")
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
        // 앱이 자체 다크 테마(html.dark + color-scheme)를 그리므로 WebView 자동 다크 변환은 끈다.
        // (OS가 다크여도 사용자가 '라이트'로 고정한 화면을 WebView가 강제로 어둡게 만들지 않도록)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            settings.isAlgorithmicDarkeningAllowed = false
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            settings.forceDark = WebSettings.FORCE_DARK_OFF
        }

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
                if (::watchaOverlay.isInitialized && watchaOverlay.visibility == View.VISIBLE) {
                    if (watchaWebView.canGoBack()) {
                        watchaWebView.goBack()
                    } else {
                        hideWatchaOverlay()
                    }
                } else if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        // 매니페스트에 uiMode가 configChanges로 잡혀 있어 액티비티가 재생성되지 않는다.
        // → OS 다크모드 전환을 여기서 웹에 즉시 전달해야 앱을 재시작하지 않고 바로 라이트/다크가 바뀐다.
        val isNight =
            (newConfig.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        notifyWebSystemTheme(isNight)
    }

    override fun onResume() {
        super.onResume()
        // 백그라운드에 있는 동안 OS 테마가 바뀌어 WebView가 change 이벤트를 놓쳤더라도 복귀 즉시 맞춘다.
        notifyWebSystemTheme()
    }

    private fun isNightConfiguration(): Boolean =
        (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES

    /** 현재 OS 야간모드 여부를 웹 테마 훅에 직접 알려 준다. 웹은 테마가 '시스템 연동'일 때만 이 값을 반영한다. */
    private fun notifyWebSystemTheme(isNight: Boolean = isNightConfiguration()) {
        if (!::webView.isInitialized) return
        webView.evaluateJavascript(
            "window.__medialogApplySystemTheme && window.__medialogApplySystemTheme($isNight);",
            null
        )
    }

    override fun onPause() {
        super.onPause()
        // 로그인 쿠키가 앱이 백그라운드로 내려가거나 종료돼도 디스크에 남도록 확실히 flush
        CookieManager.getInstance().flush()
    }

    override fun onStop() {
        super.onStop()
        CookieManager.getInstance().flush()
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
                if (::watchaOverlay.isInitialized) {
                    applyToolbarTheme(watchaOverlay, isDark, color)
                }
            }
        }

        @JavascriptInterface
        fun hasNativeWatcha(): Boolean = true

        @JavascriptInterface
        fun openWatchaNative(rawUrl: String?) {
            showWatchaOverlay(rawUrl)
        }

        @JavascriptInterface
        fun closeWatchaNative() {
            hideWatchaOverlay()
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
         * 매월 1일 자동백업(JSON) 덮어쓰기 저장: Download/<folder>/<fileName>
         * - Android 10+ (API 29+): MediaStore.Downloads 에서 같은 RELATIVE_PATH·DISPLAY_NAME 항목을 먼저 삭제한 뒤
         *   IS_PENDING 으로 새로 만들어 쓴다 → OS 가 "(1)" 사본을 만들지 않고 항상 최신 1벌만 남는다.
         * - Android 9 이하: 공용 Downloads/<folder> 직접 덮어쓰기(권한 없으면 앱 전용 폴더로 폴백).
         */
        @JavascriptInterface
        fun saveBackupJSON(folder: String, fileName: String, content: String): Boolean {
            return try {
                val cleanFolder = folder.trim().replace(Regex("[^A-Za-z0-9_-]"), "").ifBlank { "MediaLog" }
                val safeName = fileName.trim().replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank { "medialog-latest-backup.json" }
                val bytes = content.toByteArray(Charsets.UTF_8)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val relPath = Environment.DIRECTORY_DOWNLOADS + "/" + cleanFolder + "/"
                    // 1) 같은 이름의 기존 항목(이 앱이 만든 것) 제거 → 덮어쓰기
                    try {
                        val sel = MediaStore.Downloads.RELATIVE_PATH + " = ? AND " + MediaStore.Downloads.DISPLAY_NAME + " = ?"
                        contentResolver.delete(MediaStore.Downloads.EXTERNAL_CONTENT_URI, sel, arrayOf(relPath, safeName))
                    } catch (_: Exception) {
                    }
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                        put(MediaStore.Downloads.MIME_TYPE, "application/json")
                        put(MediaStore.Downloads.RELATIVE_PATH, relPath)
                        put(MediaStore.Downloads.IS_PENDING, 1)
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: return false
                    val ok = try {
                        contentResolver.openOutputStream(uri)?.use { out ->
                            out.write(bytes)
                            true
                        } ?: false
                    } catch (_: Exception) {
                        false
                    }
                    if (ok) {
                        val done = ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }
                        contentResolver.update(uri, done, null, null)
                        true
                    } else {
                        try { contentResolver.delete(uri, null, null) } catch (_: Exception) {}
                        false
                    }
                } else {
                    val granted = ContextCompat.checkSelfPermission(
                        this@MainActivity,
                        Manifest.permission.WRITE_EXTERNAL_STORAGE
                    ) == PackageManager.PERMISSION_GRANTED
                    @Suppress("DEPRECATION")
                    val baseDir = if (granted) {
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                    } else {
                        getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: filesDir
                    }
                    val dir = File(baseDir, cleanFolder)
                    if (!dir.exists()) dir.mkdirs()
                    File(dir, safeName).writeBytes(bytes)
                    true
                }
            } catch (_: Exception) {
                false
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
