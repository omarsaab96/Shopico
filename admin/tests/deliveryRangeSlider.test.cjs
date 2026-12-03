const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function setup(disabled = false, dir = "ltr") {
  let ranges = [{ upToKm: 1, price: 0 }, { upToKm: 3, price: 15 }, { upToKm: null, price: 20 }];
  const hooks = []; let cursor = 0;
  const react = {
    useState(initial) { const i = cursor++; if (!(i in hooks)) hooks[i] = typeof initial === 'function' ? initial() : initial; return [hooks[i], value => { hooks[i] = typeof value === 'function' ? value(hooks[i]) : value; }]; },
    useRef(initial) { const i = cursor++; return hooks[i] ||= { current: initial }; },
    useEffect() {},
  };
  const sandbox = { exports: {}, performance: { now: () => 0 }, require(name) {
    if (name === './DeliveryPricingSummary') return { __esModule: true, default: () => null };
    if (name === 'react') return react;
    if (name.includes('I18nContext')) return { useI18n: () => ({ t: key => key, dir }) };
    return require(name);
  } };
  const source = fs.readFileSync(require('node:path').join(__dirname, '../src/components/DeliveryRangeSlider.tsx'), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText, sandbox);
  function elements(node) { if (Array.isArray(node)) return node.flatMap(elements); if (!node || typeof node !== 'object' || !node.props) return []; return [node, ...elements(node.props.children)]; }
  const render = () => { cursor = 0; return elements(sandbox.exports.default({ ranges, disabled, onChange: next => { ranges = next; } })); };
  const find = predicate => render().find(predicate);
  return { render, find, ranges: () => ranges };
}

test('slider shows finite limits and an infinity section with its own price', () => {
  const ui = setup();
  assert.equal(ui.render().filter(e => e.props.role === 'slider').length, 2);
  const sections = ui.render().filter(e => e.props.className?.startsWith('delivery-slider-section'));
  assert.equal(sections.length, 3);
  sections[2].props.onClick();
  assert.equal(ui.find(e => e.props.id === 'delivery-slider-limit'), undefined);
  const price = ui.find(e => e.props.id === 'delivery-slider-price-2');
  assert.equal(price.props.value, 20);
  price.props.onChange({ target: { value: '25' } });
  assert.equal(ui.ranges()[2].price, 25);
  assert.equal(ui.ranges()[1].price, 15);
  assert.equal(ui.render().filter(e => e.props.className === 'delivery-slider-price-input').length, 3);
});

test('keyboard moves limits without crossing neighboring points', () => {
  const ui = setup();
  const point = () => ui.render().filter(e => e.props.role === 'slider')[0];
  point().props.onKeyDown({ key: 'ArrowRight', shiftKey: true, preventDefault() {} });
  assert.equal(ui.ranges()[0].upToKm, 2);
  point().props.onKeyDown({ key: 'End', preventDefault() {} });
  assert.ok(ui.ranges()[0].upToKm < 3);
  point().props.onKeyDown({ key: 'Home', preventDefault() {} });
  assert.ok(ui.ranges()[0].upToKm > 0);
});

test('dragging maps the pointer to distance and preserves range prices', () => {
  const ui = setup();
  ui.find(e => e.props.className === 'delivery-slider-track').props.ref.current = { getBoundingClientRect: () => ({ left: 0, width: 1000 }) };
  const point = () => ui.render().filter(e => e.props.role === 'slider')[0];
  const target = { setPointerCapture() {}, hasPointerCapture: () => true, releasePointerCapture() {} };
  point().props.onPointerDown({ button: 0, pointerId: 1, currentTarget: target });
  point().props.onPointerMove({ clientX: 352, pointerId: 1, currentTarget: target });
  assert.equal(ui.ranges()[0].upToKm, 2);
  assert.equal(ui.ranges()[0].price, 0);
  point().props.onPointerUp({ pointerId: 1, currentTarget: target });
});

