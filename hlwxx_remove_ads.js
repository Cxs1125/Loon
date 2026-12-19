
/* LOON_SHIM */
/* ==== Loon 兼容层 (QX → Loon) =========================================
 * Loon 只提供 $persistentStore / $notification / $httpClient / $done；
 * QX 脚本里常见的这几种写法在这里补齐，使同一份脚本在 QX 与 Loon 都能跑：
 *
 *   1) $prefs.valueForKey / setValueForKey / removeValueForKey
 *   2) $notify(title, subtitle, content, [attach])   → $notification.post
 *   3) $task.fetch({url, method, headers, body, opts})
 *        → Promise<{ statusCode, status, headers, body }>
 *   4) $request.bodyBytes / $response.bodyBytes
 *        QX 是 ArrayBuffer 视图；Loon 在 binary-body-mode=true 时 body 是 Uint8Array
 *        这里补一个同名的 bodyBytes getter（返回 ArrayBuffer），脚本不用改。
 *   5) $done({ bodyBytes })  /  $done({ body })
 *        QX 接受 bodyBytes:ArrayBuffer；Loon 的 http-response 用 body:Uint8Array|String
 *        这里包一层 $done，自动把 bodyBytes 折算成 body（Uint8Array）。
 *
 * 只在 Loon 环境 (typeof $loon !== "undefined") 生效；QX / Surge / Node 下原样执行。
 * ========================================================================== */
