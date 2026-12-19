//2026/12/19
/*
@Name：拼多多打卡（自动获取 CK）
@Author：TG@ios929
@Version：1.0.0
[rewrite_local]
^https:\/\/m\.pinduoduo\.net\/ url script-request-header https://raw.githubusercontent.com/Cxs1125/Loon/refs/heads/main/pdddk.js?v=1.0.0
^https:\/\/api\.pinduoduo\.com\/api\/ url script-request-header https://raw.githubusercontent.com/Cxs1125/Loon/refs/heads/main/pdddk.js?v=1.0.0
^https:\/\/mobile\.yangkeduo\.com\/ url script-request-header https://raw.githubusercontent.com/Cxs1125/Loon/refs/heads/main/pdddk.js?v=1.0.0

[task_local]
18 8 * * * https://raw.githubusercontent.com/Cxs1125/Loon/refs/heads/main/pdddk.js?v=1.0.0, tag=拼多多打卡, require-devices=18784FD7C73A, enabled=true

[MITM]
hostname = m.pinduoduo.net, api.pinduoduo.com, mobile.yangkeduo.com
*/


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

const PDD_NAME = "拼多多打卡";
const PDD_STATE_KEY = "pdd_qx_state_v1";
const PDD_API_BASE = "https://m.pinduoduo.net/proxy/api/api";
const PDD_DEFAULT_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Model/iPhone15,3 phh_ios_version/8.35.0 phh_ios_build/202612071710 pversion/0";
const PDD_PAGE_URL = "https://m.pinduoduo.net/tandy_vase.html?__rp_name=xbrand_points_landing&_pdd_fs=1&_pdd_tc=ffffff&_pdd_sbs=1&access_from=home&anchor_module=point_sign_module";

function pddHeader(headers, name) {
    const keys = Object.keys(headers || {});
    const target = String(name).toLowerCase();
    for (let i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === target) return String(headers[keys[i]] || "");
    }
    return "";
}

function pddLoad() {
    try {
        const raw = $prefs.valueForKey(PDD_STATE_KEY);
        const obj = JSON.parse(raw || "{}");
        return obj && typeof obj === "object" ? obj : {};
    } catch (e) {
        return {};
    }
}

function pddSave(state) {
    $prefs.setValueForKey(JSON.stringify(state), PDD_STATE_KEY);
}

function pddNotify(title, body) {
    $notify(PDD_NAME, title, body || "");
}

function pddLog(text) {
    console.log("[拼多多打卡] " + text);
}

function pddError(err) {
    return (err && (err.message || err.error)) || String(err || "未知错误");
}

function pddSleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function pddParseCookie(str) {
    const map = {};
    String(str || "").split(";").forEach(part => {
        const idx = part.indexOf("=");
        if (idx <= 0) return;
        const key = part.slice(0, idx).trim();
        const val = part.slice(idx + 1).trim();
        if (key) map[key] = val;
    });
    return map;
}

function pddCookieLine(map) {
    return Object.keys(map || {}).filter(k => map[k] !== undefined && map[k] !== "").map(k => k + "=" + map[k]).join("; ");
}

function pddMergeCookies(dst, src) {
    let changed = false;
    Object.keys(src || {}).forEach(key => {
        const val = String(src[key] === undefined ? "" : src[key]);
        if (!val) return;
        if (String(dst[key] === undefined ? "" : dst[key]) !== val) {
            dst[key] = val;
            changed = true;
        }
    });
    return changed;
}

function pddNum(val, fallback) {
    const n = Number(val);
    return isFinite(n) ? n : fallback;
}