test('clicking the bar adds a point at the clicked distance; right-click removes it', () => {
  const ui = setup();
  const bar = () => ui.find(e => e.props.className === 'delivery-slider-track');
  bar().props.ref.current = { getBoundingClientRect: () => ({ left: 0, width: 1000 }) };
  bar().props.onClick({ clientX: 352 });
  assert.equal(ui.ranges().length, 4);
  assert.equal(ui.ranges()[1].upToKm, 2);
  assert.equal(ui.ranges()[1].price, 15);
  assert.equal(ui.ranges()[2].price, 15);
  assert.equal(ui.ranges()[3].upToKm, null);
  let prevented = false;
  ui.render().filter(e => e.props.role === 'slider')[1].props.onContextMenu({ preventDefault() { prevented = true; }, stopPropagation() {} });
  assert.equal(prevented, true);
  assert.equal(ui.ranges().length, 3);
  assert.equal(ui.ranges()[2].upToKm, null);
});

test('price and point clicks do not bubble into adding new points', () => {
  const ui = setup();
  let stopped = 0;
  ui.find(e => e.props.id === 'delivery-slider-price-0').props.onClick({ stopPropagation() { stopped++; } });
  ui.find(e => e.props.role === 'slider').props.onClick({ stopPropagation() { stopped++; } });
  assert.equal(stopped, 2);
  assert.equal(ui.ranges().length, 3);
});

test('keyboard can add and delete points; duplicate limits are ignored', () => {
  const ui = setup();
  const bar = ui.find(e => e.props.className === 'delivery-slider-track');
  const target = {};
  bar.props.onKeyDown({ key: 'Enter', target, currentTarget: target, preventDefault() {} });
  assert.equal(ui.ranges()[0].upToKm, 0.5);
  ui.find(e => e.props.role === 'slider').props.onKeyDown({ key: 'Delete', preventDefault() {} });
  assert.equal(ui.ranges()[0].upToKm, 1);
  const currentBar = ui.find(e => e.props.className === 'delivery-slider-track');
  currentBar.props.ref.current = { getBoundingClientRect: () => ({ left: 0, width: 1000 }) };
  currentBar.props.onClick({ clientX: 176 });
  assert.equal(ui.ranges().length, 3);
});

test('view-only users cannot move a limit', () => {
  const ui = setup(true);
  const point = ui.find(e => e.props.role === 'slider');
  assert.equal(point.props.disabled, true);
  point.props.onKeyDown({ key: 'ArrowRight', preventDefault() {} });
  assert.equal(ui.ranges()[0].upToKm, 1);
});

test('dragging the last point at the right edge expands past 5 and 10 km', () => {
  const ui = setup();
  ui.find(e => e.props.className === 'delivery-slider-track').props.ref.current = { getBoundingClientRect: () => ({ left: 0, width: 1000 }) };
  const point = () => ui.render().filter(e => e.props.role === 'slider')[1];
  const target = { setPointerCapture() {}, hasPointerCapture: () => true, releasePointerCapture() {} };
  point().props.onPointerDown({ button: 0, clientX: 528, pointerId: 1, currentTarget: target });
  for (let i = 0; i < 40; i++) point().props.onPointerMove({ clientX: 880, pointerId: 1, currentTarget: target });
  assert.ok(ui.ranges()[1].upToKm > 10);
  assert.equal(ui.ranges()[0].upToKm, 1);
  assert.equal(ui.ranges()[1].price, 15);
  assert.equal(ui.ranges()[2].upToKm, null);
  point().props.onPointerUp({ pointerId: 1, currentTarget: target });
});

test('repeated edge dragging stops at 300 km while the final range stays unlimited', () => {
  const ui = setup();
  ui.render().filter(e => e.props.role === 'slider')[1].props.onClick({ stopPropagation() {} });
  ui.find(e => e.props.className === 'delivery-slider-track').props.ref.current = { getBoundingClientRect: () => ({ left: 0, width: 1000 }) };
  const point = () => ui.render().filter(e => e.props.role === 'slider')[1];
  const target = { setPointerCapture() {}, hasPointerCapture: () => true };
  point().props.onPointerDown({ button: 0, clientX: 880, pointerId: 1, currentTarget: target });
  for (let i = 0; i < 300; i++) point().props.onPointerMove({ clientX: 1000, pointerId: 1, currentTarget: target });
  assert.equal(ui.ranges()[1].upToKm, 300);
  assert.equal(ui.ranges()[2].upToKm, null);
  assert.equal(ui.ranges()[2].price, 20);
});

