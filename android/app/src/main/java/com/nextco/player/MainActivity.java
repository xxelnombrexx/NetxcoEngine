package com.nextco.player;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * App de Nextco: una pantalla completa con WebView que carga el motor y el juego desde
 * assets/www por una dirección https local (así funcionan los módulos JS e IndexedDB).
 * El puente "NextcoNative" deja guardar archivos en Descargas e instalar APKs, cosas que
 * un navegador WebView no puede hacer por sí solo.
 */
public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";
    static final String ORIGIN = "https://" + HOST + "/";
    static final String ACTION_INSTALL = "com.nextco.player.INSTALL_STATUS";

    WebView web;
    final Map<String, File> files = new HashMap<>();
    int fileSeq = 0;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        if (Build.VERSION.SDK_INT >= 28) {
            getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        web = new WebView(this);
        setContentView(web);
        immersive();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " NextcoApp/1");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                return serve(req.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOST.equals(u.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
        });
        // por si la página registra un service worker: también se sirve desde assets
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebResourceRequest req) {
                return serve(req.getUrl());
            }
        });
        web.addJavascriptInterface(new Bridge(), "NextcoNative");
        if (state != null) web.restoreState(state);
        else web.loadUrl(ORIGIN + "index.html");
        handleIntent(getIntent());
    }

    void immersive() {
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) immersive();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() { super.onPause(); web.onPause(); }

    @Override
    protected void onResume() { super.onResume(); web.onResume(); }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(window.nxBack && window.nxBack()) ? 1 : 0", v -> {
            if (!"1".equals(v)) moveTaskToBack(true);
        });
    }

    // ---------------- archivos del juego (assets/www) ----------------
    WebResourceResponse serve(Uri u) {
        if (u == null || !HOST.equals(u.getHost())) return null;
        String path = u.getPath();
        if (path == null || path.isEmpty() || path.endsWith("/")) path = (path == null ? "/" : path) + "index.html";
        path = Uri.decode(path).replaceFirst("^/+", "");
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-cache");
        headers.put("Access-Control-Allow-Origin", "*");
        try {
            InputStream in = getAssets().open("www/" + path);
            String mime = mime(path);
            return new WebResourceResponse(mime, mime.startsWith("text/") || mime.endsWith("json") || mime.endsWith("javascript") ? "utf-8" : null, 200, "OK", headers, in);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers, new ByteArrayInputStream(new byte[0]));
        }
    }

    static String mime(String p) {
        String e = p.contains(".") ? p.substring(p.lastIndexOf('.') + 1).toLowerCase() : "";
        switch (e) {
            case "html": case "htm": return "text/html";
            case "js": case "mjs": return "text/javascript";
            case "css": return "text/css";
            case "json": case "nextco": return e.equals("json") ? "application/json" : "application/octet-stream";
            case "webmanifest": return "application/manifest+json";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "jpg": case "jpeg": return "image/jpeg";
            case "webp": return "image/webp";
            case "gif": return "image/gif";
            case "wasm": return "application/wasm";
            case "glb": return "model/gltf-binary";
            case "gltf": return "model/gltf+json";
            case "ogg": return "audio/ogg";
            case "mp3": return "audio/mpeg";
            case "wav": return "audio/wav";
            case "m4a": return "audio/mp4";
            case "ttf": return "font/ttf";
            case "otf": return "font/otf";
            case "woff": return "font/woff";
            case "woff2": return "font/woff2";
            case "txt": return "text/plain";
            default: return "application/octet-stream";
        }
    }

    // ---------------- instalación de APKs (resultado del instalador del sistema) ----------------
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleIntent(intent);
    }

    void handleIntent(Intent intent) {
        if (intent == null || !ACTION_INSTALL.equals(intent.getAction())) return;
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, -999);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null) { try { startActivity(confirm); } catch (Exception ignored) { } }
            return;
        }
        String msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
        emit("install", status == PackageInstaller.STATUS_SUCCESS ? "ok" : "error", msg == null ? "" : msg);
    }

    void emit(String type, String status, String msg) {
        String js = "window.nxNativeEvent && window.nxNativeEvent(" + q(type) + "," + q(status) + "," + q(msg) + ")";
        runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    static String q(String s) {
        return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n") + "\"";
    }

    // ---------------- puente JS ----------------
    class Bridge {
        @JavascriptInterface
        public String info() {
            String ver = "";
            try {
                PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                ver = pi.versionName;
            } catch (Exception ignored) { }
            return "{\"package\":" + q(getPackageName()) + ",\"version\":" + q(ver) + ",\"sdk\":" + Build.VERSION.SDK_INT + ",\"bridge\":1}";
        }

        /** Empieza un archivo temporal; los datos llegan en partes base64. */
        @JavascriptInterface
        public synchronized String fileBegin(String name) {
            String id = "f" + (++fileSeq);
            File f = new File(getCacheDir(), id + "_" + name.replaceAll("[^A-Za-z0-9._-]", "_"));
            f.delete();
            files.put(id, f);
            return id;
        }

        @JavascriptInterface
        public synchronized boolean fileAppend(String id, String b64) {
            File f = files.get(id);
            if (f == null) return false;
            try (FileOutputStream out = new FileOutputStream(f, true)) {
                out.write(Base64.decode(b64, Base64.DEFAULT));
                return true;
            } catch (IOException e) {
                return false;
            }
        }

        /** Copia el archivo a Descargas. Devuelve la ubicación o "error: …". */
        @JavascriptInterface
        public String fileSave(String id, String name, String mime) {
            File f = files.remove(id);
            if (f == null) return "error: archivo no encontrado";
            try {
                String where;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentResolver cr = getContentResolver();
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Downloads.DISPLAY_NAME, name);
                    v.put(MediaStore.Downloads.MIME_TYPE, mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                    v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Nextco");
                    Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) return "error: no se pudo crear el archivo";
                    try (OutputStream out = cr.openOutputStream(uri); InputStream in = new FileInputStream(f)) { copy(in, out); }
                    where = "Descargas/Nextco/" + name;
                } else {
                    File dir = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Nextco");
                    dir.mkdirs();
                    File dst = new File(dir, name);
                    try (OutputStream out = new FileOutputStream(dst); InputStream in = new FileInputStream(f)) { copy(in, out); }
                    where = dst.getAbsolutePath();
                }
                f.delete();
                return where;
            } catch (Exception e) {
                return "error: " + e.getMessage();
            }
        }

        /** Instala un APK con el instalador del sistema. Devuelve "ok", "permiso" o "error: …". */
        @JavascriptInterface
        public String fileInstall(String id) {
            File f = files.get(id);
            if (f == null) return "error: archivo no encontrado";
            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                try {
                    startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                } catch (Exception ignored) { }
                return "permiso";   // el archivo se conserva: se reintenta al volver
            }
            try {
                PackageInstaller pi = getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                int sid = pi.createSession(p);
                try (PackageInstaller.Session session = pi.openSession(sid)) {
                    try (OutputStream out = session.openWrite("juego.apk", 0, f.length()); InputStream in = new FileInputStream(f)) {
                        copy(in, out);
                        session.fsync(out);
                    }
                    Intent cb = new Intent(MainActivity.this, MainActivity.class).setAction(ACTION_INSTALL);
                    int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                    PendingIntent pend = PendingIntent.getActivity(MainActivity.this, sid, cb, flags);
                    session.commit(pend.getIntentSender());
                }
                files.remove(id);
                f.delete();
                return "ok";
            } catch (Exception e) {
                return "error: " + e.getMessage();
            }
        }

        @JavascriptInterface
        public void vibrate(int ms) {
            try {
                android.os.Vibrator v = (android.os.Vibrator) getSystemService(VIBRATOR_SERVICE);
                if (v != null) v.vibrate(Math.max(1, Math.min(ms, 2000)));
            } catch (Exception ignored) { }
        }
    }

    static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buf = new byte[65536];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
    }
}
