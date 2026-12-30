/* tslint:disable */
/* eslint-disable */

export class GridShell {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Runs any GridCraft command by id with JSON params; returns JSON.
     */
    command(id: string, params: string): string;
    /**
     * Commits any in-progress cell edit (returns false when the edit is invalid).
     */
    commit_edit(): boolean;
    destroy(): void;
    /**
     * Workbook bytes in `xlsx`, `csv` or `tsv` (active sheet) via GridCraft's writer.
     */
    export(format: string): Uint8Array;
    layout(): string;
    /**
     * Bumps whenever the exported layout/selection/revision changes.
     */
    layout_gen(): number;
    constructor();
    /**
     * Opens XLSX/CSV/TSV bytes as the workbook (GridCraft's own reader).
     */
    open(bytes: Uint8Array, name: string): void;
    repaint_now(): void;
    /**
     * Scroll the grid by sheet points (used when the pointer is over the DOM lane).
     */
    scroll_by(dx: number, dy: number): void;
    set_lane_height(px: number): void;
    set_paper(on: boolean): void;
    set_ribbon(on: boolean): void;
    start(canvas: HTMLCanvasElement): Promise<void>;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_gridshell_free: (a: number, b: number) => void;
    readonly gridshell_command: (a: number, b: number, c: number, d: number, e: number) => [number, number, number, number];
    readonly gridshell_commit_edit: (a: number) => number;
    readonly gridshell_destroy: (a: number) => void;
    readonly gridshell_export: (a: number, b: number, c: number) => [number, number, number, number];
    readonly gridshell_layout: (a: number) => [number, number];
    readonly gridshell_layout_gen: (a: number) => number;
    readonly gridshell_new: () => number;
    readonly gridshell_open: (a: number, b: number, c: number, d: number, e: number) => [number, number];
    readonly gridshell_repaint_now: (a: number) => void;
    readonly gridshell_scroll_by: (a: number, b: number, c: number) => void;
    readonly gridshell_set_lane_height: (a: number, b: number) => void;
    readonly gridshell_set_paper: (a: number, b: number) => void;
    readonly gridshell_set_ribbon: (a: number, b: number) => void;
    readonly gridshell_start: (a: number, b: any) => any;
    readonly wasm_bindgen_6dbeb295dc4adc84___convert__closures_____invoke___js_sys_f4f550a8e72fe708___Function_fn_wasm_bindgen_6dbeb295dc4adc84___JsValue_____wasm_bindgen_6dbeb295dc4adc84___sys__Undefined___js_sys_f4f550a8e72fe708___Function_fn_wasm_bindgen_6dbeb295dc4adc84___JsValue_____wasm_bindgen_6dbeb295dc4adc84___sys__Undefined_______true_: (a: number, b: number, c: any, d: any) => void;
    readonly wasm_bindgen_6dbeb295dc4adc84___convert__closures_____invoke___wasm_bindgen_6dbeb295dc4adc84___sys__JsNullable_wgpu_86c21c4353fa80af___backend__webgpu__webgpu_sys__gen_GpuAdapter__GpuAdapter___core_37ee0ce0c4cd57d5___result__Result_____wasm_bindgen_6dbeb295dc4adc84___JsError___true_: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen_6dbeb295dc4adc84___convert__closures_____invoke___wasm_bindgen_6dbeb295dc4adc84___sys__JsNullable_wgpu_86c21c4353fa80af___backend__webgpu__webgpu_sys__gen_GpuAdapter__GpuAdapter___core_37ee0ce0c4cd57d5___result__Result_____wasm_bindgen_6dbeb295dc4adc84___JsError___true__18: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen_6dbeb295dc4adc84___convert__closures_____invoke___wasm_bindgen_6dbeb295dc4adc84___sys__JsNullable_wgpu_86c21c4353fa80af___backend__webgpu__webgpu_sys__gen_GpuAdapter__GpuAdapter___core_37ee0ce0c4cd57d5___result__Result_____wasm_bindgen_6dbeb295dc4adc84___JsError___true__19: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen_6dbeb295dc4adc84___convert__closures_____invoke___wasm_bindgen_6dbeb295dc4adc84___sys__JsNullable_wgpu_86c21c4353fa80af___backend__webgpu__webgpu_sys__gen_GpuAdapter__GpuAdapter___core_37ee0ce0c4cd57d5___result__Result_____wasm_bindgen_6dbeb295dc4adc84___JsError___true__20: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen_6dbeb295dc4adc84___convert__closures_____invoke___core_37ee0ce0c4cd57d5___result__Result_____wasm_bindgen_6dbeb295dc4adc84___JsValue___true_: (a: number, b: number) => [number, number];
    readonly wasm_bindgen_6dbeb295dc4adc84___convert__closures_____invoke___js_sys_f4f550a8e72fe708___Array______true_: (a: number, b: number, c: any) => void;
    readonly wasm_bindgen_6dbeb295dc4adc84___convert__closures_____invoke___js_sys_f4f550a8e72fe708___Array______true__17: (a: number, b: number, c: any) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_destroy_closure: (a: number, b: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
