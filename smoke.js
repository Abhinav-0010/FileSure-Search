// Run with node smoke.js after building. Exercise the page script with a small simulated document.
const assert = require('node:assert/strict'),
  fs = require('node:fs');
// Read the standalone page so the checks use the same embedded data and engine as visitors.
const html = fs.readFileSync('FileSure-Search-v5.1.html', 'utf8');

// Model the parts of a browser element that the page reads or changes during these tests.
class Element {
  constructor(tag) {
    Object.assign(this, {
      tag,
      children: [],
      value: '',
      dataset: {},
      validity: { valid: true },
      style: { setProperty() {} },
      classList: { toggle() {} },
      textContent: '',
    });
  }

  // Replacing markup clears old content. The mock only tracks nodes added by the page script.
  set innerHTML(value) {
    this.replaceChildren();
  }
  replaceChildren() {
    this.children = [];
    this.textContent = '';
  }

  // Both result rows and dropdown options become child nodes.
  append(e) {
    this.children.push(e);
  }
  add(e) {
    this.append(e);
  }
  setAttribute(k, v) {
    this[k] = v;
  }

  // Focus, dialogs and scrolling require a real browser for visual checks.
  focus() {}
  blur() {}
  showModal() {}
  close() {}
  scrollIntoView() {}
}

// Use one mock element per ID so event handlers and assertions see the same objects.
const nodes = {},
  document = {
    getElementById: (id) => (nodes[id] ??= new Element()),
    createElement: (k) => new Element(k),
    querySelectorAll: () => [],
    querySelector: () => new Element(),
  };

// Collect IDs from the HTML before running the script. This catches references to missing controls.
for (const [, id] of html.matchAll(/ id="([^"]+)"/g)) {
  nodes[id] = new Element();
}

// Check each literal $(...) lookup against the IDs declared by the template.
const script = html.split('<script>')[1].split('</script>')[0];
for (const [, id] of script.matchAll(/\$\('([^']+)'\)/g)) {
  assert(nodes[id], id);
}

// Run the page script with simulated browser APIs and no previously saved companies.
new Function('document', 'Option', 'matchMedia', 'localStorage', script)(
  document,
  Element,
  () => ({ addEventListener() {} }),
  {
    getItem() {
      return null;
    },
    setItem() {},
  }
);

// Simulate entering text and submitting the form, then check the count shown to the visitor.
const n = nodes;
const query = (q) => {
  n.q.value = q;
  n.form.onsubmit({ preventDefault() {} });
};
const count = (x) => assert.equal(n.count.textContent, '(' + x + ')');

// The first page displays 12 of 600 records. The next page must start at record 13.
count(600);
assert.equal(n.list.children.length, 12);
n.next.onclick();
assert(n.bounds.textContent.startsWith('13'));

// Selecting the suggested state spelling should preserve all 70 results.
query('uttr pardesh');
count(70);
n.fixes.children[1].onclick();
count(70);

// Click the alternatives button in the empty view to reveal the 59 weaker matches.
query('aero');
count(0);
n.empty.children[2].onclick();
count(59);

// A long paste should show the 100-character limit and no results.
query('a'.repeat(600));
count(0);
assert(n.empty.children[1].textContent.includes('100'));

// Choose a conflicting state, then click the recovery button to restore all seven name matches.
query('Manthan Logistics');
n.state.value = 'Delhi';
n.state.onchange();
count(0);
n.empty.children[2].onclick();
count(7);

// A custom minimum greater than the maximum should leave the result list empty.
n.reset.onclick();
n.preset.value = 'custom';
n.preset.onchange();
n.minimum.value = '9000';
n.maximum.value = '500';
n.minimum.oninput();
count(0);

// Bookmark the first row and switch to the saved view. Only that company should remain.
n.reset.onclick();
n.list.children[0].children.at(-1).onclick();
n.saved.onclick();
count(1);

// Click the name inside the saved row and verify that the details dialog has content.
n.list.children[0].children[0].children[1].children[0].onclick();
assert(n.detail.children.length > 1);

// Home exits the saved view and restores the full directory.
n.home.onclick();
count(600);
console.log('UI logic passed');
