import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { installMotion } from '../public/motion.js';
import { dashboard } from '../public/pages.js';
import { sampleHouse, reportFor } from './fixtures.mjs';

// Simulate layout and media events at exact boundaries without timers or a browser dependency.
function element(parentElement) {
  const classes = new Set(), styles = new Map(), listeners = new Map();
  return {
    parentElement, classes, styles, listeners,
    classList: {
      add: key => classes.add(key),
      remove: (...keys) => keys.forEach(k => classes.delete(k)),
      toggle: (key, on) => on ? classes.add(key) : classes.delete(key),
      contains: key => classes.has(key)
    },
    style: {
      setProperty: (key, value) => styles.set(key, value),
      removeProperty: key => styles.delete(key)
    },
    closest(selector) {
      if ([...classes].some(key => selector.includes('.' + key))) return this;
      return parentElement?.closest(selector);
    },
    addEventListener: (type, fn) => listeners.set(type, fn),
    emit: (type, event = {}) => listeners.get(type)(event)
  };
}

function scene({reduced = false, canObserve = true} = {}) {
  const root = element(), header = element(), media = element(), view = element();
  const list = element(root), other = element(root), items = [element(list), element(list), element(other)];
  const instances = [];
  root.querySelectorAll = selector => selector.startsWith('.reveal-pending') ?
    items.filter(n => n.closest(selector)) : items;
  media.matches = reduced;
  view.matchMedia = () => media;
  view.scrollY = 0;
  if (canObserve) view.IntersectionObserver = class {
    targets = new Set();
    constructor(notify, options) {
      this.notify = notify;
      this.threshold = options.threshold;
      instances.push(this);
    }
    observe(node) { this.targets.add(node); }
    unobserve(node) { this.targets.delete(node); }
    disconnect() { this.targets.clear(); }
  };
  const motion = installMotion(root, header, view);
  motion.mount();
  return { root, header, media, view, items, motion, instances, observer:instances[0] };
}
const entry = (target, intersectionRatio, height = 200) => ({
  target, isIntersecting:intersectionRatio > 0, intersectionRatio,
  rootBounds:{height:600}, boundingClientRect:{height}
});

test('a group enters once at 15%, staggers by 80ms, and releases the observer', () => {
  const {root, items:[a,b,c], observer} = scene();
  assert.equal(observer.threshold, .15);
  observer.notify([entry(a,.1499),entry(b,0)]);
  assert.ok(a.classes.has('reveal-pending'));
  assert.equal(observer.targets.size, 3);
  observer.notify([entry(a,.15),entry(b,.9),entry(c,.2)]);
  assert.deepEqual([a,b,c].map(n=>n.styles.get('--reveal-delay')), ['0ms','80ms','0ms']);
  assert.equal(observer.targets.size, 0);
  root.emit('animationend', {target:a, animationName:'reveal'});
  observer.notify([entry(a,0),entry(a,1)]);
  assert.deepEqual([...a.classes], []);
  assert.equal(a.styles.size, 0);
});

test('keyboard focus, long sections and a change to reduced motion cannot strand hidden content', () => {
  const {root, media, items:[a,b,c], observer} = scene();
  root.emit('focusin',{target:element(a)});
  observer.notify([entry(a,.9),entry(b,.1,5000),entry(c,.2)]);
  assert.equal(a.classes.size, 0);
  assert.equal(b.classes.size, 0);
  assert.ok(c.classes.has('revealing'));
  media.matches = true;
  media.emit('change');
  assert.equal(c.styles.size, 0);
  assert.equal(c.classes.size, 0);
  assert.equal(observer.targets.size, 0);
});

test('navigation compacts strictly after 80px, including when motion is reduced or observer is absent', () => {
  for (const option of [{reduced:true},{canObserve:false}]) {
    const {header, view, items, instances} = scene(option);
    for (const y of [80,81,1080,80,0]) {
      view.scrollY = y;
      view.emit('scroll');
      assert.equal(header.classes.has('is-compact'), y>80);
    }
    assert.equal(instances.length,0);
    assert.ok(items.every(node => node.classes.size === 0));
  }
});

test('filter and route changes release discarded elements without restarting their animations', () => {
  const {items, motion, observer, instances} = scene();
  motion.clear({querySelectorAll:()=>[items[0]]});
  assert.equal(observer.targets.has(items[0]), false);
  assert.equal(items[0].classes.size,0);
  items.splice(0,items.length,element(element()));
  motion.mount();
  assert.equal(observer.targets.size,0);
  assert.deepEqual([...instances[1].targets],items);
});

test('the dashboard keeps native actions inside stationary card slots and never tracks the pointer', async () => {
  const house = sampleHouse();
  for (const state of [{houses:[],reports:[]},{houses:[house],reports:[reportFor(house)]}]) {
    const html = dashboard(state,[],null);
    const count = state.houses.length ? 4 : 2;
    assert.equal(html.match(/class="card-slot"/g).length,count);
    assert.equal(html.match(/class="glass-card /g).length,count);
    assert.match(html,/id="quick-file" type="file"/);
    assert.match(html,/data-action="quick-example"/);
    assert.match(html,/href="#guide"/);
  }
  const {root, view} = scene();
  for (const t of [root,view]) assert.equal(t.listeners.has('pointermove'),false);
  const css = await readFile(new URL('../public/motion.css',import.meta.url),'utf8');
  assert.doesNotMatch(css,/perspective|rotate[XY]?\(|scale\(/i);
  const index = await readFile(new URL('../public/index.html',import.meta.url),'utf8');
  assert.match(index,/href="\/motion\.css" media="screen"/);
});
