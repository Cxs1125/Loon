//2026/12/17  00:11
/*
@Name：芜优停车签到与积分任务（自动获取 CK）
@Author：TG@ios929
[rewrite_local]
^https:\/\/parking\.whcsbc\.com\/app\/api\/objs\/ url script-request-header https://raw.githubusercontent.com/Cxs1125/Loon/refs/heads/main/wytc.js
^https:\/\/parking\.whcsbc\.com\/app\/api\/objs\/.*(?:[Ll]ogin|thirdLogin).* url script-response-body https://raw.githubusercontent.com/Cxs1125/Loon/refs/heads/main/wytc.js

[task_local]
5 9 * * * https://raw.githubusercontent.com/Cxs1125/Loon/refs/heads/main/wytc.js, tag=芜优停车签到与积分任务, require-devices=18784FD7C73A, enabled=true

[MITM]
hostname = parking.whcsbc.com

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

const WYTC_NAME = "芜优停车";
const WYTC_STATE_KEY = "wytc_qx_state_v1";
const WYTC_BASE = "https://parking.whcsbc.com";
const WYTC_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x1800512c) NetType/WIFI Language/zh_CN";
const WYTC_REFERER = "https://servicewechat.com/wxf5fd3fbd756d622e/179/page-frame.html";
const WYTC_NAV_TASKS = { park_search_navigation: 1, charge_search_navigation: 1 };

function wytcHeader(headers, name) {
    const keys = Object.keys(headers || {});
    for (let i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === String(name).toLowerCase()) return String(headers[keys[i]] || "");
    }
    return "";
}

function wytcLoad() {
    try { return JSON.parse($prefs.valueForKey(WYTC_STATE_KEY) || "{}") || {}; } catch (e) { return {}; }
}

function wytcSave(state) {
    $prefs.setValueForKey(JSON.stringify(state), WYTC_STATE_KEY);
}

function wytcNotify(title, body) {
    $notify(WYTC_NAME, title, body || "");
}

function wytcLog(text) {
    console.log("[芜优停车] " + text);
}

function wytcError(err) {
    return (err && (err.message || err.error)) || String(err || "未知错误");
}

function wytcSleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function wytcApplyToken(token, userCode, source) {
    token = String(token || "").trim();
    if (!/^[0-9A-Za-z_-]{16,80}$/.test(token)) return false;
    const st = wytcLoad();
    const first = !st.token;
    let changed = false;
    if (st.token !== token) {
        st.token = token;
        changed = true;
    }
    if (userCode && st.userCode !== String(userCode)) {
        st.userCode = String(userCode);
        changed = true;
    }
    if (!changed) return false;
    st.updatedAt = Date.now();
    wytcSave(st);
    wytcLog("CK 已" + (first ? "获取" : "更新") + "（" + source + "）");
    if (first) wytcNotify("CK 获取成功", "登录凭证已自动保存，每日自动签到并进行积分任务");
    return true;
}

function wytcCaptureRequest(req) {
    const headers = (req && req.headers) || {};
    let token = wytcHeader(headers, "x-token").trim();
    let userCode = "";
    if (!token) {
        const cookie = wytcHeader(headers, "cookie");
        const m = cookie.match(/(?:^|;\s*)nervsid=([^;]+)/);
        if (m) token = decodeURIComponent(m[1]).trim();
    }
    if (req && req.url) {
        const um = String(req.url).match(/[?&]userCode=([^&]+)/);
        if (um) {
            try {
                const u = JSON.parse(decodeURIComponent(um[1]));
                if (u && u.userToken && !token) token = String(u.userToken).trim();
                if (u && u.userCode) userCode = String(u.userCode);
            } catch (e) {}
        }
    }
    wytcApplyToken(token, userCode, "请求");
}

function wytcCaptureResponse(resp) {
    const body = resp && resp.body;
    if (!body || typeof body !== "string") return;
    let json = null;
    try { json = JSON.parse(body); } catch (e) { return; }
    const data = json && json.data;
    if (data && data.userToken) {
        wytcApplyToken(data.userToken, data.userCode ? String(data.userCode) : "", "登录响应");
    }
}

function wytcFetch(method, path, payload, token) {
    const headers = {
        "Accept": "*/*",
        "Content-Type": "application/json",
        "X-Token": token,
        "cookie": "nervsid=" + token,
        "Referer": WYTC_REFERER,
        "User-Agent": WYTC_UA,
        "organize": "[object Null]",
        "thToken": ""
    };
    const opts = { url: WYTC_BASE + path, method: method, headers: headers };
    if (payload !== null && payload !== undefined) opts.body = JSON.stringify(payload);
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
            resolve(res);
        }, err => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(new Error(wytcError(err)));
        });
    });
}

