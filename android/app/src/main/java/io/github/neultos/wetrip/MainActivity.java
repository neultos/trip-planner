package io.github.neultos.wetrip;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.webkit.*;
import android.widget.*;

/** 위트립 웹앱을 그대로 띄우는 테스트용 껍데기. 화면은 전부 웹(GitHub Pages)에서 옴. */
public final class MainActivity extends Activity {
    static final String HOME = "https://neultos.github.io/trip-planner/";
    private static final int PICK_FILE = 41, ASK_LOCATION = 42;
    private String geoOrigin;
    private GeolocationPermissions.Callback geoCallback;
    private static final int SPLASH = 0xFF06162F; // 웹 스플래시 바탕(#06162F)
    private boolean lightBars;
    private WebView web;
    private FrameLayout root;
    private View errorView;
    private ValueCallback<Uri[]> fileCallback;
    private long exitAt = -1;
    private String exitUrl;
    private android.window.OnBackInvokedCallback backCallback;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 31) getSplashScreen().setOnExitAnimationListener(v -> v.remove()); // 시스템 스플래시는 애니메이션 없이 바로 걷음
        root = new FrameLayout(this);
        root.setBackgroundColor(SPLASH);
        root.setFitsSystemWindows(true);
        setContentView(root);
        web = new WebView(this);
        web.setBackgroundColor(SPLASH); // 웹 스플래시가 그려지기 전에도 같은 남색
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUserAgentString(s.getUserAgentString() + " WeTripAndroid/0.1");
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false); // target=_blank 은 아래 route()에서 바깥 브라우저로
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);

        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return r.isForMainFrame() && route(r.getUrl().toString());
            }
            @Override public void onPageFinished(WebView v, String url) {
                // 위트립 첫 화면을 새로 열었으면 그 앞(카카오 로그인 중간 화면 등)으로는 뒤로 못 가게. 안 지우면 뒤로가기가 로그인으로 돌아갔다 다시 넘어오기를 반복
                if (url != null && url.startsWith(HOME) && leftHome(v)) v.clearHistory();
                syncTrips(); watchSplash(0);
            }
            @Override public void doUpdateVisitedHistory(WebView v, String url, boolean reload) {
                if (url != null && !url.equals(exitUrl)) exitAt = -1; // 다른 화면으로 옮겼을 때만 '한 번 더'를 처음부터
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) showError();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try { startActivityForResult(p.createIntent(), PICK_FILE); }
                catch (ActivityNotFoundException e) { fileCallback = null; return false; }
                return true;
            }
            // 지도 [내 위치]: 위트립 화면만 위치를 쓸 수 있고, 안드로이드 위치 권한을 먼저 받음
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                if (!HOME.startsWith(origin)) { cb.invoke(origin, false, false); return; }
                if (hasLocation()) { cb.invoke(origin, true, false); return; }
                geoOrigin = origin; geoCallback = cb;
                requestPermissions(new String[] { android.Manifest.permission.ACCESS_FINE_LOCATION, android.Manifest.permission.ACCESS_COARSE_LOCATION }, ASK_LOCATION);
            }
        });
        web.setDownloadListener((url, agent, disp, mime, len) -> openExternal(url));

        if (state == null || web.restoreState(state) == null) web.loadUrl(targetOf(getIntent()));
        if (Build.VERSION.SDK_INT >= 33) {
            backCallback = this::back;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, backCallback);
        }
    }

    /** 위젯에서 열면 그 여행 주소, 아니면 첫 화면 */
    static String targetOf(Intent i) {
        String id = i == null ? null : i.getStringExtra("trip");
        return id != null && TripStore.ID.matcher(id).matches() ? HOME + "#t=" + id : HOME;
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        if (i.hasExtra("trip")) web.loadUrl(targetOf(i));
    }

    /** 뒤로 가기 기록에 위트립 바깥 화면(로그인 등)이 섞여 있는지 */
    private static boolean leftHome(WebView v) {
        WebBackForwardList l = v.copyBackForwardList();
        for (int i = 0; i < l.getSize(); i++) if (!l.getItemAtIndex(i).getUrl().startsWith(HOME)) return true;
        return false;
    }

    /** 위트립·로그인 서버·카카오 로그인 화면은 앱 안에서, 나머지 링크는 바깥 브라우저로 */
    private boolean route(String url) {
        Uri u = Uri.parse(url);
        String scheme = u.getScheme(), host = u.getHost() == null ? "" : u.getHost();
        if ("intent".equals(scheme)) { // 카카오톡 앱 로그인 대신 같은 화면의 웹 로그인으로
            try {
                String fb = Intent.parseUri(url, Intent.URI_INTENT_SCHEME).getStringExtra("browser_fallback_url");
                if (fb != null && fb.startsWith("https://")) web.loadUrl(fb);
            } catch (Exception ignored) {}
            return true;
        }
        if (!"https".equals(scheme)) { openExternal(url); return true; }
        if (host.equals("neultos.github.io") && u.getPath() != null && u.getPath().startsWith("/trip-planner")) return false;
        if (host.equals("wetrip-aut.neulto95.workers.dev") || host.equals("kakao.com") || host.endsWith(".kakao.com")) return false;
        if (host.equals("accounts.google.com")) { // 구글은 앱 안(웹뷰) 로그인을 막음
            Toast.makeText(this, "앱에서는 구글 로그인이 안 돼요. 카카오로 로그인해 주세요", Toast.LENGTH_LONG).show();
            return true;
        }
        if (host.endsWith(".firebaseapp.com")) return false; // 파이어베이스 로그인 중간 화면
        openExternal(url);
        return true;
    }

    private void openExternal(String url) {
        Uri u = Uri.parse(url);
        String sc = u.getScheme();
        if (!"https".equals(sc) && !"http".equals(sc) && !"tel".equals(sc) && !"mailto".equals(sc)) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); }
        catch (ActivityNotFoundException e) { Toast.makeText(this, "열 수 있는 앱이 없어요", Toast.LENGTH_SHORT).show(); }
    }

    /** 웹 스플래시가 사라지면 상태바·아래 버튼 줄을 웹 화면처럼 흰색으로 */
    private void watchSplash(int tries) {
        if (lightBars || web == null) return;
        web.evaluateJavascript("!!document.querySelector('#splash:not(.out)')", v -> {
            if ("true".equals(v) && tries < 40) web.postDelayed(() -> watchSplash(tries + 1), 150);
            else lightBars();
        });
    }

    private void lightBars() {
        lightBars = true;
        getWindow().setStatusBarColor(Color.WHITE);
        getWindow().setNavigationBarColor(Color.WHITE);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        root.setBackgroundColor(Color.WHITE);
    }

    /** 웹이 기기에 저장한 여행 목록(localStorage 'trips')을 위젯용으로 복사 */
    private void syncTrips() {
        if (web == null || web.getUrl() == null || !web.getUrl().startsWith(HOME)) return;
        web.evaluateJavascript("(function(){try{return localStorage.getItem('trips')}catch(e){return null}})()", v -> {
            if (TripStore.saveFromJs(this, v)) TripWidget.updateAll(this);
        });
    }

    // 홈에서는 앱이 직접 '한 번 더 누르면 나가요'를 띄우고, 두 번째에 앱을 닫음
    private static final String BACK_JS = "(function(){var b=document.body,s=document.getElementById('searchView');"
        + "if(!b||!b.classList.contains('at-home')||location.hash.slice(1)||document.querySelector('dialog[open]')||(s&&s.classList.contains('on')))return 'other';"
        + "return history.state&&history.state.homeGuard?'guard':(history.state?'other':'ready')})()";

    private void back() {
        if (errorView != null) { finish(); return; }
        if (exitAt >= 0 && SystemClock.elapsedRealtime() - exitAt < 2500) { finish(); return; } // 두 번째는 웹 대답을 기다리지 않고 바로 닫음
        boolean[] done = {false};
        Runnable askExit = () -> {
            if (done[0]) return;
            done[0] = true;
            exitAt = SystemClock.elapsedRealtime();
            exitUrl = web.getUrl();
            Toast.makeText(this, "한 번 더 누르면 나가요", Toast.LENGTH_SHORT).show();
        };
        web.postDelayed(askExit, 400); // 페이지를 읽는 중이라 웹이 대답을 못 하면 홈처럼 처리
        web.evaluateJavascript(BACK_JS, v -> {
            if (done[0]) return;
            String st = v == null ? "" : v.replace("\"", "");
            if (st.equals("other") && web.canGoBack()) { done[0] = true; web.goBack(); } // 홈(guard·ready)에서는 웹으로 넘기지 않아 웹 안내가 겹치지 않음
            else askExit.run();
        });
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() { back(); }

    private void showError() {
        if (errorView != null) return;
        lightBars();
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.WHITE);
        TextView t = new TextView(this);
        t.setText("인터넷 연결을 확인해 주세요");
        t.setTextSize(17);
        t.setTextColor(Color.rgb(17, 24, 39));
        t.setGravity(Gravity.CENTER);
        box.addView(t);
        Button b = new Button(this);
        b.setText("다시 연결");
        box.addView(b);
        root.addView(box, new FrameLayout.LayoutParams(-1, -1));
        errorView = box;
        b.setOnClickListener(x -> { root.removeView(box); errorView = null; web.reload(); });
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req != PICK_FILE || fileCallback == null) return;
        fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
        fileCallback = null;
    }

    private boolean hasLocation() {
        return checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED
            || checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED;
    }

    @Override public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        super.onRequestPermissionsResult(req, perms, res);
        if (req != ASK_LOCATION || geoCallback == null) return;
        geoCallback.invoke(geoOrigin, hasLocation(), false); // 거절하면 웹이 '위치 권한이 꺼져 있어요' 안내
        geoCallback = null;
    }

    @Override protected void onSaveInstanceState(Bundle out) { web.saveState(out); super.onSaveInstanceState(out); }
    @Override protected void onPause() { syncTrips(); web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= 33 && backCallback != null) getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backCallback);
        root.removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
