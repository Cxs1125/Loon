// 模拟 Loon 运行时，跑脚本确认不会抛错
// 用法: node tools/loon_harness.js <script.js> <mode: response|request|cron>
const path = process.argv[2];
const mode = process.argv[3] || 'response';
const notified = [];
let doneArg;
let errors = [];

globalThis.$loon = 'Loon 3.2.0';
globalThis.$persistentStore = { read: () => null, write: () => true, remove: () => true };
globalThis.$notification = { post: (t, s, c) => notified.push([t, s, String(c || '').slice(0, 60)]) };
globalThis.$httpClient = {
  get: (p, cb) => cb(null, { status: 200, headers: {} }, '{"ok":true}'),
  post: (p, cb) => cb(null, { status: 200, headers: {} }, '{"ok":true,"code":0}'),
  head: (p, cb) => cb(null, { status: 200, headers: {} }, ''),
  put: (p, cb) => cb(null, { status: 200, headers: {} }, '{"ok":true}'),
  delete: (p, cb) => cb(null, { status: 200, headers: {} }, '{"ok":true}'),
};
if (mode === 'response') {
  globalThis.$request = { url: 'https://example.com/api', method: 'GET', headers: {}, body: '' };
  globalThis.$response = { status: 200, statusCode: 200, headers: { 'content-type': 'application/json' }, body: '{"data":{"list":[]}}' };
} else if (mode === 'request') {
  globalThis.$request = { url: 'https://example.com/api', method: 'GET', headers: {}, body: '' };
  globalThis.$response = undefined;
} else {
  globalThis.$request = undefined;
  globalThis.$response = undefined;
}
globalThis.$done = (x) => { doneArg = x; };
globalThis.$argument = '';

process.on('uncaughtException', (e) => { errors.push('uncaught: ' + ((e && e.message) || e)); });
process.on('unhandledRejection', (e) => { errors.push('rejection: ' + ((e && e.message) || e)); });
try {
  require(path);
} catch (e) {
  errors.push('throw: ' + ((e && e.message) || e));
}
setTimeout(() => {
  console.log(JSON.stringify({
    file: path.split('/').pop(), mode,
    errors: errors.slice(0, 3),
    notified: notified.slice(0, 2).map(x => x[0]),
    doneType: typeof doneArg,
  }));
  process.exit(0);
}, 500);
