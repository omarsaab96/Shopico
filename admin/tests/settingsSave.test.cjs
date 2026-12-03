const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function setup(response) {
  const settings = { _id: 'settings', deliveryRanges: [{ upToKm: 1, price: 0 }, { upToKm: null, price: 15 }], membershipThresholds: { silver: 1, gold: 2, platinum: 3, diamond: 4 } };
  const hooks = []; hooks[0] = settings; hooks[1] = []; hooks[7] = false;
  let cursor = 0;
  const react = {
    useState(initial) { const i = cursor++; if (!(i in hooks)) hooks[i] = initial; return [hooks[i], value => { hooks[i] = typeof value === 'function' ? value(hooks[i]) : value; }]; },
    useRef: initial => ({ current: initial }), useEffect() {},
  };
  const sandbox = { exports: {}, require(name) {
    if (name === 'react') return react;
    if (name === 'react/jsx-runtime') return require(name);
    if (name.includes('api/client')) return { updateSettings: async () => response };
    if (name.includes('I18nContext')) return { useI18n: () => ({ t: key => key, lang: 'en' }) };
    if (name.includes('usePermissions')) return { usePermissions: () => ({ can: () => true }) };
    if (name.includes('BranchContext')) return { useBranch: () => ({ selectedBranchId: 'branch' }) };
    return { __esModule: true, default: () => null };
  } };
  const source = fs.readFileSync(require('node:path').join(__dirname, '../src/pages/Settings.tsx'), 'utf8').replaceAll('import.meta.env', '({})');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText, sandbox);
  function elements(node) { if (Array.isArray(node)) return node.flatMap(elements); if (!node || typeof node !== 'object' || !node.props) return []; return [node, ...elements(node.props.children)]; }
  const render = () => { cursor = 0; return elements(sandbox.exports.default()); };
  return { render, original: settings, settings: () => hooks[0], error: () => hooks[6] };
}

test('phone validation pattern compiles with Unicode sets and accepts formatted phone numbers', () => {
  const ui = setup({});
  const phone = ui.render().find(e => e.props.id === 'supportPhoneField');
  const pattern = new RegExp(`^(?:${phone.props.pattern})$`, 'v');
  assert.equal(pattern.test('+963 (11) 123-4567'), true);
  assert.equal(pattern.test('123ABC'), false);
});

test('a save response missing ranges keeps the slider data and shows a save error', async () => {
  const ui = setup({ _id: 'settings' });
  await ui.render().find(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(ui.settings(), ui.original);
  assert.equal(ui.settings().deliveryRanges.length, 2);
  assert.equal(ui.error(), 'delivery.saveFailed');
});

test('a confirmed save keeps returned delivery ranges visible', async () => {
  const saved = { _id: 'settings', deliveryRanges: [{ upToKm: null, price: 25 }] };
  const ui = setup(saved);
  await ui.render().find(e => e.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(ui.settings(), saved);
  assert.equal(ui.error(), '');
});
