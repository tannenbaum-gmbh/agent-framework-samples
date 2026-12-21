import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));

function presentation() {
  const elements = new Map();
  const documentEvents = {};
  function element() {
    return {
      listeners: {},
      attributes: {},
      writes: 0,
      set innerHTML(value) { this.markup = value; this.writes++; },
      get innerHTML() { return this.markup; },
      addEventListener(name, callback) { this.listeners[name] = callback; },
      setAttribute(name, value) { this.attributes[name] = value; },
      querySelectorAll() { return this.buttons; },
    };
  }
  const buttons = Array.from({ length: 6 }, (_, index) => {
    const button = element();
    button.dataset = { index: String(index) };
    button.closest = () => button;
    return button;
  });
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, element());
      const result = elements.get(id);
      if (id === 'chapters') result.buttons = buttons;
      return result;
    },
    addEventListener(name, callback) { documentEvents[name] = callback; },
  };
  const context = vm.createContext({ document });
  vm.runInContext(script, context);
  return {
    elements, buttons, context,
    select(index) {
      elements.get('chapters').listeners.click({ target: buttons[index] });
    },
    key(key, overrides = {}) {
      const event = {
        key, defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; },
        ...overrides,
      };
      documentEvents.keydown(event);
      return event;
    },
  };
}

test('all note headings and explanatory bodies render, including the Learn anchor', () => {
  const app = presentation();
  const notes = vm.runInContext('chapters.map(chapter => chapter.notes)', app.context);
  notes.forEach((chapterNotes, index) => {
    app.select(index);
    const rendered = app.elements.get('notes').innerHTML;
    for (const [, heading, body] of chapterNotes) {
      assert.ok(rendered.includes(`<h2>${heading}</h2>`));
      assert.ok(rendered.includes(`<p>${body}</p>`));
    }
  });
  app.select(3);
  assert.match(app.elements.get('notes').innerHTML, /href="https:\/\/learn\.microsoft\.com\/azure\/foundry\/agents\/concepts\/capability-hosts#/);
});

test('chapter selection and keyboard navigation preserve the navigation elements', () => {
  const app = presentation();
  const navigation = app.elements.get('chapters');
  app.select(2);
  assert.equal(app.buttons[2].attributes['aria-current'], 'step');
  app.key('ArrowRight');
  assert.equal(app.buttons[3].attributes['aria-current'], 'step');
  assert.equal(navigation.writes, 1, 'navigation must not replace its focused button');
});

test('only handled unmodified navigation keys prevent browser defaults', () => {
  const app = presentation();
  for (const key of ['End', 'Home', 'ArrowRight', 'ArrowLeft']) {
    assert.equal(app.key(key).defaultPrevented, true);
  }
  assert.equal(app.key('Tab').defaultPrevented, false);
  assert.equal(app.key('End', { ctrlKey: true }).defaultPrevented, false);
  app.elements.get('sources-dialog').open = true;
  assert.equal(app.key('End').defaultPrevented, false);
});
