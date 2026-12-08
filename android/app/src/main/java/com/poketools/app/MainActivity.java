package com.poketools.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.res.AssetManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * 应用主窗口：全屏 WebView 加载内置资产 www/index.html。
 *
 * 资产经虚拟 https 域（appassets.poketools）由 shouldInterceptRequest 从
 * assets/www/ 提供——不用 file:// 直载：前端数据层（web/src/data/core.ts）
 * 以 fetch() 读取 JSON 分片，file:// 页面的 fetch 被 WebView 拒绝；虚拟域下
 * 页面与分片同源，fetch / localStorage / ES module（严格 MIME）全部原生可用。
 *
 * JS 弹层由 WebChromeClient 以原生对话框落地（前端 confirmBox 等依赖
 * window.confirm/prompt/alert，未设 WebChromeClient 时被 Chromium 直接取消）；
 * 渲染进程崩溃后销毁并重建 WebView；返回键先问前端（见 onBackPressed）。
 *
 * 前端完全离线：无后端探测会自动落入本地数据引擎（api.ts _localMode），
 * 应用不申请任何权限。
 */
public class MainActivity extends Activity {

    /** 虚拟资产域（.poketools 保留 TLD，公网不可解析） */
    private static final String START_URL = "https://" + Assets.HOST + "/index.html";

    private WebView webView;

    /** 当前展示中的 JS 对话框（onDestroy 兜底关闭，避免窗口销毁后仍持窗） */
    private AlertDialog jsDialog;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = createWebView();
        webView.loadUrl(START_URL);
        setContentView(webView);
    }

    /** 构造并配置 WebView（设置 + 资产拦截 + JS 对话框 + 渲染进程回收）；重建时复用同一套配置。 */
    private WebView createWebView() {
        WebView wv = new WebView(this);
        WebSettings settings = wv.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);          // 图鉴进度 / 自定义食谱等 localStorage
        wv.setBackgroundColor(0xFFEEF1F6);            // 与前端 body 底色一致，避免启动白闪
        wv.setOverScrollMode(View.OVER_SCROLL_NEVER);
        wv.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view,
                                                              WebResourceRequest request) {
                return Assets.intercept(getAssets(), request.getUrl());
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // 渲染进程崩溃后被回收的 WebView 不可再用（官方约定只允许摘除+销毁）：
                // 换新实例重载首页（前端无服务端会话，进度全在 localStorage）；返回 true
                // 表示已处理，阻止系统按子进程崩溃直接杀掉宿主。
                if (view != webView) {
                    return true; // 应用只有本页一个 WebView，理论不可达；不处置他人视图
                }
                if (isFinishing() || isDestroyed()) {
                    destroyWebView(view);
                } else {
                    rebuildWebView();
                }
                return true;
            }
        });
        wv.setWebChromeClient(new WebChromeClient() {
            // 前端共用确认框（dialog.tsx confirmBox）与队伍库命名走 window.confirm/prompt/alert，
            // Chromium glue 在未设 WebChromeClient 时对三者一律 cancel()——所有弹层入口静默失效。
            // 三个回调均由 Chromium 保证在主线程调用，AlertDialog 可直接 show。
            @Override
            public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                return showJsAlertDialog(message, result);
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                return showJsConfirmDialog(message, result);
            }

            @Override
            public boolean onJsPrompt(WebView view, String url, String message,
                                      String defaultValue, JsPromptResult result) {
                return showJsPromptDialog(message, defaultValue, result);
            }
        });
        return wv;
    }

    /** JS alert（前端 alert() 失败提示）：仅「确定」。返回 true=已由本壳处理。 */
    private boolean showJsAlertDialog(String message, final JsResult result) {
        if (skipDialog(result)) {
            return true;
        }
        jsDialog = new AlertDialog.Builder(this)
                .setTitle("提示")
                .setMessage(message)
                .setCancelable(false)
                .setPositiveButton("确定", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        result.confirm();
                    }
                })
                .create();
        jsDialog.show();
        return true;
    }

    /** JS confirm（前端确认框 dialog.tsx confirmBox）：确定=true / 取消=false。 */
    private boolean showJsConfirmDialog(String message, final JsResult result) {
        if (skipDialog(result)) {
            return true;
        }
        jsDialog = new AlertDialog.Builder(this)
                .setTitle("确认操作")
                .setMessage(message)
                .setCancelable(false)
                .setPositiveButton("确定", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        result.confirm();
                    }
                })
                .setNegativeButton("取消", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        result.cancel();
                    }
                })
                .create();
        jsDialog.show();
        return true;
    }

    /** JS prompt（前端 window.prompt：队伍库存入命名等）：输入框 + 确定=输入值 / 取消=null。 */
    private boolean showJsPromptDialog(String message, final String defaultValue,
                                       final JsPromptResult result) {
        if (skipDialog(result)) {
            return true;
        }
        final EditText input = new EditText(this);
        input.setText(defaultValue);
        jsDialog = new AlertDialog.Builder(this)
                .setTitle("输入")
                .setMessage(message)
                .setView(input)
                .setCancelable(false)
                .setPositiveButton("确定", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        result.confirm(input.getText().toString());
                    }
                })
                .setNegativeButton("取消", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        result.cancel();
                    }
                })
                .create();
        jsDialog.show();
        return true;
    }

    /** 窗口正在退出/已销毁时不再弹窗，直接按「取消」结算（防止 JS 侧永久挂起）。 */
    private boolean skipDialog(JsResult result) {
        if (isFinishing() || isDestroyed()) {
            result.cancel();
            return true;
        }
        return false;
    }

    /** 渲染进程回收后重建：旧实例销毁，新实例重载首页。 */
    private void rebuildWebView() {
        destroyWebView(webView);
        webView = createWebView();
        setContentView(webView);
        webView.loadUrl(START_URL);
    }

    /** 从视图树摘除并销毁 WebView（onRenderProcessGone 后官方只允许这两步，不得再交互）。 */
    private void destroyWebView(WebView wv) {
        if (wv == null) {
            return;
        }
        ViewGroup parent = (ViewGroup) wv.getParent();
        if (parent != null) {
            parent.removeView(wv);
        }
        wv.destroy();
    }

    /**
     * 返回键：先交给前端（关闭打开中的弹层），前端未处理时 WebView 后退
     * （hash 路由的历史栈天然兼容），都没有则退出应用。
     */
    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(window.__onBackPressed ? window.__onBackPressed() : false)",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if ("true".equals(value) || "\"true\"".equals(value)) {
                            return; // 前端已消费（关闭了弹层）
                        }
                        if (webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            finish();
                        }
                    }
                });
    }

    @Override
    protected void onDestroy() {
        if (jsDialog != null) {
            jsDialog.dismiss();
            jsDialog = null;
        }
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}