function wytcIsOk(json) {
    return !!(json && (json.success === true || String(json.code) === "200"));
}

async function wytcApi(method, path, payload, token) {
    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const res = await wytcFetch(method, path, payload, token);
            const text = res && res.body ? String(res.body) : "";
            let json = null;
            try { json = JSON.parse(text); } catch (e) {}
            const status = Number(res && res.statusCode) || 0;
            const authCode = json ? String(json.code || "") : "";
            if (status === 401 || status === 403 || (json && (/NeedLogin|LoginInvalid|AccountDisable/.test(authCode) || json.errType === "AuthorizationError"))) {
                const err = new Error((json && json.msg) || "需要登录");
                err.needLogin = true;
                throw err;
            }
            if (json) return { status: status, json: json };
            if (status === 200 && !text) return { status: status, json: {} };
            throw new Error("返回内容异常（HTTP " + status + "）");
        } catch (e) {
            if (e && e.needLogin) throw e;
            lastErr = e;
            if (attempt < 2) await wytcSleep(1200 + attempt * 800);
        }
    }
    throw lastErr;
}

async function wytcTask() {
    const state = wytcLoad();
    const token = String(state.token || "");
    if (!token) {
        wytcNotify("尚未获取 CK", "请打开芜优停车小程序并进入一次，Loon 会自动捕获登录凭证");
        return;
    }

    const me = await wytcApi("GET", "/app/api/objs/CurrentUser", null, token);
    if (!wytcIsOk(me.json)) throw new Error(me.json.msg || "登录状态校验失败");
    const accountName = String((me.json.data || {}).accountName || "");
    if (accountName && accountName !== state.accountName) {
        state.accountName = accountName;
        wytcSave(state);
    }

    const lines = [];
    let progress = 0;
    let pointsBefore = null;
    let pointsAfter = null;

    try {
        const pd = await wytcApi("GET", "/app/api/objs/user_point/detail", null, token);
        if (wytcIsOk(pd.json)) pointsBefore = Number((pd.json.data || {}).point);
    } catch (e) {
        if (e && e.needLogin) throw e;
    }

    const listRes = await wytcApi("GET", "/app/api/objs/user_task/user_task_list", null, token);
    if (!wytcIsOk(listRes.json)) throw new Error(listRes.json.msg || "任务列表获取失败");
    let tasks = Array.isArray(listRes.json.data) ? listRes.json.data : [];

    const signTask = tasks.find(t => t && t.taskKey === "sign_in");
    if (!signTask || Number(signTask.taskStatus) !== 3) {
        try {
            const r = await wytcApi("GET", "/app/api/objs/user_task/sign_in", null, token);
            if (wytcIsOk(r.json)) {
                const p = Number((r.json.data || {}).point) || 0;
                lines.push("签到：成功" + (p > 0 ? " +" + p + " 积分" : ""));
                progress++;
            } else if (/已签到/.test(String(r.json.msg || ""))) {
                lines.push("签到：今日已签到");
            } else {
                lines.push("签到：失败（" + (r.json.msg || r.json.code || "未知") + "）");
            }
        } catch (e) {
            if (e && e.needLogin) throw e;
            lines.push("签到：失败（" + wytcError(e) + "）");
        }
    } else {
        lines.push("签到：今日已签到");
    }

    const tried = {};
    const manual = [];
    for (let pass = 0; pass < 4; pass++) {
        const tr = await wytcApi("GET", "/app/api/objs/user_task/user_task_list", null, token);
        if (!wytcIsOk(tr.json)) break;
        tasks = Array.isArray(tr.json.data) ? tr.json.data : [];
        let did = false;
        for (let i = 0; i < tasks.length; i++) {
            const t = tasks[i];
            if (!t || !t.taskKey || t.taskKey === "sign_in") continue;
            if (t.taskStatus === undefined || t.taskStatus === null) continue;
            const st = Number(t.taskStatus);
            const name = t.taskName || t.taskKey;
            const mark = t.taskKey + ":" + st;
            if (tried[mark]) continue;

            if (st === 0) {
                tried[mark] = 1;
                try {
                    const r = await wytcApi("POST", "/app/api/objs/user_task/receive_task", { taskKey: t.taskKey }, token);
                    if (wytcIsOk(r.json)) {
                        wytcLog("领取任务：" + name);
                        did = true;
                    } else {
                        lines.push(name + "：领取任务失败（" + (r.json.msg || r.json.code || "未知") + "）");
                    }
                } catch (e) {
                    if (e && e.needLogin) throw e;
                    lines.push(name + "：领取任务失败（" + wytcError(e) + "）");
                }
            } else if (st === 2) {
                tried[mark] = 1;
                try {
                    const r = await wytcApi("POST", "/app/api/objs/user_task/receive_task_reward", { taskKey: t.taskKey }, token);
                    if (wytcIsOk(r.json)) {
                        const p = Number((r.json.data || {}).point) || 0;
                        lines.push(name + "：领取成功" + (p > 0 ? " +" + p + " 积分" : ""));
                        progress++;
                        did = true;
                    } else {
                        lines.push(name + "：领取失败（" + (r.json.msg || r.json.code || "未知") + "）");
                    }
                } catch (e) {
                    if (e && e.needLogin) throw e;
                    lines.push(name + "：领取失败（" + wytcError(e) + "）");
                }
            } else if (st === 1) {
                if (WYTC_NAV_TASKS[t.taskKey]) {
                    tried[mark] = 1;
                    try {
                        const signVal = Number(t.createAt) || Math.floor(Date.now() / 1000);
                        const n = await wytcApi("POST", "/app/api/objs/user_task/everyday_task_notify", { taskKey: t.taskKey, sign: signVal }, token);
                        if (!wytcIsOk(n.json)) {
                            lines.push(name + "：任务上报失败（" + (n.json.msg || n.json.code || "未知") + "）");
                            continue;
                        }
                        await wytcSleep(2500);
                        const r = await wytcApi("POST", "/app/api/objs/user_task/receive_task_reward", { taskKey: t.taskKey }, token);
                        if (wytcIsOk(r.json)) {
                            const p = Number((r.json.data || {}).point) || 0;
                            lines.push(name + "：完成" + (p > 0 ? " +" + p + " 积分" : ""));
                            progress++;
                        } else {
                            lines.push(name + "：奖励领取失败（" + (r.json.msg || r.json.code || "未知") + "）");
                        }
                    } catch (e) {
                        if (e && e.needLogin) throw e;
                        lines.push(name + "：失败（" + wytcError(e) + "）");
                    }
                } else if (manual.indexOf(name) < 0) {
                    manual.push(name);
                }
            }
        }
        if (!did) break;
    }

    try {
        const pd2 = await wytcApi("GET", "/app/api/objs/user_point/detail", null, token);
        if (wytcIsOk(pd2.json)) pointsAfter = Number((pd2.json.data || {}).point);
    } catch (e) {
        if (e && e.needLogin) throw e;
    }

    let diff = 0;
    if (pointsBefore !== null && pointsAfter !== null) {
        diff = pointsAfter - pointsBefore;
        lines.push("积分：" + pointsBefore + " → " + pointsAfter + (diff ? "（" + (diff > 0 ? "+" : "") + diff + "）" : ""));
    } else if (pointsAfter !== null) {
        lines.push("当前积分：" + pointsAfter);
    }
    if (manual.length) lines.push("需手动：" + manual.join("、"));

    let title;
    if (diff > 0) title = "今日任务 +" + diff + " 积分";
    else if (progress > 0) title = "任务执行完成";
    else title = "今日任务已完成";

    const body = lines.join("\n");
    wytcLog(body.replace(/\n/g, " | "));
    wytcNotify(title, body);
}

if (typeof $response !== "undefined" && $response) {
    try { wytcCaptureResponse($response); } catch (e) { wytcLog("CK 保存失败：" + wytcError(e)); }
    $done({ body: $response.body });
} else if (typeof $request !== "undefined" && $request) {
    try { wytcCaptureRequest($request); } catch (e) { wytcLog("CK 保存失败：" + wytcError(e)); }
    $done({});
} else if (typeof $task !== "undefined" && $task) {
    wytcTask().catch(err => {
        const msg = wytcError(err);
        wytcLog("任务失败：" + msg);
        if (err && err.needLogin) {
            wytcNotify("CK 已失效", "请打开芜优停车小程序重新进入一次，Loon 会自动更新 CK");
        } else {
            wytcNotify("任务失败", msg.slice(0, 120));
        }
    }).then(() => $done(), () => $done());
} else if (typeof $done === "function") {
    $done({});
}