function pddCaptureRequest(req) {
    const url = String((req && req.url) || "");
    const headers = (req && req.headers) || {};
    const st = pddLoad();
    const isApiHost = /^https?:\/\/api\.pinduoduo\.com\//i.test(url);
    const bucketName = isApiHost ? "apiCookies" : "cookies";
    if (!st[bucketName] || typeof st[bucketName] !== "object") st[bucketName] = {};

    let dirty = false;
    const oldToken = st.token || "";

    const cookieMap = pddParseCookie(pddHeader(headers, "cookie"));
    if (Object.keys(cookieMap).length && pddMergeCookies(st[bucketName], cookieMap)) dirty = true;

    const hdrToken = pddHeader(headers, "accesstoken").trim();
    const web = st.cookies || {};

    if (hdrToken) {
        if (hdrToken !== oldToken) {
            st.token = hdrToken;
            st.cookies = st.cookies || {};
            st.cookies.PDDAccessToken = hdrToken;
            dirty = true;
        }
    } else if (!oldToken && web.PDDAccessToken) {
        st.token = web.PDDAccessToken;
        dirty = true;
    }

    const uidMatch = url.match(/[?&]pdduid=(\d+)/);
    const uidCandidate = (uidMatch && uidMatch[1] !== "0" ? uidMatch[1] : "") || (web.pdd_user_id && web.pdd_user_id !== "0" ? web.pdd_user_id : "");
    if (uidCandidate && uidCandidate !== "0" && uidCandidate !== st.uid) {
        st.uid = uidCandidate;
        dirty = true;
    }
    if (web.pdd_user_uin && web.pdd_user_uin !== st.uin) {
        st.uin = web.pdd_user_uin;
        dirty = true;
    }

    const anti = pddHeader(headers, "anti-token").trim();
    if (anti && anti.length >= 20 && anti !== st.antiToken) {
        st.antiToken = anti;
        dirty = true;
    }

    const ua = pddHeader(headers, "user-agent").trim();
    if (ua && !isApiHost && /iPhone|iPad|Android/i.test(ua) && ua !== st.ua) {
        st.ua = ua;
        dirty = true;
    }

    const referer = pddHeader(headers, "referer").trim();
    if (referer && /xbrand_points_landing|tandy_vase/i.test(referer) && referer !== st.pageUrl) {
        st.pageUrl = referer;
        dirty = true;
    }

    const tokenChanged = !!(st.token && st.token !== oldToken);
    if (dirty) {
        st.updatedAt = Date.now();
        pddSave(st);
        if (tokenChanged) {
            pddLog("CK 已" + (oldToken ? "更新" : "获取") + "，Cookie 项数=" + Object.keys(st.cookies || {}).length + "，anti-token=" + (st.antiToken ? "有" : "无"));
            if (!oldToken) {
                pddNotify("CK 获取成功", "登录凭证已自动保存，每日自动打卡");
            } else {
                pddNotify("CK 已更新", "已捕获新的登录凭证");
            }
        }
    }
}

function pddBuildCookie(st) {
    const map = Object.assign({}, st.cookies || {});
    if (st.token) map.PDDAccessToken = st.token;
    if (st.uid) map.pdd_user_id = st.uid;
    if (st.uin) map.pdd_user_uin = st.uin;
    return pddCookieLine(map);
}

function pddPost(st, path, payload) {
    const url = PDD_API_BASE + path + (path.indexOf("?") >= 0 ? "&" : "?") + "pdduid=" + encodeURIComponent(st.uid || "0");
    const headers = {
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "zh-CN,zh-Hans;q=0.9",
        "Content-Type": "application/json;charset=UTF-8",
        "Origin": "https://m.pinduoduo.net",
        "Referer": st.pageUrl || PDD_PAGE_URL,
        "User-Agent": st.ua || PDD_DEFAULT_UA,
        "Cookie": pddBuildCookie(st),
        "p-mode": "1"
    };
    if (st.antiToken) headers["anti-token"] = st.antiToken;
    const opts = {
        url: url,
        method: "POST",
        headers: headers,
        body: JSON.stringify(payload || {})
    };
    return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            reject(new Error("请求超时"));
        }, 20000);
        $task.fetch(opts).then(res => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            let json = null;
            try { json = JSON.parse((res && res.body) || ""); } catch (e) { json = null; }
            resolve({ status: res && res.statusCode, json: json, body: (res && res.body) || "" });
        }, err => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(new Error(pddError(err)));
        });
    });
}

function pddRespCode(json) {
    if (!json || typeof json !== "object") return null;
    if (json.error_code !== undefined && json.error_code !== null) return pddNum(json.error_code, null);
    if (json.errorCode !== undefined && json.errorCode !== null) return pddNum(json.errorCode, null);
    return null;
}

