const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const crypto = require('node:crypto');
function setup({ confirmed = true, failFirst = false, user = { role: 'admin' } } = {}) {
  const hooks = []; let cursor = 0; const calls = []; let attempts = 0;
  const react = {
    useState(initial) { const i = cursor++; if (!(i in hooks)) hooks[i] = typeof initial === 'function' ? initial() : initial; return [hooks[i], value => { hooks[i] = typeof value === 'function' ? value(hooks[i]) : value; }]; },
    useRef(initial) { const i = cursor++; return hooks[i] ||= { current: initial }; }, useEffect() {},
  };
  const api = {
    get: async () => ({ data: { data: [] } }),
    post: async (path, body) => {
      calls.push({ path, body });
      if (path.endsWith('/preview')) return { data: { data: { count: 1 } } };
      if (failFirst && attempts++ === 0) throw new Error('Network failed');
      return { data: { data: { queued: true } } };
    },
  };
  const sandbox = { exports: {}, crypto, require(name) {
    if (name.includes('campaignHistoryPolling')) return { pollCampaignHistory: () => () => {} };
    if (name === 'react') return react;
    if (name === 'react/jsx-runtime') return require(name);
    if (name.includes('api/client')) return { __esModule: true, default: api };
    if (name.includes('I18nContext')) return { useI18n: () => ({ t: key => key, lang: 'en' }) };
    if (name.includes('AuthContext')) return { useAuth: () => ({ user }) };
    if (name.includes('BranchContext')) return { useBranch: () => ({ selectedBranchId: 'branch' }) };
    if (name.includes('confirmation')) return { confirmAction: async () => confirmed };
    return { __esModule: true, default: () => null };
  } };
  const source = fs.readFileSync(require('node:path').join(__dirname, '../src/pages/NotificationCampaigns.tsx'), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText, sandbox);
  function elements(node) { if (Array.isArray(node)) return node.flatMap(elements); if (!node || typeof node !== 'object' || !node.props) return []; return [node, ...elements(node.props.children)]; }
  const render = () => { cursor = 0; const wrapper = sandbox.exports.default(); return elements(wrapper.type(wrapper.props)); };
  const find = predicate => render().find(predicate);
  const fill = () => {
    find(e => e.type === 'input' && e.props.dir === 'ltr').props.onChange({ target: { value: 'Title' } });
    find(e => e.type === 'textarea' && e.props.dir === 'ltr').props.onChange({ target: { value: 'Message' } });
  };
  const preview = async () => { find(e => e.type === 'button' && e.props.children === 'campaign.previewAudience').props.onClick(); await new Promise(resolve => setImmediate(resolve)); };
  const submit = () => find(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
  return { calls, find, fill, preview, submit };
}
test('managers need the send notification permission to open the composer', () => {
  assert.equal(setup({ user: { role: 'manager', permissions: [] } }).find(e => e.type === 'form'), undefined);
  assert.ok(setup({ user: { role: 'manager', permissions: ['notifications:send'] } }).find(e => e.type === 'form'));
});

test('sending requires an audience preview and explicit confirmation', async () => {
  const ui = setup({ confirmed: false }); ui.fill();
  assert.equal(ui.find(e => e.props.type === 'submit').props.disabled, true);
  await ui.preview();
  assert.equal(ui.find(e => e.props.type === 'submit').props.disabled, false);
  await ui.submit();
  assert.equal(ui.calls.filter(call => call.path === '/notification-campaigns').length, 0);
});
test('changing the audience invalidates the preview', async () => {
  const ui = setup(); ui.fill(); await ui.preview();
  ui.find(e => e.type === 'button' && e.props.children === 'campaign.audience.CART').props.onClick();
  assert.equal(ui.find(e => e.props.type === 'submit').props.disabled, true);
});
test('send failures reuse the same request id on retry', async () => {
  const ui = setup({ failFirst: true }); ui.fill(); await ui.preview(); await ui.submit();
  await ui.preview(); await ui.submit();
  const sends = ui.calls.filter(call => call.path === '/notification-campaigns');
  assert.equal(sends.length, 2);
  assert.equal(sends[0].body.requestId, sends[1].body.requestId);
  assert.equal(sends[0].body.expectedCount, 1);
});

test('the selected app page is included in the queued notification', async () => {
  const ui = setup(); ui.fill(); await ui.preview();
  ui.find(e => e.props.id === 'notification-tap-page').props.onChange({ target: { value: 'cart' } });
  await ui.submit();
  const send = ui.calls.find(call => call.path === '/notification-campaigns');
  assert.equal(send.body.action.kind, 'PAGE');
  assert.equal(send.body.action.page, 'cart');
});
test('product and category actions require a selected destination', async () => {
  const ui = setup(); ui.fill(); await ui.preview();
  for (const kind of ['PRODUCT', 'CATEGORY']) {
    ui.find(e => e.props.id === 'notification-tap-action').props.onChange({ target: { value: kind } });
    assert.equal(ui.find(e => e.props.type === 'submit').props.disabled, true);
    await ui.submit();
  }
  assert.equal(ui.calls.filter(call => call.path === '/notification-campaigns').length, 0);
});
test('changing the tap destination after a failed send uses a fresh request id', async () => {
  const ui = setup({ failFirst: true }); ui.fill(); await ui.preview(); await ui.submit();
  ui.find(e => e.props.id === 'notification-tap-page').props.onChange({ target: { value: 'wallet' } });
  await ui.preview(); await ui.submit();
  const sends = ui.calls.filter(call => call.path === '/notification-campaigns');
  assert.notEqual(sends[0].body.requestId, sends[1].body.requestId);
  assert.equal(sends[1].body.action.page, 'wallet');
});

test('audiences use coupon-style tabs and membership checkboxes support multiple levels', async () => {
  const ui = setup(); ui.fill();
  ui.find(e => e.type === 'button' && e.props.children === 'campaign.audience.LEVELS').props.onClick();
  assert.equal(ui.find(e => e.props.children === 'campaign.previewAudience').props.disabled, true);
  const picker = ui.find(e => e.props.searchPlaceholder === 'campaign.searchLevels');
  assert.equal(picker.props.items.length, 5);
  picker.props.onChange(['Gold', 'Silver']);
  await ui.preview(); await ui.submit();
  const send = ui.calls.find(call => call.path === '/notification-campaigns');
  assert.equal(send.body.audience.kind, 'LEVELS');
  assert.deepEqual(Array.from(send.body.audience.levels), ['Gold', 'Silver']);
});
test('selected customer audiences require a selection and send all chosen IDs', async () => {
  const ui = setup(); ui.fill();
  ui.find(e => e.type === 'button' && e.props.children === 'campaign.audience.USERS').props.onClick();
  assert.equal(ui.find(e => e.props.children === 'campaign.previewAudience').props.disabled, true);
  ui.find(e => e.props.searchPlaceholder === 'campaign.searchCustomer').props.onChange(['64a000000000000000000002', '64a000000000000000000001']);
  await ui.preview(); await ui.submit();
  const send = ui.calls.find(call => call.path === '/notification-campaigns');
  assert.equal(send.body.audience.kind, 'USERS');
  assert.deepEqual(Array.from(send.body.audience.userIds), ['64a000000000000000000001', '64a000000000000000000002']);
});
test('changing membership selections invalidates the previous audience preview', async () => {
  const ui = setup(); ui.fill();
  ui.find(e => e.type === 'button' && e.props.children === 'campaign.audience.LEVELS').props.onClick();
  const picker = () => ui.find(e => e.props.searchPlaceholder === 'campaign.searchLevels');
  picker().props.onChange(['Gold']); await ui.preview();
  assert.equal(ui.find(e => e.props.type === 'submit').props.disabled, false);
  picker().props.onChange(['Gold', 'Silver']);
  assert.equal(ui.find(e => e.props.type === 'submit').props.disabled, true);
});
