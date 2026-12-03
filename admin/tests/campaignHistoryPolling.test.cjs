const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const sandbox = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname, '../src/utils/campaignHistoryPolling.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, sandbox);
const { pollCampaignHistory } = sandbox.exports;
const flush = () => new Promise(resolve => setImmediate(resolve));
function environment(initialVisible = true) {
  let visible = initialVisible, nextId = 0;
  const timers = new Map(), listeners = new Set(), delays = [];
  const env = {
    visible: () => visible,
    schedule(callback, delay) { const id = ++nextId; timers.set(id, callback); delays.push(delay); return id; },
    cancel(id) { timers.delete(id); },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
  return { env, timers, listeners, delays,
    run() { const [id, callback] = timers.entries().next().value; timers.delete(id); callback(); },
    visibility(value) { visible = value; for (const listener of listeners) listener(); },
  };
}

test('active history waits ten seconds between completed requests and stops cleanly', async () => {
  const clock = environment(); let requests = 0;
  const stop = pollCampaignHistory(async () => { requests++; }, clock.env);
  assert.equal(requests, 0);
  assert.deepEqual(clock.delays, [10000]);
  clock.run(); await flush();
  assert.equal(requests, 1);
  assert.equal(clock.timers.size, 1);
  stop(); assert.equal(clock.timers.size, 0); assert.equal(clock.listeners.size, 0);
});

test('hidden tabs do not poll; becoming visible refreshes once', async () => {
  const clock = environment(false); let requests = 0;
  const stop = pollCampaignHistory(async () => { requests++; }, clock.env);
  assert.equal(clock.timers.size, 0);
  clock.visibility(true); await flush();
  assert.equal(requests, 1); assert.equal(clock.timers.size, 1);
  clock.visibility(false); await flush();
  assert.equal(requests, 1); assert.equal(clock.timers.size, 0);
  clock.visibility(true); await flush();
  assert.equal(requests, 2); assert.equal(clock.timers.size, 1);
  stop();
});

test('slow requests never overlap and stopping during a request does not restart polling', async () => {
  const clock = environment(); let requests = 0, finish;
  const stop = pollCampaignHistory(() => { requests++; return new Promise(resolve => { finish = resolve; }); }, clock.env);
  clock.run();
  clock.visibility(false); clock.visibility(true); clock.visibility(false); clock.visibility(true);
  assert.equal(requests, 1); assert.equal(clock.timers.size, 0);
  stop(); finish(); await flush();
  assert.equal(clock.timers.size, 0); assert.equal(clock.listeners.size, 0);
});