function pddRespMsg(json) {
    if (!json || typeof json !== "object") return "";
    return String(json.error_msg || json.errorMsg || json.message || json.toast || "");
}

function pddIsAuthFail(json) {
    const code = pddRespCode(json);
    return code === 40001 || code === 40003 || code === 43058;
}

function pddIsRisk(json) {
    const code = pddRespCode(json);
    const msg = pddRespMsg(json);
    return code === 54001 || code === 54002 || code === 54003 || code === 43042 || code === 10018 || /风控|验证|拦截|频繁|异常|anti/i.test(msg);
}

function pddAnalyzeIndex(json) {
    const root = (json && (json.result || json.data)) || {};
    const signIn = root.signIn || root.sign_in || {};
    const rawList = signIn.sevenSignItemList || signIn.seven_sign_item_list || [];
    const list = Array.isArray(rawList) ? rawList : [];
    const btn = signIn.signBtnStatus !== undefined ? pddNum(signIn.signBtnStatus, -1) : pddNum(signIn.sign_btn_status, -1);
    let today = null;
    for (let i = 0; i < list.length; i++) {
        const it = list[i];
        if (it && (it.todayItem === true || it.today_item === true)) { today = it; break; }
    }
    if (!today) {
        for (let i = 0; i < list.length; i++) {
            const it = list[i];
            if (it && (pddNum(it.status, -1) === 0 || pddNum(it.status, -1) === 3)) { today = it; break; }
        }
    }
    const status = today ? pddNum(today.status, -1) : -1;
    const isDraw = !!(today && (today.isDraw === true || today.is_draw === true));
    let state = "unknown";
    if (isDraw) state = "draw";
    else if (today && status === 0) state = "can";
    else if (today && (status === 1 || status === 3)) state = "signed";
    else if (!today && btn === 0) state = "can";
    else if (!today && btn > 0) state = "signed";
    else if (status === 4) state = "notSign";
    const daysRaw = signIn.signInStatus !== undefined ? signIn.signInStatus : signIn.sign_in_status;
    const days = daysRaw !== undefined && daysRaw !== null && daysRaw !== "" && isFinite(Number(daysRaw)) ? Number(daysRaw) : null;
    const pointRaw = root.point !== undefined ? root.point : root.userPoint;
    const point = pointRaw !== undefined && pointRaw !== null && pointRaw !== "" && isFinite(Number(pointRaw)) ? Number(pointRaw) : null;
    return {
        state: state,
        status: status,
        btn: btn,
        isDraw: isDraw,
        days: days,
        point: point,
        hasSignModule: !!(root.signIn || root.sign_in)
    };
}

function pddSummary(info) {
    const parts = [];
    if (info && info.point !== null && info.point !== undefined) parts.push("积分：" + info.point);
    if (info && info.days !== null && info.days !== undefined) parts.push("连续打卡：" + info.days + " 天");
    return parts.join("\n");
}

