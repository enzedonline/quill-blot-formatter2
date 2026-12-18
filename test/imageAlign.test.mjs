import assert from 'node:assert/strict';
import test from 'node:test';
import { ClassAttributor, Scope } from 'parchment';
import { createImageAlignAttributor } from '../src/actions/align/AlignFormats.ts';

// Smallest DOM the attributor touches. No DOM library in this repo.
class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.attrs = new Map();
    this.childNodes = [];
    this.dataset = {};
    this.parentElement = null;
    this.style = {
      props: new Map(),
      setProperty(name, value) { this.props.set(name, value); },
      removeProperty(name) { this.props.delete(name); },
      getPropertyValue(name) { return this.props.get(name) ?? ''; },
    };
    this.classList = {
      el: this,
      tokens() { return (this.el.getAttribute('class') || '').split(/\s+/).filter(Boolean); },
      add(name) {
        const tokens = this.tokens();
        if (!tokens.includes(name)) {
          tokens.push(name);
          this.el.setAttribute('class', tokens.join(' '));
        }
      },
      remove(name) {
        this.el.setAttribute('class', this.tokens().filter((token) => token !== name).join(' '));
      },
      get length() { return this.tokens().length; },
    };
  }

  get firstChild() { return this.childNodes[0] ?? null; }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  removeAttribute(name) { this.attrs.delete(name); }
  appendChild(child) {
    child.parentElement = this;
    this.childNodes.push(child);
    return child;
  }

  querySelector(selector) {
    // Fail loudly instead of returning a wrong answer for a selector we did not build.
    if (selector !== 'img') throw new Error(`stub querySelector supports only 'img', got '${selector}'`);
    for (const child of this.childNodes) {
      if (child.tagName === 'IMG') return child;
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
}

class FakeSpanElement extends FakeElement {
  constructor() { super('SPAN'); }
}

class FakeImageElement extends FakeElement {
  constructor() {
    super('IMG');
    this.complete = true;
    this.naturalWidth = 300;
  }
}

globalThis.HTMLElement = FakeElement;
globalThis.HTMLSpanElement = FakeSpanElement;
globalThis.HTMLImageElement = FakeImageElement;

const QuillStub = {
  import(name) {
    if (name !== 'parchment') throw new Error(`unexpected import: ${name}`);
    return { ClassAttributor, Scope };
  },
  find() { return null; },
};

const ImageAlign = createImageAlignAttributor(QuillStub);

function alignedSpan() {
  const span = new FakeSpanElement();
  span.setAttribute('class', 'ql-image-align-center');
  return span;
}

// Quill merges and empties nested span wrappers, so add can be called on a
// wrapper with no image. Parchment reads the boolean, it must not throw.
test('add on a span wrapper with no image returns false and changes nothing', () => {
  const span = alignedSpan();
  assert.equal(new ImageAlign().add(span, { align: 'left', title: 'caption' }), false);
  assert.equal(span.getAttribute('class'), 'ql-image-align-center');
  assert.equal(span.getAttribute('contenteditable'), null);
  assert.equal(span.getAttribute('data-title'), null);
  assert.equal(span.getAttribute('data-relative-size'), null);
});

// Same wrapper, string value. This is a separate dereference in add.
test('add on a span wrapper with no image returns false for a string value', () => {
  const span = alignedSpan();
  assert.equal(new ImageAlign().add(span, 'right'), false);
  assert.equal(span.getAttribute('class'), 'ql-image-align-center');
  assert.equal(span.getAttribute('data-relative-size'), null);
});

test('add still aligns a span wrapper that holds an image', () => {
  const span = new FakeSpanElement();
  const image = span.appendChild(new FakeImageElement());
  assert.equal(new ImageAlign().add(span, { align: 'center', title: 'caption' }), true);
  assert.equal(span.getAttribute('class'), 'ql-image-align-center');
  assert.equal(span.getAttribute('contenteditable'), 'false');
  assert.equal(span.getAttribute('data-title'), 'caption');
  assert.equal(span.getAttribute('data-relative-size'), 'false');
  assert.equal(image.dataset.blotAlign, 'center');
  assert.equal(image.getAttribute('width'), '300px');
  assert.equal(span.style.getPropertyValue('--resize-width'), '300px');
});

test('add still aligns a span wrapper for a string value', () => {
  const span = new FakeSpanElement();
  const image = span.appendChild(new FakeImageElement());
  image.setAttribute('width', '50%');
  assert.equal(new ImageAlign().add(span, 'right'), true);
  assert.equal(span.getAttribute('class'), 'ql-image-align-right');
  assert.equal(span.getAttribute('data-relative-size'), 'true');
  assert.equal(image.dataset.blotAlign, 'right');
});

test('value reports the format of an aligned image', () => {
  const span = new FakeSpanElement();
  const image = span.appendChild(new FakeImageElement());
  span.setAttribute('class', 'ql-image-align-center');
  image.setAttribute('title', 'caption');
  image.setAttribute('width', '240px');
  assert.deepEqual(new ImageAlign().value(span), {
    align: 'center',
    title: 'caption',
    width: '240px',
    contenteditable: 'false',
    relativeSize: 'false',
  });
});
