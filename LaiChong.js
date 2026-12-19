//2026/12/15  03:12
/*
@Name：莱充每日签到与视频分享任务
@Author：TG@ios929
[rewrite_local]
^https:\/\/saas\.laichon\.com\/api\/app\/.* url script-request-header https://raw.githubusercontent.com/Cxs1125/Loon/refs/heads/main/LaiChong.js

[task_local]
45 8 * * * https://raw.githubusercontent.com/Cxs1125/Loon/refs/heads/main/LaiChong.js, tag=莱充签到视频与分享, require-devices=18784FD7C73A, enabled=true

[MITM]
hostname = saas.laichon.com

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

const LC_NAME = "莱充";
const LC_STORE = "laichon_qx_auth_v1";
const LC_HOST = "https://saas.laichon.com/api/app";
const LC_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x1800512c) NetType/WIFI Language/zh_CN";
const LC_REFERER = "https://servicewechat.com/wxa68db1dabe823e7e/668/page-frame.html";
const LC_GAP = 2500;
const LC_VIDEO_GAP = 48000;
const LC_VIDEO_TYPE = 5;
const LC_SHARE_TYPE = 8;
const lcIsRequest = typeof $request !== "undefined" && !!$request;

function lcHeader(headers, name) {
    const keys = Object.keys(headers || {});
    for (let i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === name.toLowerCase()) return String(headers[keys[i]] || "");
    }
    return "";
}

function lcLoad() {
    try { return JSON.parse($prefs.valueForKey(LC_STORE) || "{}"); } catch (e) { return {}; }
}

function lcSave(value) { $prefs.setValueForKey(JSON.stringify(value), LC_STORE); }
function lcSleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function lcNotify(title, body) { $notify(LC_NAME, title, body || ""); }

function lcError(err) {
    return (err && (err.message || err.error)) || String(err || "未知错误");
}

function lcPoints(data) {
    if (!data) return 0;
    const value = data.points !== undefined ? data.points : data.new_points;
    return Number(value) || 0;
}

function lcCstDate() {
    const d = new Date(Date.now() + 8 * 3600 * 1000);
    const z = n => String(n).padStart(2, "0");
    return d.getUTCFullYear() + "-" + z(d.getUTCMonth() + 1) + "-" + z(d.getUTCDate());
}

function lcServerTime(text) {
    if (!text) return 0;
    const value = Date.parse(String(text).replace(" ", "T") + "+08:00");
    return isNaN(value) ? 0 : value;
}

function lcMaybeExpired(err) {
    const text = lcError(err) + " " + ((err && err.code) || "");
    return /401|unauth|token|登录|授权|过期|失效/i.test(text);
}

async function lcApi(auth, path, body) {
    const headers = {
        "content-type": "application/json",
        "Authorization": auth.authorization,
        "Service-Code": auth.serviceCode || "WYC-MI-WEIXIN",
        "openid": auth.openid || "",
        "User-Agent": auth.ua || LC_UA,
        "Referer": LC_REFERER,
        "Accept": "application/json"
    };
    const resp = await $task.fetch({
        url: LC_HOST + path,
        method: "POST",
        headers: headers,
        body: JSON.stringify(body || {})
    });
    let obj;
    try { obj = JSON.parse(resp.body || "{}"); } catch (e) {
        throw new Error("HTTP " + resp.statusCode + "，返回非 JSON");
    }
    if (resp.statusCode !== 200) {
        const error = new Error("HTTP " + resp.statusCode + " " + (obj.msg || ""));
        error.code = obj.code;
        throw error;
    }
    if (Number(obj.code) !== 0) {
        const error = new Error(obj.msg || ("业务错误 " + obj.code));
        error.code = obj.code;
        throw error;
    }
    return obj.data || {};
}

async function lcClaim(auth, task) {
    if (!task || Number(task.unclaimed_points) <= 0) return 0;
    const amount = Number(task.unclaimed_points) || 0;
    await lcApi(auth, "/task/claim", { period_id: task.id });
    return amount;
}

async function lcWaitVideoSlot(lastAt) {
    const wait = LC_VIDEO_GAP - (Date.now() - lastAt);
    if (wait > 0) await lcSleep(wait);
    const lastSlot = Math.floor((lastAt + 8 * 3600 * 1000) / 60000);
    while (Math.floor((Date.now() + 8 * 3600 * 1000) / 60000) <= lastSlot) {
        await lcSleep(500);
    }
    await lcSleep(500);
}

async function lcFinishTask(auth, task, isVideo) {
    let current = task;
    let progress = Number(current.current_progress) || 0;
    const target = Number(current.target_progress) || 0;
    let completed = 0;
    let claimed = 0;
    let lastError = "";
    let lastAt = 0;
    if (isVideo && Number(task.current_progress) > 0) {
        const updated = lcServerTime(task.updated_at);
        if (updated && Date.now() - updated < 300000) lastAt = updated;
    }
    const maxAttempts = Math.max(target - progress, 0) + 2;
    let attempts = 0;
    while (progress < target && attempts < maxAttempts) {
        attempts++;
        if (isVideo && lastAt) await lcWaitVideoSlot(lastAt);
        let result;
        try {
            result = await lcApi(auth, "/task/complete", { period_id: current.id });
        } catch (e) {
            lastError = lcError(e);
            if (isVideo && (Number(e.code) === 500 || /HTTP 500/.test(lcError(e))) && attempts < maxAttempts) {
                lastAt = Date.now();
                continue;
            }
            break;
        }
        completed++;
        lastAt = Date.now();
        current = result || current;
        const newProgress = Number(result.current_progress);
        if (!isNaN(newProgress)) progress = newProgress;
        if (Number(result.unclaimed_points) > 0) {
            try { claimed += await lcClaim(auth, result); }
            catch (e) { lastError = "领取：" + lcError(e); }
        }
        if (!isVideo && progress < target) await lcSleep(LC_GAP);
    }
    return { completed: completed, progress: progress, target: target, claimed: claimed, error: lastError };
}

async function lcRun() {
    const auth = lcLoad();
    if (!auth.authorization || !auth.openid) {
        lcNotify("尚未获取 CK", "请打开莱充小程序，进入积分任务页面");
        return;
    }
    const lines = [];
    let hasError = false;
    let beforePoints = null;
    try {
        beforePoints = lcPoints(await lcApi(auth, "/task/pointsInfo", {}));
    } catch (e) {
        if (lcMaybeExpired(e)) { lcNotify("CK 已失效", "请重新打开莱充小程序积分页"); return; }
        throw e;
    }

    try {
        const sign = await lcApi(auth, "/task/signInfo", {});
        if (sign && sign.id) {
            if (sign.is_signed === true || (Number(sign.current_progress) > 0 && String(sign.updated_at || "").slice(0, 10) === lcCstDate())) {
                lines.push("签到：今日已完成");
            } else {
                try {
                    const result = await lcApi(auth, "/task/complete", { period_id: sign.id });
                    if (Number(result.unclaimed_points) > 0) {
                        try { await lcApi(auth, "/task/claim", { period_id: sign.id }); } catch (e) { hasError = true; }
                    }
                    lines.push("签到：成功");
                } catch (e) {
                    const message = lcError(e);
                    if (/已签|重复|已完成/.test(message)) lines.push("签到：今日已完成");
                    else { lines.push("签到：" + message); hasError = true; }
                }
            }
        } else {
            lines.push("签到：未找到签到任务");
        }
    } catch (e) {
        if (lcMaybeExpired(e)) { lcNotify("CK 已失效", "请重新打开莱充小程序积分页"); return; }
        lines.push("签到：" + lcError(e));
        hasError = true;
    }

    async function lcRunKind(type, label, isVideo) {
        let tasks = [];
        try {
            const data = await lcApi(auth, "/task/list", {});
            tasks = (data.doing_tasks || []).filter(t => Number(t.task_type) === type);
        } catch (e) {
            lines.push(label + "：获取任务失败 " + lcError(e));
            hasError = true;
            return;
        }
        if (!tasks.length) { lines.push(label + "：暂无任务"); return; }
        for (let i = 0; i < tasks.length; i++) {
            const task = tasks[i];
            const beforeProgress = Number(task.current_progress) || 0;
            const target = Number(task.target_progress) || 0;
            if (beforeProgress >= target) {
                lines.push(label + "：" + beforeProgress + "/" + target + " 已满");
                continue;
            }
            const result = await lcFinishTask(auth, task, isVideo);
            let line = label + "：" + result.progress + "/" + result.target + "（本轮 " + result.completed + " 次";
            if (result.claimed > 0) line += "，领取 " + result.claimed + " 积分";
            line += "）";
            if (result.progress < result.target) {
                if (result.error) line += " " + result.error;
                hasError = true;
            }
            lines.push(line);
            if (i + 1 < tasks.length) await lcSleep(LC_GAP);
        }
    }

    await lcRunKind(LC_VIDEO_TYPE, "视频任务", true);
    await lcSleep(LC_GAP);
    await lcRunKind(LC_SHARE_TYPE, "分享任务", false);

    try {
        const data = await lcApi(auth, "/task/list", {});
        const pending = (data.doing_tasks || []).filter(t => (Number(t.task_type) === LC_VIDEO_TYPE || Number(t.task_type) === LC_SHARE_TYPE) && Number(t.unclaimed_points) > 0);
        let claimed = 0;
        for (let i = 0; i < pending.length; i++) {
            try { claimed += await lcClaim(auth, pending[i]); } catch (e) { hasError = true; }
        }
        if (claimed > 0) lines.push("补领：" + claimed + " 积分");
    } catch (e) {}

    let afterPoints = beforePoints;
    try { afterPoints = lcPoints(await lcApi(auth, "/task/pointsInfo", {})); } catch (e) {}
    const delta = Math.max(0, afterPoints - beforePoints);
    lines.push("积分：" + beforePoints + " → " + afterPoints + "（+" + delta + "）");
    lcNotify(hasError ? "每日任务需要关注" : "每日任务完成", lines.join("\n"));
}

if (lcIsRequest) {
    try {
        const authorization = lcHeader($request.headers, "Authorization");
        const openid = lcHeader($request.headers, "openid");
        const serviceCode = lcHeader($request.headers, "Service-Code");
        const ua = lcHeader($request.headers, "User-Agent");
        if (/^bearer\s+\S+/i.test(authorization)) {
            const old = lcLoad();
            const next = {
                authorization: authorization,
                openid: openid || old.openid || "",
                serviceCode: serviceCode || old.serviceCode || "WYC-MI-WEIXIN",
                ua: ua || old.ua || LC_UA,
                updatedAt: Date.now()
            };
            if (next.authorization !== old.authorization || next.openid !== old.openid || next.serviceCode !== old.serviceCode) {
                lcSave(next);
                lcNotify("CK 已保存", "授权信息已更新，每日任务将自动执行");
            }
        }
    } catch (e) { console.log("[莱充] CK 保存失败：" + lcError(e)); }
    $done({});
} else {
    lcRun().catch(e => lcNotify("任务异常", lcError(e))).then(() => $done(), () => $done());
}