(function () {
  if (typeof $loon === "undefined") return;

  // --- 0. cron 触发时 $request / $response 未声明，引用会 ReferenceError，先兜底 ---
  try { if (typeof $request === "undefined") $request = undefined; } catch (e) {}
  try { if (typeof $response === "undefined") $response = undefined; } catch (e) {}

  // --- 1. $prefs ---
  if (typeof $prefs === "undefined") {
    var prefs = {
      valueForKey: function (key) { return $persistentStore.read(key); },
      setValueForKey: function (value, key) { return $persistentStore.write(String(value), key); },
      removeValueForKey: function (key) { return $persistentStore.write("", key); }
    };
    var g = typeof globalThis !== "undefined" ? globalThis : (typeof self !== "undefined" ? self : this);
    if (g) g.$prefs = prefs;
  }

  // --- 2. $notify ---
  if (typeof $notify === "undefined" && typeof $notification !== "undefined" && $notification.post) {
    var notifyFn = function (title, subtitle, content, attach) {
      var extras = null;
      if (attach && typeof attach === "object") {
        extras = {};
        if (attach["media-url"]) extras.mediaUrl = attach["media-url"];
        if (attach.mediaUrl) extras.mediaUrl = attach.mediaUrl;
        if (attach["open-url"]) extras.openUrl = attach["open-url"];
        if (attach.openUrl) extras.openUrl = attach.openUrl;
        if (!extras.mediaUrl && !extras.openUrl) extras = attach;
      }
      try {
        $notification.post(String(title || ""), String(subtitle || ""), String(content || ""), extras || undefined);
      } catch (e) {
        try { $notification.post(String(title || ""), String(subtitle || ""), String(content || "")); } catch (_) {}
      }
    };
    var g2 = typeof globalThis !== "undefined" ? globalThis : (typeof self !== "undefined" ? self : this);
    if (g2) g2.$notify = notifyFn;
  }

  // --- 3. $task.fetch ---
  if (typeof $task === "undefined") {
    var toLoonParams = function (opts) {
      var p = { url: opts.url };
      if (opts.method) p.method = String(opts.method).toUpperCase();
      if (opts.headers) p.headers = opts.headers;
      if (opts.body !== undefined && opts.body !== null) p.body = opts.body;
      if (opts.timeout) p.timeout = opts.timeout;
      if (opts.opts) {
        if (opts.opts.redirection === false) p["auto-redirect"] = false;
        if (opts.opts["auto-cookie"] === false) p["auto-cookie"] = false;
      }
      return p;
    };
    var loonFetch = function (opts) {
      return new Promise(function (resolve, reject) {
        var params = toLoonParams(opts || {});
        var method = (params.method || "GET").toLowerCase();
        var fn = $httpClient[method] || $httpClient.get;
        fn(params, function (err, resp, data) {
          if (err) {
            var msg = typeof err === "string" ? err : (err && (err.error || err.message)) || String(err);
            var e = new Error(msg);
            e.error = msg;
            e.message = msg;
            reject(e);
            return;
          }
          var status = resp && (resp.status || resp.statusCode);
          resolve({
            statusCode: status,
            status: status,
            headers: (resp && resp.headers) || {},
            body: data === undefined || data === null ? "" : (typeof data === "string" ? data : String(data))
          });
        });
      });
    };
    var taskShim = {
      fetch: loonFetch,
      notify: function (title, subtitle, content, attach) {
        if (typeof $notify === "function") $notify(title, subtitle, content, attach);
        else if (typeof $notification !== "undefined" && $notification.post) $notification.post(String(title || ""), String(subtitle || ""), String(content || ""));
      }
    };
    var g3 = typeof globalThis !== "undefined" ? globalThis : (typeof self !== "undefined" ? self : this);
    if (g3) g3.$task = taskShim;
  }

  // --- 4. bodyBytes 视图 (QX 专有) → Loon 的 body (String | Uint8Array) ---
  var strToU8 = function (s) {
    try {
      if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(s);
    } catch (e) {}
    var u = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255;
    return u;
  };
  var toU8View = function (x) {
    if (!x) return null;
    var tag = Object.prototype.toString.call(x);
    if (tag === "[object Uint8Array]") return x;
    if (tag === "[object ArrayBuffer]") return new Uint8Array(x);
    if (ArrayBuffer.isView(x)) return new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
    if (typeof x === "string") return strToU8(x);
    return null;
  };
  var attachBodyBytes = function (obj) {
    if (!obj || typeof obj !== "object") return;
    if (obj.__bodyBytesAttached) return;
    try {
      Object.defineProperty(obj, "bodyBytes", {
        configurable: true,
        enumerable: false,
        get: function () {
          var u = toU8View(obj.body);
          if (!u) return undefined;
          return u.byteOffset === 0 && u.byteLength === u.buffer.byteLength
            ? u.buffer
            : u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
        }
      });
      // Loon 的 $response 只有 .status，QX 脚本常读 .statusCode → 补个别名
      if (!("statusCode" in obj)) {
        Object.defineProperty(obj, "statusCode", {
          configurable: true, enumerable: false,
          get: function () { return obj.status; }
        });
      }
      Object.defineProperty(obj, "__bodyBytesAttached", { value: true, enumerable: false });
    } catch (e) {}
  };
  // 同一份脚本里 $request/$response 在运行期被引擎赋值 (可能晚于 shim 执行)，
  // 所以用 getter 包装全局访问：初次读取时再挂 bodyBytes。
  var wrapGlobal = function (name) {
    var val;
    try { val = globalThis[name]; } catch (e) { val = undefined; }
    try {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get: function () { return val; },
        set: function (v) { val = v; attachBodyBytes(v); }
      });
    } catch (e) {}
  };
  if (typeof globalThis !== "undefined") {
    wrapGlobal("$request");
    wrapGlobal("$response");
    if (globalThis.$request) attachBodyBytes(globalThis.$request);
    if (globalThis.$response) attachBodyBytes(globalThis.$response);
  }

  // --- 5. $done 包装: {bodyBytes: ArrayBuffer/View} → {body: Uint8Array} ---
  if (typeof $done === "function" && !$done.__loonWrapped) {
    var origDone = $done;
    var wrappedDone = function (arg) {
      if (arg && typeof arg === "object" && (arg.bodyBytes !== undefined) && arg.body === undefined) {
        var u = toU8View(arg.bodyBytes);
        var out = {};
        for (var k in arg) if (Object.prototype.hasOwnProperty.call(arg, k) && k !== "bodyBytes") out[k] = arg[k];
        if (u) out.body = u;
        return origDone(out);
      }
      return origDone(arg);
    };
    wrappedDone.__loonWrapped = true;
    try {
      var g4 = typeof globalThis !== "undefined" ? globalThis : this;
      g4.$done = wrappedDone;
    } catch (e) {}
  }
})();
/* ==== LOON 兼容层结束 ================================================== */

var qx97_body = $response.body;

