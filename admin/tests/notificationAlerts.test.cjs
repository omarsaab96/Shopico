const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function setup({ permission = 'granted', visible = false, focused = false } = {}) {
  const notifications = [], contexts = [], tones = [], levels = [];
  class AudioContext {
    state = 'suspended'; currentTime = 0; destination = {};
    constructor() { contexts.push(this); }
    async resume() { this.state = 'running'; }
    async close() { this.state = 'closed'; }
    createOscillator() {
      const tone = { frequency: {}, connect() {}, disconnect() {}, start(at) { this.startAt = at; }, stop(at) { this.stopAt = at; } };
      tones.push(tone); return tone;
    }
    createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime(value) { levels.push(value); }, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} }; }
  }
  class Notification {
    static permission = permission;
    constructor(title, options) { this.title = title; this.options = options; notifications.push(this); }
    close() { this.closed = true; this.onclose?.(); }
  }
  let focusCalls = 0;
  const sandbox = { exports: {}, AudioContext, Notification,
    window: { Notification, focus() { focusCalls++; } },
    document: { visibilityState: visible ? 'visible' : 'hidden', hasFocus: () => focused },
  };
  const source = fs.readFileSync(require('node:path').join(__dirname, '../src/utils/notificationAlerts.ts'), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, sandbox);
  return { alerts: new sandbox.exports.NotificationAlerts(), notifications, contexts, tones, levels, focusCalls: () => focusCalls };
}
const item = { _id: 'one', title: { en: 'New order', ar: 'Arabic title' }, body: { en: 'Order received', ar: 'Arabic body' } };

test('audio resumes after interaction and plays a two-note chime', async () => {
  const { alerts, contexts, tones } = setup();
  await alerts.unlock();
  assert.equal(contexts[0].state, 'running');
  await alerts.play();
  assert.equal(contexts.length, 1);
  assert.deepEqual(tones.map(t => t.frequency.value), [880, 1174]);
  assert.ok(tones.every(t => t.stopAt > t.startAt));
  alerts.dispose();
  assert.equal(contexts[0].state, 'closed');
});
test('inactive tab gets a localized desktop alert that opens the order on click', () => {
  const { alerts, notifications, focusCalls } = setup();
  let clicked = false;
  alerts.show(item, 'ar', () => { clicked = true; });
  assert.equal(notifications[0].title, item.title.ar);
  assert.equal(notifications[0].options.tag, item._id);
  notifications[0].onclick();
  assert.equal(clicked, true);
  assert.equal(focusCalls(), 1);
  assert.equal(notifications[0].closed, true);
});
test('active focused tab does not get a desktop alert', () => {
  const { alerts, notifications } = setup({ visible: true, focused: true });
  alerts.show(item, 'en', () => {});
  assert.equal(notifications.length, 0);
});
test('unfocused window gets desktop alerts even while the page is visible', () => {
  const { alerts, notifications } = setup({ visible: true, focused: false });
  alerts.show(item, 'en', () => {});
  assert.equal(notifications.length, 1);
});
test('denied permission does not attempt a desktop alert', () => {
  const { alerts, notifications } = setup({ permission: 'denied' });
  alerts.show(item, 'en', () => {});
  assert.equal(notifications.length, 0);
});
test('changing branch or signing out clears desktop notifications', () => {
  const { alerts, notifications } = setup();
  alerts.show(item, 'en', () => {});
  alerts.clearDesktop();
  assert.equal(notifications[0].closed, true);
});

test('selected tones and volume control the alert, including zero volume', async () => {
  const { alerts, tones, levels } = setup();
  await alerts.play('bell', 50);
  assert.deepEqual(tones.map(t => t.frequency.value), [659, 988, 1318]);
  assert.ok(levels.every(level => level === 0.1));
  await alerts.play('ping', 100);
  assert.equal(tones[3].frequency.value, 1047);
  assert.equal(levels[3], 0.2);
  await alerts.play('chime', 0);
  assert.equal(tones.length, 4);
  alerts.dispose();
});

test('sound preferences preserve the old toggle, validate stored values and notify listeners', () => {
  const values = new Map([['notificationSound', 'true']]);
  const events = [];
  const sandbox = {
    exports: {}, require: () => ({ useSyncExternalStore() {} }),
    localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) },
    window: { dispatchEvent: event => events.push(event.type) }, Event: class { constructor(type) { this.type = type; } },
  };
  const source = fs.readFileSync(require('node:path').join(__dirname, '../src/utils/notificationSound.ts'), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, sandbox);
  const { getNotificationSound, setNotificationSound } = sandbox.exports;
  assert.equal(getNotificationSound().enabled, true);
  assert.equal(getNotificationSound().volume, 70);
  assert.equal(getNotificationSound().duration, 3);
  setNotificationSound({ duration: 10 });
  assert.equal(getNotificationSound().duration, 10);
  setNotificationSound({ duration: 0 });
  assert.equal(getNotificationSound().duration, 0);
  values.set('notificationDuration', 'invalid');
  assert.equal(getNotificationSound().duration, 3);
  events.length = 0;
  setNotificationSound({ enabled: false, tone: 'bell', volume: 45 });
  assert.equal(getNotificationSound().enabled, false);
  assert.equal(getNotificationSound().tone, 'bell');
  assert.equal(getNotificationSound().volume, 45);
  assert.deepEqual(events, ['shopico:notification-sound']);
  for (const tone of sandbox.exports.notificationTones) {
    setNotificationSound({ tone });
    assert.equal(getNotificationSound().tone, tone);
  }
  values.set('notificationVolume', 'invalid');
  values.set('notificationTone', 'invalid');
  assert.equal(getNotificationSound().volume, 70);
  assert.equal(getNotificationSound().tone, 'chime');
});

test('additional built-in sounds have distinct patterns and finite short durations', async () => {
  const patterns = new Set();
  for (const name of ['doorbell', 'soft', 'marimba', 'sparkle', 'doubleBeep', 'urgent']) {
    const { alerts, tones, levels } = setup();
    await alerts.play(name, 50);
    patterns.add(JSON.stringify(tones.map(t => [t.frequency.value, t.startAt, t.type])));
    assert.ok(tones.every(t => t.frequency.value > 0 && t.stopAt > t.startAt && t.stopAt < 2));
    assert.ok(levels.every(level => level === 0.1));
    alerts.dispose();
  }
  assert.equal(patterns.size, 6);
});

test('duration repeats the tone within the selected limit and previews can be stopped', async () => {
  const { alerts, tones } = setup();
  await alerts.play('chime', 70, 5);
  assert.ok(tones.length > 2);
  const latestStop = Math.max(...tones.map(t => t.stopAt));
  assert.ok(latestStop > 4 && latestStop <= 5);
  alerts.stop();
  assert.ok(tones.every(t => t.stopAt === undefined));
  alerts.dispose();
});

test('once plays the full selected pattern without repetition', async () => {
  for (const [name, count] of [['chime', 2], ['bell', 3], ['ping', 1], ['doorbell', 2], ['soft', 2], ['marimba', 3], ['sparkle', 4], ['doubleBeep', 2], ['urgent', 4]]) {
    const { alerts, tones } = setup();
    await alerts.play(name, 70, 0);
    assert.equal(tones.length, count, name);
    assert.ok(tones.every(t => t.stopAt > t.startAt));
    alerts.dispose();
  }
});
