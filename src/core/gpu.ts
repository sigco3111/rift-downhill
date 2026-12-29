/** WebGPU device and the few helpers every pass uses. */
import { SHADOW } from './lite.ts';
export class Unsupported extends Error { }
export interface Gpu { device: GPUDevice; queue: GPUQueue; format: GPUTextureFormat; name: string; stamps: boolean }
export const TEX = 4, RT = 16, STORE = 8, COPY = 2;   // GPUTextureUsage: binding, render attachment, storage, copy dst
export const VTX = 32 | 8, IDX = 16 | 8, UNI = 64 | 8, STO = 128 | 8;   // GPUBufferUsage, always with COPY_DST
export let errors: string[] = [];

export async function initGpu(lost: (why: string) => void): Promise<Gpu> {
  if (!navigator.gpu) throw new Unsupported('이 브라우저는 WebGPU를 지원하지 않습니다. Chrome·Edge 113 이상 또는 Safari 26 이상을 사용하세요.');
  const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }); if (!ad) throw new Unsupported('WebGPU를 지원하는 그래픽 카드를 찾지 못했습니다.');
  const l = ad.limits, want = ['shader-f16', 'timestamp-query', 'rg11b10ufloat-renderable', 'float32-filterable'] as GPUFeatureName[];
  const device = await ad.requestDevice({ requiredFeatures: want.filter(f => ad.features.has(f)), requiredLimits: { maxBufferSize: l.maxBufferSize, maxStorageBufferBindingSize: l.maxStorageBufferBindingSize, maxSampledTexturesPerShaderStage: Math.min(l.maxSampledTexturesPerShaderStage, 32), maxTextureDimension2D: Math.min(l.maxTextureDimension2D, 8192), maxStorageBuffersPerShaderStage: Math.min(l.maxStorageBuffersPerShaderStage, 10), maxInterStageShaderVariables: Math.min(l.maxInterStageShaderVariables, 28) } });
  device.lost.then(i => { if (i.reason !== 'destroyed') lost(i.message); });
  device.addEventListener('uncapturederror', e => { const m = (e as GPUUncapturedErrorEvent).error.message; if (errors.length < 20 && !errors.includes(m)) { errors.push(m); console.error('GPU:', m); } });
  return { device, queue: device.queue, format: navigator.gpu.getPreferredCanvasFormat(), name: `${ad.info.vendor} ${ad.info.architecture}`.trim(), stamps: device.features.has('timestamp-query') };
}
export function buffer(g: Gpu, data: ArrayBufferView | number, usage: number, label = ''): GPUBuffer {
  if (typeof data === 'number') return g.device.createBuffer({ size: Math.max(16, data + 3 & ~3), usage, label });
  const b = g.device.createBuffer({ size: Math.max(16, data.byteLength + 3 & ~3), usage, mappedAtCreation: true, label }); new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)); b.unmap(); return b;
}
export function texture(g: Gpu, w: number, h: number, format: GPUTextureFormat, usage = TEX | RT, o: { layers?: number; mips?: number; dim?: GPUTextureDimension; label?: string } = {}): GPUTexture {
  return g.device.createTexture({ size: [Math.max(1, w | 0), Math.max(1, h | 0), o.layers ?? 1], format, usage, mipLevelCount: o.mips ?? 1, dimension: o.dim ?? '2d', label: o.label });
}
const files = import.meta.glob('../render/wgsl/*.wgsl', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
export const source = (name: string): string => { const s = files[`../render/wgsl/${name}.wgsl`]; if (s === undefined) throw Error('no shader ' + name); return s.replace(/^#include (\w+)$/gm, (_, n) => source(n)); };
/** `half`: numbers of sixteen bits, for colours and all that ends in the eight bits of a picture. A card that has none works with whole ones. */
const HALF = (has: boolean) => `${has ? 'enable f16; alias half = f16;' : 'alias half = f32;'} alias half2 = vec2<half>; alias half3 = vec3<half>; alias half4 = vec4<half>;\n`;
const mods = new Map<string, GPUShaderModule>();
export function module(g: Gpu, name: string, defs: Record<string, number | string> = {}): GPUShaderModule {
  const key = name + JSON.stringify(defs); let m = mods.get(key); if (m) return m; let code = source(name); for (const k in defs) code = code.replaceAll(`$${k}`, String(defs[k])); code = code.replaceAll('$SHADOW', String(SHADOW)); code = HALF(g.device.features.has('shader-f16')) + code;
  m = g.device.createShaderModule({ code, label: name }); mods.set(key, m);
  m.getCompilationInfo().then(i => { for (const e of i.messages) if (e.type === 'error') { const l = code.split('\n'), t = `WGSL ${name}:${e.lineNum}:${e.linePos} ${e.message}\n   ${l[e.lineNum - 1]?.trim().slice(0, 260)}`; if (errors.length < 20) { errors.push(t); console.error(t); } } }); return m;
}
type E = ['uni' | 'dyn' | 'buf' | 'rw' | 'tex' | 'utex' | 'arr' | 'cube' | '3d' | 'depth' | 'deptharr' | 'uint' | 'samp' | 'nsamp' | 'cmp' | GPUBindGroupLayoutEntry, number?];
const V = 1, FR = 2, CO = 4;
/** Layout from short words; each word may carry the stages (1 vertex, 2 fragment, 4 compute). */
export function layout(g: Gpu, label: string, list: (E | E[0])[], stages = V | FR): GPUBindGroupLayout {
  return g.device.createBindGroupLayout({ label, entries: list.map((x, i) => {
    const [k, s] = Array.isArray(x) ? x : [x], b = { binding: i, visibility: s ?? stages }; const t = (sampleType: GPUTextureSampleType, viewDimension: GPUTextureViewDimension = '2d') => ({ ...b, texture: { sampleType, viewDimension } });
    switch (k) { case 'uni': return { ...b, buffer: {} }; case 'dyn': return { ...b, buffer: { hasDynamicOffset: true } }; case 'buf': return { ...b, buffer: { type: 'read-only-storage' } }; case 'rw': return { ...b, visibility: CO, buffer: { type: 'storage' } }; case 'tex': return t('float'); case 'utex': return t('unfilterable-float'); case 'arr': return t('float', '2d-array'); case 'cube': return t('float', 'cube'); case '3d': return t('float', '3d'); case 'depth': return t('depth'); case 'deptharr': return t('depth', '2d-array'); case 'uint': return t('uint'); case 'samp': return { ...b, sampler: {} }; case 'nsamp': return { ...b, sampler: { type: 'non-filtering' } }; case 'cmp': return { ...b, sampler: { type: 'comparison' } }; default: return { ...b, ...k }; }
  }) });
}
export function group(g: Gpu, l: GPUBindGroupLayout, list: (GPUBuffer | GPUTexture | GPUTextureView | GPUSampler | GPUBufferBinding)[], label = ''): GPUBindGroup {
  return g.device.createBindGroup({ layout: l, label, entries: list.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView() : r })) });
}
/** While `list` is there, programs are only got ready in the background (Chrome keeps them, asked for again they are there at once) and nothing is returned. */ export const warm: { list?: Promise<unknown>[] } = {};
export const make = (g: Gpu, d: GPURenderPipelineDescriptor): GPURenderPipeline => { if (!warm.list) return g.device.createRenderPipeline(d); warm.list.push(g.device.createRenderPipelineAsync(d).catch(() => { })); return undefined as any; };
export interface Pipe { code: string; defs?: Record<string, number | string>; vs?: string; fs?: string | null; layouts: GPUBindGroupLayout[]; buffers?: GPUVertexBufferLayout[]; targets?: (GPUTextureFormat | GPUColorTargetState)[]; depth?: { format?: GPUTextureFormat; compare?: GPUCompareFunction; write?: boolean; bias?: number; slope?: number } | null; cull?: GPUCullMode; topology?: GPUPrimitiveTopology; label?: string; constants?: Record<string, number> }
export function pipe(g: Gpu, p: Pipe): GPURenderPipeline {
  const m = module(g, p.code, p.defs); const d = p.depth;
  return make(g, { label: p.label ?? p.code + ':' + (p.vs ?? 'vs') + '/' + p.fs, layout: g.device.createPipelineLayout({ bindGroupLayouts: p.layouts }), vertex: { module: m, entryPoint: p.vs ?? 'vs', buffers: p.buffers, constants: p.constants }, fragment: p.fs === null ? undefined : { module: m, entryPoint: p.fs ?? 'fs', constants: p.constants, targets: (p.targets ?? []).map(t => typeof t === 'string' ? { format: t } : t) }, primitive: { topology: p.topology ?? 'triangle-list', cullMode: p.cull ?? 'none' }, depthStencil: d ? { format: d.format ?? 'depth32float', depthCompare: d.compare ?? 'greater', depthWriteEnabled: d.write ?? true, depthBias: d.bias ?? 0, depthBiasSlopeScale: d.slope ?? 0 } : undefined });
}
export function compute(g: Gpu, code: string, entry: string, layouts: GPUBindGroupLayout[], defs?: Record<string, number | string>): GPUComputePipeline { return g.device.createComputePipeline({ label: code + ':' + entry, layout: g.device.createPipelineLayout({ bindGroupLayouts: layouts }), compute: { module: module(g, code, defs), entryPoint: entry } }); }