async function pddCron() {
    const st = pddLoad();
    if (!st.token && !st.uid) {
        pddNotify("未获取到 CK", "请先打开拼多多 → 百亿补贴会员页（打卡页）一次，自动获取登录凭证");
        return;
    }
    if (!st.token || !st.uid) {
        pddNotify("CK 不完整", "缺少 " + (!st.token ? "PDDAccessToken" : "pdd_user_id") + "，请打开拼多多百亿补贴会员页一次");
        return;
    }
    pddLog("开始：uid=" + st.uid + "，token 长度=" + st.token.length);

    let indexRes;
    try {
        indexRes = await pddPost(st, "/brand-burberry/bybt_point/index", { access_from: "home", isPostRisk: true });
    } catch (e) {
        pddNotify("打卡失败", "网络请求失败：" + pddError(e));
        return;
    }
    pddLog("index HTTP=" + indexRes.status + " body=" + String(indexRes.body || "").slice(0, 200));

    if (pddIsAuthFail(indexRes.json)) {
        pddNotify("拼多多 CK 已失效", "请打开拼多多 App 或百亿补贴会员打卡页一次，自动捕获新的 CK");
        return;
    }
    if (!indexRes.json || indexRes.json.success === false) {
        const msg = pddRespMsg(indexRes.json) || ("HTTP " + indexRes.status);
        const code = pddRespCode(indexRes.json);
        pddNotify(pddIsRisk(indexRes.json) ? "打卡被风控" : "打卡失败", (code !== null ? "错误码：" + code + "\n" : "") + msg);
        return;
    }

    const before = pddAnalyzeIndex(indexRes.json);
    pddLog("状态=" + before.state + "，btn=" + before.btn + "，今日status=" + before.status + "，积分=" + before.point + "，连续=" + before.days);

    if (before.state === "signed") {
        pddNotify("今日已打卡", pddSummary(before) || "明日可继续打卡");
        st.lastRunDate = pddToday();
        st.lastResult = "signed";
        pddSave(st);
        return;
    }
    if (before.state === "draw") {
        pddNotify("今日为打卡抽奖日", "已跳过，不自动抽奖" + (pddSummary(before) ? "\n" + pddSummary(before) : ""));
        st.lastRunDate = pddToday();
        st.lastResult = "draw";
        pddSave(st);
        return;
    }
    if (before.state !== "can") {
        pddNotify("今日暂不可打卡", (before.hasSignModule ? "未找到可打卡状态" : "页面未返回打卡模块") + (pddSummary(before) ? "\n" + pddSummary(before) : ""));
        st.lastRunDate = pddToday();
        st.lastResult = "unknown";
        pddSave(st);
        return;
    }

    let signRes;
    try {
        signRes = await pddPost(st, "/brand-burberry/bybt_point/manual_sign", { is_draw: false, isPostRisk: true });
    } catch (e) {
        pddNotify("打卡失败", "签到请求失败：" + pddError(e));
        return;
    }
    pddLog("manual_sign HTTP=" + signRes.status + " body=" + String(signRes.body || "").slice(0, 200));

    if (pddIsAuthFail(signRes.json)) {
        pddNotify("拼多多 CK 已失效", "请打开拼多多 App 或百亿补贴会员打卡页一次，自动捕获新的 CK");
        return;
    }
    if (!signRes.json || signRes.json.success === false) {
        const msg = pddRespMsg(signRes.json) || ("HTTP " + signRes.status);
        const code = pddRespCode(signRes.json);
        if (/已打卡|已签到|已签|重复/.test(msg)) {
            pddNotify("今日已打卡", (pddSummary(before) ? pddSummary(before) + "\n" : "") + msg);
            return;
        }
        pddNotify(pddIsRisk(signRes.json) ? "打卡被风控" : "打卡失败", (code !== null ? "错误码：" + code + "\n" : "") + msg);
        return;
    }

    const signResult = (signRes.json && (signRes.json.result || {})) || {};
    const toast = String(signResult.toast || signRes.json.toast || "").trim();

    await pddSleep(1000);
    let after = before;
    try {
        const again = await pddPost(st, "/brand-burberry/bybt_point/index", { access_from: "home", isPostRisk: true });
        if (again.json && again.json.success !== false && !pddIsAuthFail(again.json)) after = pddAnalyzeIndex(again.json);
    } catch (e) {
        pddLog("复查失败：" + pddError(e));
    }

    const lines = [];
    if (toast) lines.push(toast);
    if (after.point !== null && before.point !== null && after.point !== before.point) {
        lines.push("积分：" + before.point + " → " + after.point + "（+" + (after.point - before.point) + "）");
    } else if (after.point !== null) {
        lines.push("积分：" + after.point);
    }
    if (after.days !== null && after.days !== undefined) lines.push("连续打卡：" + after.days + " 天");
    pddNotify("拼多多打卡成功", lines.join("\n") || "打卡完成");

    st.lastRunDate = pddToday();
    st.lastResult = "signed";
    pddSave(st);
}

function pddToday() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

const pddIsRequest = typeof $request !== "undefined" && $request !== null;

if (pddIsRequest) {
    try {
        pddCaptureRequest($request);
    } catch (e) {
        pddLog("hook 异常：" + pddError(e));
    }
    $done({});
} else {
    pddCron().catch(e => {
        pddLog("cron 异常：" + pddError(e));
        pddNotify("打卡异常", pddError(e));
    }).then(() => {
        if (typeof $done === "function") $done({});
    });
}
