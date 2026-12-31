package com.angellive.app;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int ANGEL_DARK_BG = Color.parseColor("#0B0814");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Capacitor 7 requires custom native plugins to be registered BEFORE super.onCreate
        registerPlugin(AngelNativeGoogleAuthPlugin.class);
        registerPlugin(AngelNativeDevicePlugin.class);
        super.onCreate(savedInstanceState);

        configureSystemBarsAndInsets();
    }

    private void configureSystemBarsAndInsets() {
        Window window = getWindow();
        if (window == null) return;

        // Draw consistently edge-to-edge across Android 8 through Android 16+,
        // then apply exact WindowInsets padding to android.R.id.content below.
        // This guarantees ZERO overlap on Android 15+ AND ZERO double-padding on Android 11-14.
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(ANGEL_DARK_BG);
        window.setNavigationBarColor(ANGEL_DARK_BG);

        View decorView = window.getDecorView();
        decorView.setBackgroundColor(ANGEL_DARK_BG);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            contentView.setBackgroundColor(ANGEL_DARK_BG);
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (view, windowInsets) -> {
                Insets systemBars = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets imeInsets = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                int bottomInset = Math.max(systemBars.bottom, imeInsets.bottom);
                view.setPadding(systemBars.left, systemBars.top, systemBars.right, bottomInset);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(contentView);
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.requestApplyInsets(contentView);
        }
    }

    @Override
    public void onStart() {
        super.onStart();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.setBackgroundColor(ANGEL_DARK_BG);
            WebSettings settings = webView.getSettings();
            // Allow live WebRTC & SFU voice/video streams to play immediately without muted autoplay blocks
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setJavaScriptCanOpenWindowsAutomatically(true);
            // Enable third-party cookies for Firebase Auth & cross-origin media sessions
            CookieManager cookieManager = CookieManager.getInstance();
            cookieManager.setAcceptCookie(true);
            cookieManager.setAcceptThirdPartyCookies(webView, true);
        }
    }
}

