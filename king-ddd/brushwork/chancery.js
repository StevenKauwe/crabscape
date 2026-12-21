// The seals decorate text labels; they never encode a role on their own.
import { h } from './util.js';

const marks = {
  choose: ['Choose', 'Inputs you control'],
  predicted: ['Predicted', 'Estimates from the model'],
  observed: ['Observed', 'Values recorded in the training sheet'],
};
const art = new URL('../crown/oils/chancery/', import.meta.url);

export function chancerySeal(role, size = 24) {
  const [name] = marks[role];
  return h('img.chancerySeal', {
    src: new URL(name+'-24.png', art).href,
    srcset: new URL(name+'-48.png', art).href+' 2x',
    width: size, height: size, alt: '', 'aria-hidden': 'true', draggable: 'false',
  });
}

export function chanceryHeading(role, detail) {
  return h('div.label.chanceryHeading', chancerySeal(role), h('span',
    h('strong', marks[role][0]), detail ? ' · '+detail : null));
}

export function chanceryLegend() {
  return h('ul.chanceryLegend', {'aria-label': 'Workbook signs', role: 'list'},
    Object.entries(marks).map(([role, [name, detail]]) =>
      h('li', chancerySeal(role), h('span', h('strong', name), h('small', detail)))));
}
