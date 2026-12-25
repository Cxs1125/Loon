//2026/12/22  13:26
/*
@Name：WeTalk 每日签到与视频奖励
@Author：TG@ios929
@Version：1.0.1
[rewrite_local]
^https:\/\/api\.wetalkapp\.com\/app\/(queryBalanceAndBonus|getProfile|getInviteCode|queryInviteInfo) url script-request-header https://raw.githubusercontent.com/Cxs1125/Loon/refs/heads/main/wetalk.js?v=1.0.1
^https:\/\/api\.wetalkapp\.com\/app\/getInviteCode url script-response-body https://raw.githubusercontent.com/Cxs1125/Loon/refs/heads/main/wetalk.js?v=1.0.1

[task_local]
55 8 * * * https://raw.githubusercontent.com/Cxs1125/Loon/refs/heads/main/wetalk.js?v=1.0.1, tag=WeTalk签到与5次视频, require-devices=18784FD7C73A, enabled=true

[MITM]
hostname = api.wetalkapp.com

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

function MD5(string) {
  function RotateLeft(lValue, iShiftBits) { return (lValue << iShiftBits) | (lValue >>> (32 - iShiftBits)); }
  function AddUnsigned(lX, lY) {
    const lX4 = lX & 0x40000000, lY4 = lY & 0x40000000, lX8 = lX & 0x80000000, lY8 = lY & 0x80000000;
    const lResult = (lX & 0x3FFFFFFF) + (lY & 0x3FFFFFFF);
    if (lX4 & lY4) return lResult ^ 0x80000000 ^ lX8 ^ lY8;
    if (lX4 | lY4) return (lResult & 0x40000000) ? (lResult ^ 0xC0000000 ^ lX8 ^ lY8) : (lResult ^ 0x40000000 ^ lX8 ^ lY8);
    return lResult ^ lX8 ^ lY8;
  }
  function F(x, y, z) { return (x & y) | ((~x) & z); }
  function G(x, y, z) { return (x & z) | (y & (~z)); }
  function H(x, y, z) { return x ^ y ^ z; }
  function I(x, y, z) { return y ^ (x | (~z)); }
  function FF(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(F(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b); }
  function GG(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(G(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b); }
  function HH(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(H(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b); }
  function II(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(I(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b); }
  function ConvertToWordArray(str) {
    const lMessageLength = str.length;
    const lNumberOfWords_temp1 = lMessageLength + 8;
    const lNumberOfWords_temp2 = (lNumberOfWords_temp1 - (lNumberOfWords_temp1 % 64)) / 64;
    const lNumberOfWords = (lNumberOfWords_temp2 + 1) * 16;
    const lWordArray = Array(lNumberOfWords - 1).fill(0);
    let lBytePosition = 0, lByteCount = 0;
    while (lByteCount < lMessageLength) {
      const lWordCount = (lByteCount - (lByteCount % 4)) / 4;
      lBytePosition = (lByteCount % 4) * 8;
      lWordArray[lWordCount] |= str.charCodeAt(lByteCount) << lBytePosition;
      lByteCount++;
    }
    const lWordCount = (lByteCount - (lByteCount % 4)) / 4;
    lBytePosition = (lByteCount % 4) * 8;
    lWordArray[lWordCount] |= 0x80 << lBytePosition;
    lWordArray[lNumberOfWords - 2] = lMessageLength << 3;
    lWordArray[lNumberOfWords - 1] = lMessageLength >>> 29;
    return lWordArray;
  }
  function WordToHex(lValue) {
    let WordToHexValue = '';
    for (let lCount = 0; lCount <= 3; lCount++) {
      const lByte = (lValue >>> (lCount * 8)) & 255;
      const WordToHexValue_temp = '0' + lByte.toString(16);
      WordToHexValue += WordToHexValue_temp.substr(WordToHexValue_temp.length - 2, 2);
    }
    return WordToHexValue;
  }
  const x = ConvertToWordArray(string);
  let a = 0x67452301, b = 0xEFCDAB89, c = 0x98BADCFE, d = 0x10325476;
  const S11 = 7, S12 = 12, S13 = 17, S14 = 22, S21 = 5, S22 = 9, S23 = 14, S24 = 20;
  const S31 = 4, S32 = 11, S33 = 16, S34 = 23, S41 = 6, S42 = 10, S43 = 15, S44 = 21;
  for (let k = 0; k < x.length; k += 16) {
    const AA = a, BB = b, CC = c, DD = d;
    a = FF(a,b,c,d,x[k+0],S11,0xD76AA478); d = FF(d,a,b,c,x[k+1],S12,0xE8C7B756); c = FF(c,d,a,b,x[k+2],S13,0x242070DB); b = FF(b,c,d,a,x[k+3],S14,0xC1BDCEEE);
    a = FF(a,b,c,d,x[k+4],S11,0xF57C0FAF); d = FF(d,a,b,c,x[k+5],S12,0x4787C62A); c = FF(c,d,a,b,x[k+6],S13,0xA8304613); b = FF(b,c,d,a,x[k+7],S14,0xFD469501);
    a = FF(a,b,c,d,x[k+8],S11,0x698098D8); d = FF(d,a,b,c,x[k+9],S12,0x8B44F7AF); c = FF(c,d,a,b,x[k+10],S13,0xFFFF5BB1); b = FF(b,c,d,a,x[k+11],S14,0x895CD7BE);
    a = FF(a,b,c,d,x[k+12],S11,0x6B901122); d = FF(d,a,b,c,x[k+13],S12,0xFD987193); c = FF(c,d,a,b,x[k+14],S13,0xA679438E); b = FF(b,c,d,a,x[k+15],S14,0x49B40821);
    a = GG(a,b,c,d,x[k+1],S21,0xF61E2562); d = GG(d,a,b,c,x[k+6],S22,0xC040B340); c = GG(c,d,a,b,x[k+11],S23,0x265E5A51); b = GG(b,c,d,a,x[k+0],S24,0xE9B6C7AA);
    a = GG(a,b,c,d,x[k+5],S21,0xD62F105D); d = GG(d,a,b,c,x[k+10],S22,0x02441453); c = GG(c,d,a,b,x[k+15],S23,0xD8A1E681); b = GG(b,c,d,a,x[k+4],S24,0xE7D3FBC8);
    a = GG(a,b,c,d,x[k+9],S21,0x21E1CDE6); d = GG(d,a,b,c,x[k+14],S22,0xC33707D6); c = GG(c,d,a,b,x[k+3],S23,0xF4D50D87); b = GG(b,c,d,a,x[k+8],S24,0x455A14ED);
    a = GG(a,b,c,d,x[k+13],S21,0xA9E3E905); d = GG(d,a,b,c,x[k+2],S22,0xFCEFA3F8); c = GG(c,d,a,b,x[k+7],S23,0x676F02D9); b = GG(b,c,d,a,x[k+12],S24,0x8D2A4C8A);
    a = HH(a,b,c,d,x[k+5],S31,0xFFFA3942); d = HH(d,a,b,c,x[k+8],S32,0x8771F681); c = HH(c,d,a,b,x[k+11],S33,0x6D9D6122); b = HH(b,c,d,a,x[k+14],S34,0xFDE5380C);
    a = HH(a,b,c,d,x[k+1],S31,0xA4BEEA44); d = HH(d,a,b,c,x[k+4],S32,0x4BDECFA9); c = HH(c,d,a,b,x[k+7],S33,0xF6BB4B60); b = HH(b,c,d,a,x[k+10],S34,0xBEBFBC70);
    a = HH(a,b,c,d,x[k+13],S31,0x289B7EC6); d = HH(d,a,b,c,x[k+0],S32,0xEAA127FA); c = HH(c,d,a,b,x[k+3],S33,0xD4EF3085); b = HH(b,c,d,a,x[k+6],S34,0x04881D05);
    a = HH(a,b,c,d,x[k+9],S31,0xD9D4D039); d = HH(d,a,b,c,x[k+12],S32,0xE6DB99E5); c = HH(c,d,a,b,x[k+15],S33,0x1FA27CF8); b = HH(b,c,d,a,x[k+2],S34,0xC4AC5665);
    a = II(a,b,c,d,x[k+0],S41,0xF4292244); d = II(d,a,b,c,x[k+7],S42,0x432AFF97); c = II(c,d,a,b,x[k+14],S43,0xAB9423A7); b = II(b,c,d,a,x[k+5],S44,0xFC93A039);
    a = II(a,b,c,d,x[k+12],S41,0x655B59C3); d = II(d,a,b,c,x[k+3],S42,0x8F0CCC92); c = II(c,d,a,b,x[k+10],S43,0xFFEFF47D); b = II(b,c,d,a,x[k+1],S44,0x85845DD1);
    a = II(a,b,c,d,x[k+8],S41,0x6FA87E4F); d = II(d,a,b,c,x[k+15],S42,0xFE2CE6E0); c = II(c,d,a,b,x[k+6],S43,0xA3014314); b = II(b,c,d,a,x[k+13],S44,0x4E0811A1);
    a = II(a,b,c,d,x[k+4],S41,0xF7537E82); d = II(d,a,b,c,x[k+11],S42,0xBD3AF235); c = II(c,d,a,b,x[k+2],S43,0x2AD7D2BB); b = II(b,c,d,a,x[k+9],S44,0xEB86D391);
    a = AddUnsigned(a,AA); b = AddUnsigned(b,BB); c = AddUnsigned(c,CC); d = AddUnsigned(d,DD);
  }
  return (WordToHex(a) + WordToHex(b) + WordToHex(c) + WordToHex(d)).toLowerCase();
}


const WT_NAME = 'WeTalk';
const WT_STORE = 'wetalk_qx_accounts_v3';
const WT_INVITER = 'wetalk_qx_inviter';
const WT_SECRET = '0fOiukQq7jXZV2GRi9LGlO';
const WT_HOST = 'https://api.wetalkapp.com/app/';
const WT_VIDEO_COUNT = 5;
const WT_VIDEO_GAP = 30000;
const wtIsRequest = typeof $request !== 'undefined' && !!$request;
const wtIsResponse = typeof $response !== 'undefined' && !!$response;

function wtDecode(value) {
  try { return decodeURIComponent(String(value || '')); } catch (_) { return String(value || ''); }
}
function wtParse(text) {
  const result = {};
  String(text || '').split('&').forEach(pair => {
    if (!pair) return;
    const i = pair.indexOf('=');
    if (i > 0) result[pair.slice(0, i)] = pair.slice(i + 1);
  });
  return result;
}
function wtCapture(request) {
  const url = String(request.url || '');
  if (url.indexOf('?') >= 0) return wtParse(url.split('?')[1].split('#')[0]);
  return wtParse(request.body || '');
}
function wtSignDate() {
  const d = new Date();
  const z = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())} ${z(d.getUTCHours())}:${z(d.getUTCMinutes())}:${z(d.getUTCSeconds())}`;
}
function wtSigned(account, extra) {
  const p = {};
  Object.keys(account.raw).forEach(k => {
    if (k !== 'sign' && k !== 'signDate') p[k] = wtDecode(account.raw[k]);
  });
  Object.keys(extra || {}).forEach(k => { p[k] = extra[k]; });
  p.signDate = wtSignDate();
  const plain = Object.keys(p).sort().map(k => `${k}=${p[k]}`).join('&');
  p.sign = MD5(plain + WT_SECRET);
  return p;
}
function wtHeaders(account) {
  const h = {};
  Object.keys(account.headers || {}).forEach(k => {
    const lower = k.toLowerCase();
    if (['content-length', 'host', ':authority', ':method', ':path', ':scheme', 'cookie'].indexOf(lower) < 0) h[k] = account.headers[k];
  });
  h.Host = 'api.wetalkapp.com';
  h.Accept = 'application/json';
  if (!h['User-Agent'] && !h['user-agent']) h['User-Agent'] = account.ua || 'WeTalk/1.9.4 Alamofire/5.11.2';
  return h;
}
function wtError(err) {
  return (err && (err.error || err.message)) || String(err || '未知错误');
}
function wtUserPolicy() {
  try {
    const env = (typeof $environment !== 'undefined' && $environment.variables) || {};
    const value = env.policy || $prefs.valueForKey('wetalk_qx_policy') || '';
    return String(value || '').trim();
  } catch (_) { return ''; }
}
function wtPolicyLabel(account) {
  if (account && account.policy === 'direct') return '直连';
  const policy = wtUserPolicy();
  return policy ? `策略 ${policy}` : '默认路由';
}
function wtRequest(account, path, extra) {
  const p = wtSigned(account, extra);
  const query = Object.keys(p).map(k => `${encodeURIComponent(k)}=${encodeURIComponent(p[k])}`).join('&');
  const opts = { hints: false, redirection: true };
  const policy = account.policy === 'direct' ? 'direct' : wtUserPolicy();
  if (policy) opts.policy = policy;
  return $task.fetch({ url: WT_HOST + path + '?' + query, method: 'GET', headers: wtHeaders(account), opts }).then(resp => {
    let obj;
    try { obj = JSON.parse(resp.body || '{}'); } catch (_) { throw new Error(`HTTP ${resp.statusCode}，响应不是 JSON`); }
    if (resp.statusCode !== 200) throw new Error(`HTTP ${resp.statusCode}`);
    if (obj.retcode !== undefined && obj.retcode !== 0) {
      const error = new Error(obj.retmsg || '业务请求失败');
      error.code = obj.retcode;
      throw error;
    }
    return obj.result !== undefined ? obj.result : obj;
  });
}
function wtLoad() {
  try { return JSON.parse($prefs.valueForKey(WT_STORE) || '{}'); } catch (_) { return {}; }
}
function wtSave(store) { $prefs.setValueForKey(JSON.stringify(store), WT_STORE); }
function wtSleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function wtNotify(title, body) { $notify(WT_NAME, title, body || ''); }
function wtAccountId(raw) { return MD5((raw.callpin || '') + '|' + (raw.uniquedeviceid || '')).slice(0, 12); }
function wtAmount(result, fallback) {
  if (result.bonus !== undefined) return result.bonus;
  if (result.checkinbonus !== undefined) return result.checkinbonus;
  if (result.videobonus !== undefined) return result.videobonus;
  return fallback;
}

async function wtBalance(id, account, store) {
  try {
    return await wtRequest(account, 'queryBalanceAndBonus');
  } catch (e) {
    if (e.code !== 100008 || account.policy === 'direct') throw e;
    account.policy = 'direct';
    store[id].policy = 'direct';
    wtSave(store);
    return wtRequest(account, 'queryBalanceAndBonus');
  }
}
async function wtExecute(id, account, store) {
  const label = account.label || id;
  const messages = [];
  const before = await wtBalance(id, account, store);
  messages.push(`出口：${wtPolicyLabel(account)}`);
  messages.push(`余额：${before.balance} Coins`);
  if (before.isallowcheckin) {
    try {
      const result = await wtRequest(account, 'checkIn');
      messages.push(`签到：成功，+${wtAmount(result, before.checkinbonus)} Coins`);
    } catch (e) { messages.push(`签到：${wtError(e)}`); }
  } else messages.push(`签到：${before.notallowcheckinreason || '今日已完成'}`);
  let videoOK = 0;
  let videoCoins = 0;
  if (before.isallowvideobonus === false) {
    messages.push(`视频：${before.notallowvideobonusreason || '当前不可领取，跳过无效请求'}`);
  } else for (let i = 1; i <= WT_VIDEO_COUNT; i++) {
    try {
      const result = await wtRequest(account, 'videoBonus');
      const amount = Number(wtAmount(result, before.videobonus)) || 0;
      videoOK++;
      videoCoins += amount;
      messages.push(`视频 ${i}/5：+${amount} Coins`);
    } catch (e) {
      messages.push(`视频 ${i}/5：${wtError(e)}`);
      break;
    }
    if (i < WT_VIDEO_COUNT) await wtSleep(WT_VIDEO_GAP);
  }
  messages.push(`视频合计：成功 ${videoOK}/5，+${videoCoins.toFixed(4)} Coins`);
  const code = $prefs.valueForKey(WT_INVITER) || '';
  if (before.canSetInviter && code) {
    try { await wtRequest(account, 'setInviter', { inviteCode: code }); messages.push('邀请码：回填成功'); }
    catch (e) { messages.push(`邀请码：${wtError(e)}`); }
  }
  const after = await wtRequest(account, 'queryBalanceAndBonus');
  const delta = Number(after.balance) - Number(before.balance);
  messages.push(`最新余额：${after.balance} Coins（${delta >= 0 ? '+' : ''}${delta.toFixed(4)}）`);
  return `${label}\n${messages.join('\n')}`;
}
async function wtTask() {
  const store = wtLoad();
  const ids = Object.keys(store);
  if (!ids.length) { wtNotify('需要重新获取 CK', '打开「我的」页，等待余额加载完成'); return; }
  const output = [];
  for (let i = 0; i < ids.length; i++) {
    const account = store[ids[i]];
    try { output.push(await wtExecute(ids[i], account, store)); }
    catch (e) {
      const reason = e && e.code
        ? `请求失败（retcode ${e.code}）：${wtError(e)}`
        : `网络请求失败：${wtError(e)}（检查 QX 运行状态与节点/策略，非 CK 失效）`;
      output.push(`${account.label || ids[i]}\n出口：${wtPolicyLabel(account)}\n${reason}`);
    }
    if (i + 1 < ids.length) await wtSleep(3000);
  }
  wtNotify(`执行完成（${ids.length} 个账号）`, output.join('\n——————\n'));
}
if (wtIsResponse) {
  try {
    const obj = JSON.parse($response.body || '{}');
    const code = obj && obj.result && obj.result.inviteCode;
    if (code && $prefs.valueForKey(WT_INVITER) !== code) {
      $prefs.setValueForKey(code, WT_INVITER);
      wtNotify('邀请码已保存', '允许绑定邀请人的账号会在任务中自动回填');
    }
  } catch (e) { console.log(`[WeTalk] 邀请码解析失败：${wtError(e)}`); }
  $done({});
} else if (wtIsRequest) {
  try {
    const raw = wtCapture($request);
    if (!raw.callpin || !raw.uniquedeviceid || !raw.email) throw new Error('缺少账号、设备或邮箱参数');
    const headers = {};
    let ua = '';
    Object.keys($request.headers || {}).forEach(k => {
      headers[k] = $request.headers[k];
      if (k.toLowerCase() === 'user-agent') ua = $request.headers[k];
    });
    const store = wtLoad();
    const id = wtAccountId(raw);
    const old = store[id];
    const account = { raw, headers, ua, label: wtDecode(raw.email), updatedAt: Date.now() };
    if (old && old.policy) account.policy = old.policy;
    store[id] = account;
    wtSave(store);
    if (!old) wtNotify('CK 已获取', `${account.label}\n账号数：${Object.keys(store).length}`);
    else console.log(`[WeTalk] CK 已静默更新：${account.label}`);
  } catch (e) { wtNotify('CK 获取失败', wtError(e)); }
  $done({});
} else {
  wtTask().catch(e => wtNotify('任务异常', wtError(e))).then(() => $done(), () => $done());
}