const halving = new Map<string, { l: GPUBindGroupLayout; s: GPUSampler; p: GPURenderPipeline }>();
/** Fills the smaller sizes of a texture (arrays too, or only one of its layers). */
export function mipmaps(g: Gpu, t: GPUTexture, keepAlpha = false, only = -1) {
  const key = t.format + keepAlpha; if (!halving.has(key)) { const l = layout(g, 'mip', ['tex', 'samp'], FR); halving.set(key, { l, s: g.device.createSampler({ minFilter: 'linear', magFilter: 'linear' }), p: pipe(g, { code: 'mips', fs: keepAlpha ? 'fsAlpha' : 'fs', layouts: [l], targets: [t.format] }) }); }
  const { l, s, p } = halving.get(key)!, e = g.device.createCommandEncoder();
  for (let a = Math.max(0, only); a < (only < 0 ? t.depthOrArrayLayers : only + 1); a++) for (let m = 1; m < t.mipLevelCount; m++) { const v = (k: number) => t.createView({ dimension: '2d', baseArrayLayer: a, arrayLayerCount: 1, baseMipLevel: k, mipLevelCount: 1 }), r = e.beginRenderPass({ colorAttachments: [{ view: v(m), loadOp: 'clear', storeOp: 'store' }] }); r.setPipeline(p); r.setBindGroup(0, group(g, l, [v(m - 1), s])); r.draw(3); r.end(); }
  g.queue.submit([e.finish()]);
}
/** The plain view of a picture, made once. */
const views = new WeakMap<GPUTexture, GPUTextureView>(); export const viewOf = (t: GPUTexture): GPUTextureView => { let v = views.get(t); if (!v) views.set(t, v = t.createView()); return v; };
/** Time of the whole picture on the card in milliseconds; with `detail` also of each pass, smoothed. */
export class Clock {
  ms: Record<string, number> = {}; detail = false; totals: number[] = []; private set?: GPUQuerySet; private buf!: GPUBuffer; private free: GPUBuffer[] = []; private names: string[] = [];
  constructor(private g: Gpu) { if (!g.stamps) return; this.set = g.device.createQuerySet({ type: 'timestamp', count: 96 }); this.buf = g.device.createBuffer({ size: 768, usage: 512 | 4 }); for (let i = 0; i < 4; i++) this.free.push(g.device.createBuffer({ size: 768, usage: 1 | 8 })); }
  begin() { this.names = []; }
  at(name: string, last = false): GPURenderPassTimestampWrites | undefined { if (!this.set || this.names.length > 46 || !(this.detail || last || !this.names.length)) return; const i = this.names.push(name) - 1; return { querySet: this.set, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 }; }
  end(e: GPUCommandEncoder): () => void {
    if (!this.set || !this.names.length || !this.free.length) return () => { }; const n = this.names, b = this.free.pop()!; e.resolveQuerySet(this.set, 0, n.length * 2, this.buf, 0); e.copyBufferToBuffer(this.buf, 0, b, 0, n.length * 16);
    return () => { b.mapAsync(1).then(() => { const q = new BigInt64Array(b.getMappedRange()), s: Record<string, number> = {}; let lo = q[0], hi = q[0]; n.forEach((k, i) => { const t = Number(q[i * 2 + 1] - q[i * 2]) / 1e6; if (t >= 0 && t < 500) s[k] = (s[k] ?? 0) + t; if (q[i * 2] < lo) lo = q[i * 2]; if (q[i * 2 + 1] > hi) hi = q[i * 2 + 1]; }); s.total = Number(hi - lo) / 1e6; this.totals.push(s.total); if (this.totals.length > 600) this.totals.shift(); for (const k in s) this.ms[k] = this.ms[k] === undefined ? s[k] : this.ms[k] * .9 + s[k] * .1; b.unmap(); this.free.push(b); }).catch(() => { }); };
  }
}