if (!qx97_body || !/(?:<!doctype|<html)/i.test(qx97_body)) {
  $done({});
} else {
  try {
    var qx97_clear_player_ads = function (match, prefix, quote, raw) {
      try {
        var cfg = JSON.parse(raw);
        var changed = false;
        if (cfg && Array.isArray(cfg.pre_ads)) {
          cfg.pre_ads = [];
          changed = true;
        }
        if (cfg && Array.isArray(cfg.post_ads)) {
          cfg.post_ads = [];
          changed = true;
        }
        if (cfg && (Object.prototype.hasOwnProperty.call(cfg, 'ads_jump_time') || changed)) {
          cfg.ads_jump_time = -1;
          changed = true;
        }
        return changed ? prefix + quote + JSON.stringify(cfg) + quote : match;
      } catch (e) {
        return match;
      }
    };

    qx97_body = qx97_body.replace(/(\bdata-config\s*=\s*)(['"])([\s\S]*?)\2/gi, qx97_clear_player_ads);

    var qx97_css = '<style id="qx97-adblock">'
      + '.adspop,.xqbj-component-adfloat,#adFloat,.horizontal-banner,.article-ads-btn,.article-bottom-apps,.ads-title,article.no-mask,article.post-card-ads,.post-card-ads,.bottom-ads,.message-ad-item,'
      + 'script[src*="adfloat.js"],script[src*="bottom_ad_poll"],script[src*="googletagmanager"],script[src*="google-analytics"],'
      + 'iframe[src*="yandex"],iframe[src*="googletagmanager"],iframe[src*="google-analytics"]'
      + '{display:none!important;width:0!important;height:0!important;max-height:0!important;min-height:0!important;overflow:hidden!important;opacity:0!important;pointer-events:none!important}'
      + '</style>';

    var qx97_js = '<script id="qx97-adblock-js">'
      + '!function(){'
      + 'function qx97_clean(){'
      + 'var s=['
      + '".adspop",".xqbj-component-adfloat","#adFloat",".horizontal-banner",".article-ads-btn",".article-bottom-apps",".ads-title",'
      + '"article.no-mask","article.post-card-ads",".post-card-ads",".bottom-ads",".message-ad-item",'
      + '"[class*=adfloat]","[id*=adFloat]","[data-ad-type]","[data-ad_type]","[data-ad-id]","[data-ad_id]"'
      + '];'
      + 's.forEach(function(x){document.querySelectorAll(x).forEach(function(e){e.remove()})});'
      + 'document.querySelectorAll("script,link,iframe").forEach(function(e){'
      + 'var u=(e.src||e.href||"").toLowerCase();'
      + 'if(/adfloat|bottom_ad_poll|popup-feed|googletagmanager|google-analytics|mc\\.yandex|cloudflareinsights|zyudkkup|shuifeng|cghhqca/.test(u))e.remove()'
      + '});'
      + 'document.querySelectorAll("a.tjtagmanager").forEach(function(e){'
      + 'var p=e.closest(".horizontal-banner,.article-ads-btn,.article-bottom-apps,.ads-title,article,.bottom-ads,.message-ad-item");'
      + 'if(p)p.remove();else e.remove()'
      + '});'
      + 'try{window.dataLayer=[];window.tjDataLayer=[];window.gtag=function(){};window.ym=function(){};window.tjtag=function(){}}catch(e){}'
      + '}'
      + 'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",qx97_clean);else qx97_clean();'
      + 'setTimeout(qx97_clean,500);setTimeout(qx97_clean,1500);setTimeout(qx97_clean,4000);setTimeout(qx97_clean,8000)'
      + '}();<\/script>';

    qx97_body = qx97_body.replace(/<script[^>]+(?:adfloat\.js|bottom_ad_poll|googletagmanager|google-analytics|mc\.yandex|cloudflareinsights|tjtag)[^>]*>[\s\S]*?<\/script>/gi, '');
    qx97_body = qx97_body.replace(/<link[^>]+(?:AiSuite|im\.css|googletagmanager|google-analytics)[^>]*>/gi, '');
    qx97_body = qx97_body.replace(/<iframe[^>]+(?:yandex|googletagmanager|google-analytics)[^>]*>[\s\S]*?<\/iframe>/gi, '');
    qx97_body = qx97_body.replace(/<article\b[^>]*class=["'][^"']*\bno-mask\b[^"']*["'][^>]*>[\s\S]*?<\/article>/gi, '');
    qx97_body = qx97_body.replace(/<div\b[^>]*class=["'][^"']*\bhorizontal-banner\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, '');
    qx97_body = qx97_body.replace(/<div\b[^>]*class=["'][^"']*\barticle-ads-btn\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, '');
    qx97_body = qx97_body.replace(/<div\b[^>]*class=["'][^"']*\barticle-bottom-apps\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, '');
    qx97_body = qx97_body.replace(/<div\b[^>]*class=["'][^"']*\bads-title\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, '');
    qx97_body = qx97_body.replace(/<div\b[^>]*class=["'][^"']*\bbottom-ads\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, '');
    qx97_body = qx97_body.replace(/<div\b[^>]*class=["'][^"']*\badspop\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, '');
    qx97_body = qx97_body.replace(/<script[^>]*id=["']qx97-adblock(?:-js)?["'][^>]*>[\s\S]*?<\/script>/gi, '');
    qx97_body = qx97_body.replace(/<\/head>/i, qx97_css + '</head>');
    qx97_body = qx97_body.replace(/<\/body>/i, qx97_js + '</body>');
    $done({ body: qx97_body });
  } catch (e) {
    $done({});
  }
}