/** assets/www/ → 虚拟 https 域的静态资源服务（MIME 严格匹配，模块脚本必需）。 */
final class Assets {

    /** 虚拟资产域（.poketools 保留 TLD，公网不可解析） */
    static final String HOST = "appassets.poketools";

    private Assets() {
    }

    static WebResourceResponse intercept(AssetManager am, Uri url) {
        if (!HOST.equals(url.getHost())) {
            return null; // 非虚拟域交 WebView 默认处理（离线下必然失败，无外链需求）
        }
        String path = url.getPath();
        if (path == null || path.isEmpty() || path.equals("/")) {
            path = "index.html";
        } else {
            path = path.substring(1);
        }
        if (path.contains("..")) {
            return notFound(); // 路径穿越守卫
        }
        try {
            InputStream in = am.open("www/" + path);
            String mime = mimeOf(path);
            return new WebResourceResponse(mime, encodingOf(mime), in);
        } catch (IOException e) {
            return notFound();
        }
    }

    private static String mimeOf(String path) {
        String lower = path.toLowerCase();
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".js")) return "text/javascript";
        if (lower.endsWith(".mjs")) return "text/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".map")) return "application/json";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".webmanifest")) return "application/manifest+json";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".ttf")) return "font/ttf";
        if (lower.endsWith(".otf")) return "font/otf";
        if (lower.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    private static String encodingOf(String mime) {
        return (mime.startsWith("text/") || mime.equals("application/json")
                || mime.equals("image/svg+xml") || mime.equals("application/manifest+json"))
                ? "utf-8" : null;
    }

    private static WebResourceResponse notFound() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                headers, new ByteArrayInputStream(new byte[0]));
    }
}
