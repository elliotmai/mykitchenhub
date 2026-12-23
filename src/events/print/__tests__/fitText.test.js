// Every card of an event is one set: the longest name decides the size for all
// of them, so no dish looks more important than its neighbor.

import { fitText } from '../PrintSheets';

/** A card whose words are as wide as its name is long, at the size it is set. */
const card = (name) => {
  const face = document.createElement('div');
  face.className = 'ep-face';
  face.dataset.size = '0.5';
  face.innerHTML = `<div class="ep-text"><div class="ep-name">${name}</div></div>`;
  const size = () => Number(face.style.getPropertyValue('--fs'));
  const small = () => Number(face.style.getPropertyValue('--small'));
  const box = face.querySelector('.ep-text');
  const wide = () => name.length * size() * 40 * small();
  Object.defineProperties(box, {
    clientWidth: { value: 240 },
    clientHeight: { value: 100 },
    scrollWidth: { get: wide },
    scrollHeight: { value: 60 },
  });
  Object.defineProperty(face.querySelector('.ep-name'), 'scrollWidth', { get: wide });
  return face;
};
const sheet = (...names) => {
  const root = document.createElement('div');
  names.forEach((name) => root.append(card(name)));
  fitText(root);
  return [...root.children].map((face) => [
    face.style.getPropertyValue('--fs'),
    face.style.getPropertyValue('--small'),
  ]);
};

describe('fitText', () => {
  it('gives every card the same size, set by the longest name', () => {
    const sizes = sheet('Dip', 'Ham', 'Sweet potato casserole');
    expect(new Set(sizes.map(String)).size).toBe(1);
    expect(Number(sizes[0][0])).toBeLessThan(0.5);
    expect(sheet('Dip', 'Ham')[0]).toEqual(['0.5', '1']);
  });

  it('makes the small print smaller, on all of them, before a name spills over', () => {
    const sizes = sheet('Dip', 'A very long name for one dish that goes on');
    expect(new Set(sizes.map(String)).size).toBe(1);
    expect(Number(sizes[0][1])).toBeLessThan(1);
  });

  it('shrinks a long menu to its page', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div class="ep-list"></div>';
    const list = root.firstChild;
    const scale = () => Number(list.style.getPropertyValue('--scale'));
    Object.defineProperties(list, {
      clientHeight: { value: 500 },
      clientWidth: { value: 400 },
      scrollWidth: { value: 300 },
      scrollHeight: { get: () => 900 * scale() },
    });
    fitText(root);
    expect(scale()).toBeLessThan(0.56);
    expect(scale()).toBeGreaterThan(0.5);
  });
});
