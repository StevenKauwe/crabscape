// Bridge to the real GridCraft spreadsheet (Rust/egui compiled to WASM, see crates/gridshell).
// All reads/writes go through GridCraft commands, so edits made natively in the grid and edits
// made by the app share one workbook, one undo stack and one XLSX writer.
import init, { GridShell } from '../gridshell/kddd_gridshell.js';
import { bus, colName } from './util.js';

export const LANE_H = 113;

class Grid {
  shell = null;
  layout = null;
  #gen = -1;
  #lastKey = '';
  #selKey = '';
  ready = false;

  async start(canvas) {
    await init();
    this.shell = new GridShell();
    this.shell.set_lane_height(LANE_H);
    await this.shell.start(canvas);
    this.ready = true;
    const loop = () => { this.#poll(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  #poll() {
    if (!this.shell) return;
    const g = this.shell.layout_gen();
    if (g === this.#gen) return;
    this.#gen = g;
    let l;
    try { l = JSON.parse(this.shell.layout()); } catch { return; }
    if (!l.ready) return;
    const prev = this.layout;
    this.layout = l;
    bus.emit('grid:layout', l, prev);
    const key = `${l.doc}:${l.rev}:${l.sheets.join('\u0001')}`;
    if (key !== this.#lastKey) { this.#lastKey = key; bus.emit('grid:data', l); }
    const sk = `${l.sheet}:${l.sel.a1}`;
    if (sk !== this.#selKey) { this.#selKey = sk; bus.emit('grid:selection', l); }
  }

  cmd(id, params = {}) {
    const out = this.shell.command(id, JSON.stringify(params));
    return out ? JSON.parse(out) : null;
  }
  open(bytes, name) { this.shell.open(bytes, name); this.#lastKey = ''; }
  export(format = 'xlsx') { return this.shell.export(format); }
  commitEdit() { return this.shell.commit_edit(); }

  /** Values of a sheet's used range as rows (numbers, strings, booleans, null for truly empty). */
  read(sheet) {
    const r = this.cmd('sheet.read', { sheet });
    const values = r?.values || [];
    const origin = parseA1(String(r?.range || 'A1').split(':')[0]);
    return { values, origin, name: r?.sheet };
  }
  /** Writes a 2-D block at (row, col) zero-based. null → empty cell. */
  write(sheet, row, col, values) {
    if (!values.length) return;
    this.cmd('range.setValues', { sheet, range: `${colName(col)}${row + 1}`, values });
  }
  select(a1, sheet) { this.cmd('selection.set', sheet === undefined ? { range: a1 } : { range: a1, sheet }); }
  activate(sheet) { try { this.cmd('sheet.activate', { sheet }); } catch { this.cmd('sheet.activate', { index: sheet }); } }
  note(sheet, a1, text) { this.cmd('review.newNote', { sheet, cell: a1, text, author: 'King DDD' }); }
  cell(sheet, a1) { return this.cmd('cell.get', { sheet, cell: a1 }); }
  scrollBy(dx, dy) { this.shell.scroll_by(dx, dy); }
  setPaper(on) { this.shell.set_paper(on); }
  setRibbon(on) { this.shell.set_ribbon(on); }
  setLane(px) { this.shell.set_lane_height(px); }
  insertSheet(name) {
    const sheets = this.layout?.sheets || [];
    let n = name, i = 2;
    while (sheets.includes(n)) n = `${name} ${i++}`;
    this.cmd('home.insertSheet', { name: n, before: sheets.length });
    return n;
  }
}

export function parseA1(a1) {
  const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(a1.replace(/^.*!/, ''));
  if (!m) return [0, 0];
  let c = 0;
  for (const ch of m[1].toUpperCase()) c = c * 26 + ch.charCodeAt(0) - 64;
  return [Number(m[2]) - 1, c - 1];
}

export const grid = new Grid();
