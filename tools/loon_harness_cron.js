// 模拟 Loon cron (定时任务) 运行时
// 用法: node tools/loon_harness_cron.js <script.js>
const path = process.argv[2];
const notified = [];
let doneArg;
const errors = [];
globalThis.$loon = 'Loon 3.2.0';
globalThis.$persistentStore = { read: () => null, write: () => true, remove: () => true };
globalThis.$notification = { post: (t, s, c) => notified.push([t, s, String(c || '').slice(0, 60)]) };
globalThis.$httpClient = {
  get: (p, cb) => cb(null, { status: 200, headers: {} }, '{"ok":true,"code":0,"data":{}}'),
  post: (p, cb) => cb(null, { status: 200, headers: {} }, '{"ok":true,"code":0,"data":{}}'),
  head: (p, cb) => cb(null, { status: 200, headers: {} }, ''),
  put: (p, cb) => cb(null, { status: 200, headers: {} }, '{"ok":true}'),
  delete: (p, cb) => cb(null, { status: 200, headers: {} }, '{"ok":true}'),
};
globalThis.$done = (x) => { doneArg = x; };
globalThis.$argument = '';
globalThis.$request = undefined;
globalThis.$response = undefined;

process.on('uncaughtException', (e) => { errors.push('uncaught: ' + ((e && e.message) || e)); });
process.on('unhandledRejection', (e) => { errors.push('rejection: ' + ((e && e.message) || e)); });
try {
  require(path);
} catch (e) {
  errors.push('throw: ' + ((e && e.message) || e));
}
setTimeout(() => {
  console.log(JSON.stringify({
    file: path.split('/').pop(), mode: 'cron',
    errors: errors.slice(0, 3),
    notified: notified.slice(0, 2).map(x => x[0]),
    doneType: typeof doneArg,
  }));
  process.exit(0);
}, 800);
