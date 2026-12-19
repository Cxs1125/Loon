//2026/12/17  23:32
/*
@Name：老娘舅中式快餐签到（自动获取CK）
@Author：TG@ios929
[rewrite_local]
^https?:\/\/(?:webapi|qmwebapi)\.qmai\.cn\/web\/.* url script-request-header https://raw.githubusercontent.com/Cxs1125/Loon/refs/heads/main/laoniangjiu.js
^https?:\/\/(?:webapi|qmwebapi)\.qmai\.cn\/web\/account-center\/oauth\/mini-app-login url script-response-body https://raw.githubusercontent.com/Cxs1125/Loon/refs/heads/main/laoniangjiu.js

[task_local]
10 0,2,4,6,8,10,12,14,16,18,20,22 * * * https://raw.githubusercontent.com/Cxs1125/Loon/refs/heads/main/laoniangjiu.js, tag=老娘舅中式快餐签到, require-devices=18784FD7C73A, enabled=true

[MITM]
hostname = webapi.qmai.cn, qmwebapi.qmai.cn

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

const LNJ_NAME = "老娘舅中式快餐";
const LNJ_STATE_KEY = "laoniangjiu_qx_auth_v1";
const LNJ_BASE = "https://webapi.qmai.cn/web";
const LNJ_APPID = "wx6970ed1a10abf76e";
const LNJ_STORE_ID = "32090";
const LNJ_ACTIVITY_ID = "1211599998900015105";
const LNJ_SHOP_ID = "292098";
const LNJ_LONGITUDE = 116.03198459201388;
const LNJ_LATITUDE = 33.200481228298614;
const LNJ_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x1800512c) NetType/WIFI Language/zh_CN";

function lnjHeader(headers, name) {
    const keys = Object.keys(headers || {});
    for (let i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === name.toLowerCase()) return String(headers[keys[i]] || "");
    }
    return "";
}

function lnjJson(text) {
    try { return JSON.parse(text || "{}") || {}; } catch (e) { return {}; }
}

function lnjLoad() {
    let st = {};
    try { st = JSON.parse($prefs.valueForKey(LNJ_STATE_KEY) || "{}") || {}; } catch (e) { st = {}; }
    if (!st.appid) st.appid = LNJ_APPID;
    if (!st.storeId) st.storeId = LNJ_STORE_ID;
    if (!st.activityId) st.activityId = LNJ_ACTIVITY_ID;
    if (!st.shopId) st.shopId = LNJ_SHOP_ID;
    return st;
}

function lnjSave(st) {
    $prefs.setValueForKey(JSON.stringify(st), LNJ_STATE_KEY);
}

function lnjLog(text) {
    console.log("[老娘舅] " + text);
}

function lnjNotify(title, body) {
    $notify(LNJ_NAME, title, body || "");
}

function lnjFmt(n) {
    const v = Number(n);
    if (!isFinite(v)) return String(n);
    return String(Math.round(v * 100) / 100);
}

function lnjCstNow() {
    const d = new Date(Date.now() + 8 * 3600 * 1000);
    const pad = n => (n < 10 ? "0" + n : String(n));
    return {
        day: d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()),
        hour: d.getUTCHours()
    };
}

function lnjOk(json) {
    return !!json && json.status === true && Number(json.code) === 0;
}

function lnjAuthError(json) {
    const code = Number(json && json.code);
    const msg = String((json && (json.message || json.msg)) || "");
    return code === 9001 || code === 401 || /登录超时|登录失效|登录过期|重新登录|未登录|未授权|token/i.test(msg);
}

function lnjRefererAppid(headers) {
    const ref = lnjHeader(headers, "Referer");
    const m = String(ref).match(/servicewechat\.com\/(wx[0-9a-f]+)\//i);
    return m ? m[1] : "";
}

function lnjSetToken(st, token, fromLogin) {
    const tok = String(token || "").trim();
    if (!tok || tok === st.token) return false;
    const had = !!st.token;
    st.token = tok;
    st.updatedAt = Date.now();
    if (fromLogin) st.loginAt = Date.now();
    lnjSave(st);
    lnjLog((had ? "CK 已自动刷新" : "CK 获取成功") + "（" + tok.length + " 位）");
    if (had) lnjNotify("CK 已自动刷新", "登录态已更新，每日自动签到");
    else lnjNotify("CK 获取成功", "登录态已自动保存，每日自动签到");
    return true;
}

function lnjCaptureRequest() {
    const st = lnjLoad();
    const appid = lnjRefererAppid($request.headers);
    if (appid && appid !== st.appid) return;
    const tok = lnjHeader($request.headers, "Qm-User-Token");
    const sid = lnjHeader($request.headers, "store-id");
    let changed = false;
    if (sid && sid !== st.storeId) {
        st.storeId = sid;
        changed = true;
    }
    if (tok && tok !== st.token) {
        const had = !!st.token;
        st.token = tok;
        st.updatedAt = Date.now();
        lnjSave(st);
        lnjLog((had ? "CK 已自动刷新" : "CK 获取成功") + "（" + tok.length + " 位）");
        if (had) lnjNotify("CK 已自动刷新", "登录态已更新，每日自动签到");
        else lnjNotify("CK 获取成功", "登录态已自动保存，每日自动签到");
        return;
    }
    if (changed) lnjSave(st);
}

function lnjCaptureLogin() {
    const st = lnjLoad();
    const appid = lnjRefererAppid((typeof $request !== "undefined" && $request && $request.headers) || {});
    if (appid && appid !== st.appid) return;
    const json = lnjJson(typeof $response !== "undefined" && $response ? $response.body : "");
    const data = json && json.data ? json.data : {};
    if (data.token) lnjSetToken(st, data.token, true);
    if (data.store && data.store.storeId && /^\d+$/.test(String(data.store.storeId))) {
        const sid = String(data.store.storeId);
        if (sid !== st.storeId) {
            st.storeId = sid;
            lnjSave(st);
        }
    }
}

async function lnjPost(st, path, body) {
    const headers = {
        "Accept": "v=1.0",
        "content-type": "application/json",
        "Qm-From": "wechat",
        "Qm-From-Type": "catering",
        "store-id": String(st.storeId || LNJ_STORE_ID),
        "Qm-User-Token": String(st.token || ""),
        "Accept-Language": "zh-CN",
        "User-Agent": LNJ_UA,
        "Referer": "https://servicewechat.com/" + (st.appid || LNJ_APPID) + "/346/page-frame.html"
    };
    const opts = {
        url: LNJ_BASE + path,
        method: "POST",
        headers: headers,
        body: JSON.stringify(body)
    };
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const res = await $task.fetch(opts);
            if (!res || res.statusCode < 200 || res.statusCode >= 300) throw new Error("HTTP " + (res && res.statusCode));
            return lnjJson(res.body);
        } catch (e) {
            lastErr = e;
            if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 1200));
        }
    }
    throw new Error((lastErr && (lastErr.error || lastErr.message)) || String(lastErr || "网络错误"));
}

async function lnjGetShopId(st) {
    try {
        const r = await lnjPost(st, "/mall-apiserver/store/integral/list", {
            longitude: Number(st.longitude || LNJ_LONGITUDE),
            latitude: Number(st.latitude || LNJ_LATITUDE),
            pageNo: 1,
            pageSize: 1,
            appid: st.appid
        });
        const first = lnjOk(r) && Array.isArray(r.data) ? r.data[0] : null;
        const sid = first && first.storeInfo && first.storeInfo.storeId;
        if (sid) {
            const val = String(sid);
            if (val !== st.shopId) {
                st.shopId = val;
                lnjSave(st);
            }
            return val;
        }
    } catch (e) {
        lnjLog("门店查询失败：" + (e.message || e));
    }
    return String(st.shopId || LNJ_SHOP_ID);
}

async function lnjGetGoods(st, shopId) {
    const all = [];
    for (let page = 1; page <= 10; page++) {
        const r = await lnjPost(st, "/mall-apiserver/integral/item/goods", {
            categoryId: "0",
            page: page,
            pageSize: 100,
            shopId: shopId,
            appid: st.appid
        });
        if (!lnjOk(r)) {
            if (page === 1) throw new Error(r.message || "积分商品查询失败");
            break;
        }
        const d = r.data || {};
        const list = Array.isArray(d.data) ? d.data : [];
        list.forEach(item => all.push(item));
        const total = Number(d.total || 0);
        if (!list.length || all.length >= total) break;
    }
    return all;
}

function lnjRedeemable(goods, points) {
    return (goods || []).filter(g => {
        if (!g || g.pointsPrice === null || g.pointsPrice === undefined) return false;
        if (points !== null && Number(g.pointsPrice) > points + 1e-9) return false;
        if (g.remainStocks !== null && g.remainStocks !== undefined && Number(g.remainStocks) <= 0) return false;
        if (g.timeCycleExtraVo && g.timeCycleExtraVo.saleIng === false) return false;
        return true;
    }).sort((a, b) => Number(a.pointsPrice) - Number(b.pointsPrice));
}

async function lnjTask() {
    const st = lnjLoad();
    const now = lnjCstNow();
    if (!st.token) {
        lnjNotify("尚未获取 CK", "请打开老娘舅中式快餐小程序首页一次，自动获取登录态");
        return;
    }
    const appid = st.appid || LNJ_APPID;
    const activityId = st.activityId || LNJ_ACTIVITY_ID;
    let stats = await lnjPost(st, "/cmk-center/sign/userSignStatistics", { activityId: activityId, appid: appid });
    if (!lnjOk(stats)) {
        if (lnjAuthError(stats)) {
            lnjLog("CK 已失效：" + (stats.message || stats.code));
            if (st.lastAuthNotify !== now.day) {
                st.lastAuthNotify = now.day;
                lnjSave(st);
                lnjNotify("CK 已失效", "请打开老娘舅中式快餐小程序首页一次，重新登录");
            }
            return;
        }
        throw new Error(stats.message || "签到状态查询失败");
    }
    const before = stats.data || {};
    let already = Number(before.signStatus) === 1;
    if (already && st.lastNotifyDate === now.day) {
        lnjLog("今日已完成，CK 保活成功");
        return;
    }
    if (!already && now.hour < 6) {
        lnjLog("夜间保活完成，白天再签到");
        return;
    }
    let signedNow = false;
    let gain = 0;
    const extras = [];
    if (!already) {
        const act = await lnjPost(st, "/cmk-center/sign/takePartInSign", {
            activityId: activityId,
            storeId: String(st.storeId || LNJ_STORE_ID),
            appid: appid,
            timestamp: String(Date.now()),
            v: 1,
            version: 1
        });
        if (lnjOk(act)) {
            signedNow = true;
            const list = (act.data && Array.isArray(act.data.rewardDetailList)) ? act.data.rewardDetailList : [];
            list.forEach(r => {
                if (!r) return;
                const n = Number(r.sendNum || 0);
                const nm = String(r.rewardName || "");
                if (Number(r.rewardType) === 2 || /积分/.test(nm)) gain += n;
                else if (nm) extras.push(nm + (n > 1 ? "×" + n : ""));
            });
            lnjLog("签到成功" + (gain ? " +" + lnjFmt(gain) + " 积分" : ""));
        } else if (lnjAuthError(act)) {
            lnjLog("CK 已失效：" + (act.message || act.code));
            if (st.lastAuthNotify !== now.day) {
                st.lastAuthNotify = now.day;
                lnjSave(st);
                lnjNotify("CK 已失效", "请打开老娘舅中式快餐小程序首页一次，重新登录");
            }
            return;
        } else if (/已签/.test(String(act.message || ""))) {
            already = true;
            lnjLog("今日已签到：" + act.message);
        } else {
            throw new Error(act.message || "签到失败");
        }
        const after = await lnjPost(st, "/cmk-center/sign/userSignStatistics", { activityId: activityId, appid: appid });
        if (lnjOk(after)) stats = after;
    }
    const sd = (lnjOk(stats) && stats.data) ? stats.data : before;
    const signDays = Number(sd.signDays || before.signDays || 0);

    let points = null;
    try {
        const p = await lnjPost(st, "/catering/crm/points-info", { appid: appid });
        if (lnjOk(p) && p.data && p.data.totalPoints !== null && p.data.totalPoints !== undefined) points = Number(p.data.totalPoints);
    } catch (e) {
        lnjLog("积分查询失败：" + (e.message || e));
    }
    if (points === null) {
        try {
            const p2 = await lnjPost(st, "/mall-apiserver/integral/user/points-info", { appid: appid });
            if (lnjOk(p2) && p2.data && p2.data.totalPoints !== null && p2.data.totalPoints !== undefined) points = Number(p2.data.totalPoints);
        } catch (e2) {
            lnjLog("积分查询失败：" + (e2.message || e2));
        }
    }

    let goods = [];
    let goodsErr = "";
    try {
        const shopId = await lnjGetShopId(st);
        goods = await lnjGetGoods(st, shopId);
    } catch (e) {
        goodsErr = e.message || String(e);
        lnjLog("可兑换商品查询失败：" + goodsErr);
    }

    const lines = [];
    const head = signedNow ? "✅ 签到成功" : "✅ 今日已签到";
    const gainText = signedNow && gain > 0 ? " +" + lnjFmt(gain) + " 积分" : "";
    const extraText = signedNow && extras.length ? "，获得 " + extras.join("、") : "";
    const daysText = signDays > 0 ? "（连续 " + signDays + " 天）" : "";
    lines.push(head + gainText + extraText + daysText);
    lines.push("当前积分：" + (points === null ? "查询失败" : lnjFmt(points)));

    if (goodsErr) {
        lines.push("可兑换商品：查询失败");
    } else {
        const redeem = lnjRedeemable(goods, points);
        if (redeem.length) {
            lines.push("可兑换商品（" + redeem.length + "）：");
            redeem.slice(0, 5).forEach(g => {
                lines.push("· " + g.goodsName + " " + lnjFmt(g.pointsPrice) + " 积分");
            });
            if (redeem.length > 5) lines.push("…等共 " + redeem.length + " 件");
        } else if (goods.length) {
            const cheapest = lnjRedeemable(goods, null)[0];
            lines.push("可兑换商品：暂无" + (cheapest ? "（最低 " + lnjFmt(cheapest.pointsPrice) + " 积分：" + cheapest.goodsName + "）" : ""));
        } else {
            lines.push("可兑换商品：暂无");
        }
    }
    const body = lines.join("\n");
    lnjLog(body.replace(/\n/g, " | "));
    st.lastNotifyDate = now.day;
    if (signedNow) st.lastSignedDate = now.day;
    lnjSave(st);
    const subtitle = signedNow ? "签到成功" : (already || lnjOk(stats) ? "今日已签到" : "签到失败");
    lnjNotify(subtitle, body);
}

if (typeof $response !== "undefined" && $response && typeof $done === "function") {
    try { lnjCaptureLogin(); } catch (e) { lnjLog("登录响应保存失败：" + (e.message || e)); }
    $done({ body: $response.body });
} else if (typeof $request !== "undefined" && $request) {
    try { lnjCaptureRequest(); } catch (e) { lnjLog("CK 保存失败：" + (e.message || e)); }
    $done({});
} else if (typeof $task !== "undefined" && $task) {
    lnjTask().catch(err => {
        const msg = (err && (err.message || err.error)) || String(err || "未知错误");
        lnjLog("任务失败：" + msg);
        lnjNotify("签到失败", msg.slice(0, 160));
    }).then(() => $done(), () => $done());
} else if (typeof $done === "function") {
    $done({});
}