test('currency appears beside every inline price', () => {
  const ui = setup();
  const fields = ui.render().filter(e => e.props.className === 'delivery-slider-price-field');
  const currencies = ui.render().filter(e => e.props.className === 'delivery-slider-currency');
  assert.equal(fields.length, 3);
  assert.equal(currencies.length, 3);
  assert.equal(currencies[0].props.children, 'SYP');
  assert.equal(currencies[1].props.children, 'SYP');
  assert.equal(currencies[2].props.children, 'SYP');
  const rateLabels = ui.render().filter(e => e.props.className === 'delivery-slider-rate-label');
  assert.equal(rateLabels.length, 1);
  assert.equal(rateLabels[0].props.children, 'delivery.perAdditionalKm');
});

test('Enter in a price input commits focus without submitting settings or adding a point', () => {
  const ui = setup();
  let prevented = false, stopped = false, blurred = false;
  ui.find(e => e.props.id === 'delivery-slider-price-0').props.onKeyDown({
    key: 'Enter', preventDefault() { prevented = true; }, stopPropagation() { stopped = true; },
    currentTarget: { blur() { blurred = true; } },
  });
  assert.equal(prevented, true);
  assert.equal(stopped, true);
  assert.equal(blurred, true);
  assert.equal(ui.ranges().length, 3);
});

test('splitting the final section creates a flat price and keeps the additional kilometre rate', () => {
  const ui = setup();
  const bar = ui.find(e => e.props.className === 'delivery-slider-track');
  bar.props.ref.current = { getBoundingClientRect: () => ({ left: 0, width: 1000 }) };
  bar.props.onClick({ clientX: 704 });
  assert.equal(ui.ranges()[2].upToKm, 4);
  assert.equal(ui.ranges()[2].price, 35);
  assert.equal(ui.ranges()[3].price, 20);
  assert.equal(ui.ranges()[3].upToKm, null);
});

test('RTL mirrors the axis, click placement, dragging and physical arrow keys', () => {
  const ui = setup(false, 'rtl');
  assert.equal(ui.find(e => e.props.className === 'delivery-slider-axis').props.dir, 'rtl');
  const bar = () => ui.find(e => e.props.className === 'delivery-slider-track');
  bar().props.ref.current = { getBoundingClientRect: () => ({ left: 0, width: 1000 }) };
  bar().props.onClick({ clientX: 648 });
  assert.equal(ui.ranges()[1].upToKm, 2);
  const point = () => ui.render().filter(e => e.props.role === 'slider')[0];
  assert.equal(point().props.style.insetInlineStart, '17.6%');
  point().props.onKeyDown({ key: 'ArrowLeft', preventDefault() {} });
  assert.equal(ui.ranges()[0].upToKm, 1.1);
  point().props.onKeyDown({ key: 'ArrowRight', preventDefault() {} });
  assert.equal(ui.ranges()[0].upToKm, 1);
  const target = { setPointerCapture() {}, hasPointerCapture: () => true };
  point().props.onPointerDown({ button: 0, clientX: 824, pointerId: 1, currentTarget: target });
  point().props.onPointerMove({ clientX: 736, pointerId: 1, currentTarget: target });
  assert.equal(ui.ranges()[0].upToKm, 1.5);
});

test('RTL expands toward the left while keeping the 300 km cap and infinity section', () => {
  const ui = setup(false, 'rtl');
  ui.find(e => e.props.className === 'delivery-slider-track').props.ref.current = { getBoundingClientRect: () => ({ left: 0, width: 1000 }) };
  const point = () => ui.render().filter(e => e.props.role === 'slider')[1];
  const target = { setPointerCapture() {}, hasPointerCapture: () => true };
  point().props.onPointerDown({ button: 0, clientX: 472, pointerId: 1, currentTarget: target });
  for (let i = 0; i < 300; i++) point().props.onPointerMove({ clientX: 0, pointerId: 1, currentTarget: target });
  assert.equal(ui.ranges()[1].upToKm, 300);
  assert.equal(ui.ranges()[2].upToKm, null);
});
