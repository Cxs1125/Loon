// YouTube request runtime: block ad breaks, negotiate keys, prefer maximum quality.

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

(() => {
  const CONFIG_KEY = "YouTubeConfig";
  const QUALITY_KEY = "YouTubeQuality";

  function qxRequestBytes() {
    const input = $request.bodyBytes;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (input instanceof Uint8Array) return input;
    if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    return null;
  }
  function qxBodyBytes(bytes) {
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }
  function qxRequestResult(bytes) {
    return bytes && bytes.length ? { bodyBytes: qxBodyBytes(bytes) } : {};
  }

  // 1. Quantumult X request entrypoint. Binary request editing uses
  // $request.bodyBytes and writes an ArrayBuffer back through $done().
  function main() {
    const path = $request.url.split("?")[0],
      platform = platformKey($request),
      requestBytes = qxRequestBytes();
    try {
      let result = {};
      if (path.endsWith("/player/ad_break")) result = {};
      else if (path.endsWith("/log_event")) result = prepareLogEvent($request.headers, platform);
      else if (path.endsWith("/initplayback") && requestBytes) result = preparePlayback(requestBytes, platform);
      else if (path.endsWith("/youtubei/v1/player") && readOptions().nativeDownload === true && requestBytes)
        result = qxRequestResult(prepareOfflineDownload(requestBytes));
      else if (path.endsWith("/videoplayback")) {
        const options = readOptions();
        if (options.autoHd !== false && requestBytes?.length)
          result = qxRequestResult(forceHighestQuality(requestBytes, $request.url));
      }
      $done(result);
    } catch (error) {
      console.log("YouTube request: " + error);
      if (path.endsWith("/initplayback")) clearKeys(platform);
      $done({});
    }
  }
  function prepareLogEvent(requestHeaders, platform) {
    const headers = { ...requestHeaders };
    if (!readConfig()[platform]?.clientKey)
      for (const name of Object.keys(headers)) if (name.toLowerCase() === "x-youtube-hot-hash-data") delete headers[name];
    return { headers };
  }
  function preparePlayback(body, platform) {
    const key = readConfig()[platform]?.encryptKey;
    const encrypted = body instanceof Uint8Array && bytesField(body, 3);
    const clientKey = encrypted && bytesField(encrypted, 5);
    if (key && clientKey && sameBytes(clientKey, decodeBase64(key))) return {};
    clearKeys(platform);
    // QX script-request-body can rewrite the request body, but cannot emit
    // Loon's synthetic response object. The matching response script handles
    // the cleared-key case and returns an empty protobuf response.
    return {};
  }

  function prepareOfflineDownload(body) {
    if (!(body instanceof Uint8Array) || !body.length) return;
    const fields = wireFields(body),
      offline = fields.filter((field) => field.no === 8),
      params = fields.filter((field) => field.no === 12),
      video = fields.filter((field) => field.no === 2);
    if (
      offline.length !== 1 ||
      offline[0].wire !== 0 ||
      offline[0].data.length !== 1 ||
      offline[0].data[0] !== 1 ||
      video.length !== 1 ||
      video[0].wire !== 2 ||
      video[0].data.length !== 11 ||
      !/^[A-Za-z0-9_-]{11}$/.test(String.fromCharCode.apply(null, video[0].data)) ||
      params.length > 1 ||
      (params.length === 1 && (params[0].wire !== 2 || params[0].data.length !== 0))
    )
      return;
    return concatBytes(
      fields.map((field) =>
        field === offline[0] ? concatBytes([varint(64), varint(0)]) : field.raw
      )
    );
  }

  // 2. Auto HD: edit only SABR quality preferences; preserve every other field.
  function setQuality(bytes, quality) {
    // A fresh manual selection plus sticky resolution prevents ABR downgrades.
    // Without a matching catalogue, retain the higher-quality preference.
    const values = new Map(
        quality
          ? [
              [13, 0],
              [14, 2],
              [16, quality.height],
              [21, quality.height],
              [26, 3],
              [30, 0]
            ]
          : [
              [16, 4320],
              [26, 1]
            ]
      ),
      seen = new Set(),
      chunks = [];
    for (const field of wireFields(bytes)) {
      if (field.wire === 0 && values.has(field.no)) {
        chunks.push(varint(field.no * 8), varint(values.get(field.no)));
        seen.add(field.no);
      } else chunks.push(field.raw);
    }
    for (const [no, value] of values) if (!seen.has(no)) chunks.push(varint(no * 8), varint(value));
    return concatBytes(chunks);
  }
  function selectQuality(fields, url) {
    try {
      const match = /[?&]id=([^&]+)/.exec(url);
      if (!match) return;
      const quality = readConfig(QUALITY_KEY)?.[decodeURIComponent(match[1])];
      if (
        !Number.isInteger(quality?.height) ||
        quality.height <= 0 ||
        quality.height > 0x7fffffff ||
        !Array.isArray(quality.itags)
      )
        return;
      const config = fields.find((field) => field.no === 5 && field.wire === 2);
      const signed = config && bytesField(config.data, 1);
      if (!signed) return;
      // Copy complete IDs from this request's allowed list; never invent an
      // itag, timestamp, tag or authorization, nor modify the signed config.
      const formats = wireFields(signed)
        .filter((field) => {
          if (field.no !== 6 || field.wire !== 2) return false;
          const itag = wireFields(field.data).find((field) => field.no === 1 && field.wire === 0);
          if (!itag) return false;
          let value = 0,
            scale = 1;
          for (const byte of itag.data) {
            value += (byte & 127) * scale;
            scale *= 128;
          }
          return quality.itags.includes(value);
        })
        .map((field) => field.data);
      return formats.length ? { height: quality.height, formats } : undefined;
    } catch {
      return undefined;
    }
  }
  function forceHighestQuality(bytes, url) {
    const fields = wireFields(bytes),
      quality = selectQuality(fields, url);
    const chunks = [];
    let found = false;
    for (const field of fields) {
      if (field.no === 1 && field.wire === 2) {
        const state = setQuality(field.data, quality);
        chunks.push(varint(10), varint(state.length), state);
        found = true;
      } else if (quality && field.no === 17 && field.wire === 2) {
        continue;
      } else chunks.push(field.raw);
    }
    if (!found) {
      const state = setQuality(new Uint8Array(), quality);
      chunks.push(varint(10), varint(state.length), state);
    }
    if (quality) for (const format of quality.formats) chunks.push(varint(17 * 8 + 2), varint(format.length), format);
    return concatBytes(chunks);
  }

  // 3. Configuration and persistent key state.
  function readOptions(defaults = {}) {
    return {
      ...defaults,
      autoHd: true,
      nativeDownload: true
    };
  }
  function parseArguments() {
    return {};
  }
  function coerceValues(values) {
    return values;
  }
  function platformKey(request) {
    return Object.entries(request.headers ?? {}).some(
      ([name, value]) => name.toLowerCase() === "user-agent" && /music/i.test(value)
    )
      ? "youtubeMusic"
      : "youtube";
  }
  function readConfig(key = CONFIG_KEY) {
    try {
      return JSON.parse($prefs.valueForKey(key) || "{}");
    } catch {
      return {};
    }
  }
  function writeConfig(config) {
    $prefs.setValueForKey(JSON.stringify(config), CONFIG_KEY);
  }
  function clearKeys(platform) {
    const config = readConfig();
    if (config[platform]) {
      delete config[platform];
      writeConfig(config);
    }
  }

  // 4. Byte helpers are local because Surge loads each script independently.
  function bytesField(bytes, number) {
    return wireFields(bytes).find((field) => field.no === number && field.wire === 2)?.data;
  }
  function concatBytes(chunks) {
    const result = new Uint8Array(chunks.reduce((n, b) => n + b.length, 0));
    let offset = 0;
    for (const bytes of chunks) {
      result.set(bytes, offset);
      offset += bytes.length;
    }
    return result;
  }
  function sameBytes(a, b) {
    return a === b || (a.length === b.length && a.every((value, i) => value === b[i]));
  }
  function varint(value) {
    const bytes = [];
    do {
      bytes.push(value % 128 | (value > 127 ? 128 : 0));
      value = Math.floor(value / 128);
    } while (value);
    return new Uint8Array(bytes);
  }
  function wireFields(bytes) {
    const fields = [];
    let offset = 0;
    function read() {
      let value = 0,
        scale = 1;
      for (let i = 0; i < 5; i++) {
        if (offset >= bytes.length) throw new Error("Truncated protobuf varint");
        const byte = bytes[offset++];
        value += (byte & 127) * scale;
        if (!(byte & 128)) {
          if (value > 0xffffffff) throw new Error("Protobuf length/tag overflow");
          return value;
        }
        scale *= 128;
      }
      throw new Error("Invalid protobuf varint");
    }
    while (offset < bytes.length) {
      const start = offset,
        tag = read(),
        no = Math.floor(tag / 8),
        wire = tag % 8;
      if (!no) throw new Error("Invalid protobuf field");
      let payloadStart = offset;
      if (wire === 2) {
        const length = read();
        payloadStart = offset;
        offset += length;
      } else if (wire === 1) offset += 8;
      else if (wire === 5) offset += 4;
      else if (wire === 0) {
        let count = 0,
          byte;
        do {
          if (offset >= bytes.length || count++ === 10) throw new Error("Invalid protobuf integer");
          byte = bytes[offset++];
          if (count === 10 && byte > 1) throw new Error("Protobuf integer overflow");
        } while (byte & 128);
      } else throw new Error("Unsupported protobuf wire type " + wire);
      if (offset > bytes.length) throw new Error("Truncated protobuf field");
      fields.push({
        no,
        wire,
        data: bytes.subarray(payloadStart, offset),
        raw: bytes.subarray(start, offset)
      });
    }
    return fields;
  }
  function decodeBase64(value) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let buffer = 0,
      bits = 0;
    const output = [];
    for (const character of value.replace(/-/g, "+").replace(/_/g, "/")) {
      if (/\s|=/.test(character)) continue;
      const index = alphabet.indexOf(character);
      if (index < 0) throw new Error("Invalid base64 key");
      buffer = (buffer << 6) | index;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        output.push((buffer >>> bits) & 255);
      }
    }
    return new Uint8Array(output);
  }

  main();
})();
