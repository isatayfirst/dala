package kz.dala.game;

import android.app.Activity;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.net.Uri;
import android.os.Bundle;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewTreeObserver;
import android.view.WindowManager;
import android.webkit.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Окно с игрой. Все файлы лежат внутри приложения, в сеть оно не ходит (разрешения на интернет нет). */
public class MainActivity extends Activity {
  static final String HOST = "dala.local", ROOT = "https://" + HOST + "/";
  WebView web; boolean loaded; ValueCallback<Uri[]> picking;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    web = new WebView(this); web.setBackgroundColor(0xFF17343B); web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    web.setVerticalScrollBarEnabled(false); web.setHorizontalScrollBarEnabled(false);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false);
    s.setUseWideViewPort(true); s.setLoadWithOverviewMode(true); s.setSupportZoom(false); s.setTextZoom(100);
    s.setAllowFileAccess(false); s.setAllowContentAccess(true);
    web.addJavascriptInterface(new Disk(), "DalaDisk");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return HOST.equals(r.getUrl().getHost()) ? asset(r) : null; }
      public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
      public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; } // не хватило памяти: открываем заново, партия сохранена
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (picking != null) picking.onReceiveValue(null); picking = cb;
        try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"), 1); } catch (Exception e) { picking = null; return false; }
        return true;
      }
    });
    setContentView(web); immersive();
    // страница узнаёт пропорции экрана при загрузке, поэтому ждём, пока окно ляжет боком
    web.getViewTreeObserver().addOnGlobalLayoutListener(new ViewTreeObserver.OnGlobalLayoutListener() {
      @Override public void onGlobalLayout() {
        int w = web.getWidth(), h = web.getHeight(); if (loaded || h <= 0 || w <= h) return;
        loaded = true; web.getViewTreeObserver().removeOnGlobalLayoutListener(this);
        web.postDelayed(new Runnable() { public void run() { web.loadUrl(ROOT + "index.html?w=" + web.getWidth() + "&h=" + web.getHeight()); } }, 150);
      }
    });
  }

  static final Map<String, String> MIME = new HashMap<>();
  static { String[] m = { "html", "text/html", "js", "text/javascript", "css", "text/css", "json", "application/json", "ogg", "audio/ogg", "woff2", "font/woff2", "svg", "image/svg+xml", "png", "image/png", "txt", "text/plain" }; for (int i = 0; i < m.length; i += 2) MIME.put(m[i], m[i + 1]); }

  WebResourceResponse asset(WebResourceRequest r) {
    String p = r.getUrl().getPath(); if (p == null || p.equals("/")) p = "/index.html";
    String mime = MIME.get(p.substring(p.lastIndexOf('.') + 1)); if (mime == null) mime = "application/octet-stream";
    Map<String, String> h = new HashMap<>(); h.put("Cache-Control", "no-cache");
    try {
      if (!p.endsWith(".ogg")) return new WebResourceResponse(mime, mime.startsWith("text") || mime.endsWith("json") ? "utf-8" : null, 200, "OK", h, getAssets().open("www" + p));
      AssetFileDescriptor fd = getAssets().openFd("www" + p); long len = fd.getLength(), from = 0, to = len - 1; // музыка: проигрыватель просит её кусками
      String q = null; for (Map.Entry<String, String> e : r.getRequestHeaders().entrySet()) if (e.getKey().equalsIgnoreCase("Range")) q = e.getValue();
      if (q != null && q.startsWith("bytes=")) { String[] a = q.substring(6).split("-", 2); if (!a[0].isEmpty()) from = Long.parseLong(a[0]); if (a.length > 1 && !a[1].isEmpty()) to = Math.min(to, Long.parseLong(a[1])); }
      if (from > to) { fd.close(); h.put("Content-Range", "bytes */" + len); return new WebResourceResponse(mime, null, 416, "Range Not Satisfiable", h, new ByteArrayInputStream(new byte[0])); }
      InputStream in = fd.createInputStream(); for (long k = from; k > 0; ) { long n = in.skip(k); if (n <= 0) break; k -= n; }
      final long size = to - from + 1; h.put("Accept-Ranges", "bytes"); h.put("Content-Length", "" + size); if (q != null) h.put("Content-Range", "bytes " + from + "-" + to + "/" + len);
      return new WebResourceResponse(mime, null, q == null ? 200 : 206, q == null ? "OK" : "Partial Content", h, new Part(in, size));
    } catch (Exception e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0])); }
  }

  static class Part extends FilterInputStream {
    long left; Part(InputStream in, long n) { super(in); left = n; }
    @Override public int read() throws IOException { if (left <= 0) return -1; int c = in.read(); if (c >= 0) left--; return c; }
    @Override public int read(byte[] b, int o, int n) throws IOException { if (left <= 0) return -1; int k = in.read(b, o, (int) Math.min(n, left)); if (k > 0) left -= k; return k; }
    @Override public int available() throws IOException { return (int) Math.min(left, in.available()); }
  }

  /** Сохранения в файлах: пишем рядом и переименовываем, чтобы разряженный телефон не испортил партию. */
  class Disk {
    File file(String k) { return new File(getFilesDir(), "save-" + k.replaceAll("[^a-z0-9.]", "") + ".json"); }
    @JavascriptInterface public String get(String k) {
      File f = file(k); if (!f.exists()) return "";
      try (FileInputStream in = new FileInputStream(f)) { byte[] b = new byte[(int) f.length()]; int n = 0, r; while (n < b.length && (r = in.read(b, n, b.length - n)) > 0) n += r; return new String(b, 0, n, StandardCharsets.UTF_8); } catch (IOException e) { return ""; }
    }
    @JavascriptInterface public synchronized boolean set(String k, String v) {
      File f = file(k), t = new File(f.getPath() + ".tmp");
      try (FileOutputStream o = new FileOutputStream(t)) { o.write(v.getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); } catch (IOException e) { return false; }
      return t.renameTo(f);
    }
    @JavascriptInterface public void buzz() { web.post(new Runnable() { public void run() { web.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); } }); }
  }

  void immersive() {
    getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
  }
  @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) immersive(); }
  // Таймеры страницы не замораживаем: иначе сохранение не успело бы выполниться. Время игры и музыку останавливает сама страница.
  @Override protected void onPause() { super.onPause(); web.evaluateJavascript("window.appSleep&&appSleep()", null); }
  @Override protected void onResume() { super.onResume(); immersive(); web.evaluateJavascript("window.appWake&&appWake()", null); }
  @Override protected void onStop() { super.onStop(); web.postDelayed(new Runnable() { public void run() { if (!hasWindowFocus()) web.onPause(); } }, 1500); }
  @Override protected void onStart() { super.onStart(); web.onResume(); }
  @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
  @Override protected void onActivityResult(int q, int code, Intent d) { if (q == 1 && picking != null) { picking.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(code, d)); picking = null; } }
  @Override public void onBackPressed() {
    web.evaluateJavascript("window.appBack?appBack():false", new ValueCallback<String>() { public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); } });
  }
}
