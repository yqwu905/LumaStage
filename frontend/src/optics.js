// LumaStage · rectilinear optics. Distinct data and code licences in docs/LENSES.md.
import calibration from './lensfun-data.js'
import catalogue from './nikon-z.js'

export function sensor(dx = false, portrait = false) {
  const dims = dx ? [23.5, 15.7] : [36, 24]
  return portrait ? dims.reverse() : dims
}

export function fov(mm, h = 24) {
  return Math.atan(h / (2 * mm)) * 360 / Math.PI
}

const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const aspectDX = 23.5 / 15.7
const diagonalRadius = dx => Math.hypot(1, dx ? aspectDX : 1.5)
const scaleFor = (crop, dx) => (dx ? 15.7 : 24) * crop / 24

export const lenses = catalogue.map(([id, modelName, path, min, max, a0, a1, stop0, stop1, tc]) => {
  // No fuzzy lookup. Special editions, TC modes and revisions must match independently.
  const name = 'NIKKOR Z ' + modelName
  const exact = tc ? null : calibration['Nikkor Z ' + modelName]
  const dx = modelName.startsWith('DX ')
  return {
    id, name, min, max, a0, a1, dx, stop0, stop1, tc: !!tc,
    url: 'https://imaging.nikon.com/imaging/lineup/lens/z-mount/' + path + '/',
    cal: exact?.cal ?? null, crop: exact?.crop ?? (dx ? 24 / 15.7 : 1)
  }
})
const byId = new Map(lenses.map(l => [l.id, l]))
export const getLens = id => byId.get(id) ?? byId.get('50-18')

function betweenEnds(lens, mm, a, b) {
  if (a === b || lens.min === lens.max || mm <= lens.min) return a
  if (mm >= lens.max) return b
  // Endpoint specs only. Continuous approximation between the specified stops.
  return Math.round((a + (b - a) * (mm - lens.min) / (lens.max - lens.min)) * 100) / 100
}

export const minFstop = (l, mm) => betweenEnds(l, mm, l.a0, l.a1 ?? l.a0)
export const maxFstop = (l, mm) => betweenEnds(l, mm, l.stop0 ?? 22, l.stop1 ?? l.stop0 ?? 22)

// Lensfun PTLens: interpolate f·coefficient on the local focal interval by
// cubic Hermite interpolation, reverting to a secant at either open end.
function interpolate(samples, mm) {
  if (!samples?.length || mm < samples[0][0] || mm > samples.at(-1)[0]) return null
  const j = samples.findIndex(row => row[0] >= mm)
  if (j < 0) return null
  if (samples[j][0] === mm) return { abc: samples[j].slice(1), exact: true }
  const t = (mm - samples[j - 1][0]) / (samples[j][0] - samples[j - 1][0])
  const abc = [1, 2, 3].map(k => {
    const value = i => samples[i][0] * samples[i][k]
    const l = value(j - 1), h = value(j), delta = h - l
    const m = j >= 2 ? (h - value(j - 2)) / 2 : delta
    const n = samples[j + 1] ? (value(j + 1) - l) / 2 : delta
    return (l + t * (m + t * (3 * delta - 2 * m - n + t * (m + n - 2 * delta)))) / mm
  })
  return { abc, exact: false }
}

// Distances normalized by HALF the calibrated sensor's short side.
// Ideal projected radius -> distorted sensor radius. Tone and color are untouched.
export function radial(r, [a, b, c]) {
  return r * (((a * r + b) * r + c) * r + 1 - a - b - c)
}
const slope = (r, [a, b, c]) => ((4 * a * r + 3 * b) * r + 2 * c) * r + 1 - a - b - c

// Reject folded curves and corrections exceeding the overscan canvas at the corners.
function usable(abc, edge) {
  if (!Array.isArray(abc) || abc.length !== 3 ||
    !abc.every(k => Number.isFinite(k) && Math.abs(k) <= 1)) return false
  const rMax = 1.25 * edge
  if (radial(rMax, abc) < edge) return false
  const [a, b, c] = abc
  const points = [0, rMax]
  // Extremes of dr_d / dr_u occur at endpoints or roots of 6ar² + 3br + c.
  const d = 9 * b * b - 24 * a * c
  if (Math.abs(a) < 1e-10) {
    if (b !== 0) points.push(-c / (3 * b))
  } else if (d >= 0) {
    points.push((-3 * b + Math.sqrt(d)) / (12 * a), (-3 * b - Math.sqrt(d)) / (12 * a))
  }
  if (!points.every(r => r < 0 || r > rMax || slope(r, abc) > 0.1)) return false
  // Also bound inverse magnification inside the frame, not only at the edge.
  const extrema = [0, rMax]
  const discr = b * b - 3 * a * c
  if (Math.abs(a) < 1e-10) {
    if (b !== 0) extrema.push(-c / (2 * b))
  } else if (discr >= 0) {
    extrema.push((-b + Math.sqrt(discr)) / (3 * a), (-b - Math.sqrt(discr)) / (3 * a))
  }
  return extrema.every(r => r < 0 || r > rMax || ((a * r + b) * r + c) * r + 1 - a - b - c >= 0.8)
}

export function profile(lens, mm, mode = 'auto', manual = [0, 0, 0], dx = lens.dx) {
  const ideal = label => ({ abc: [0, 0, 0], label, calibrated: false, exact: false, scale: 1 })
  if (mode === 'off') return ideal('理想投影 · 畸变关闭')
  if (mode === 'manual') {
    return usable(manual, diagonalRadius(dx))
      ? { abc: [...manual], label: '手动 PTLens · 当前画幅', calibrated: false, exact: false, scale: 1 }
      : ideal('曲线超界或折叠，仅理想投影')
  }
  if (lens.dx && !dx) return ideal('DX 曲线不可外推到 FX')
  const sample = interpolate(lens.cal, mm)
  if (!sample) return ideal('无标定参数，仅理想投影')
  const scale = scaleFor(lens.crop ?? 1, dx)
  if (!usable(sample.abc, scale * diagonalRadius(dx))) return ideal('曲线超界或折叠，仅理想投影')
  return { ...sample, scale, calibrated: true,
    label: (lens.custom ? '导入 PTLens' : 'Lensfun') + (sample.exact ? ' · 标定点' : ' · 插值') }
}

// Input is an untrusted local JSON document. Whitelist fields, enforce finite
// endpoints, reject duplicate anchors and project names containing HTML syntax.
export function parseLens(input) {
  if (typeof input === 'string' && input.length > 65536) throw new Error('镜头 JSON 过大')
  const raw = typeof input === 'string' ? JSON.parse(input) : input
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('需要镜头 JSON 对象')
  const number = (value, lo, hi, key) => {
    if (!Number.isFinite(value) || value < lo || value > hi) throw new Error(key + ' 超出范围')
    return value
  }
  if (raw.model != null && raw.model !== 'ptlens') throw new Error('仅支持 PTLens 径向模型')
  const name = (typeof raw.name === 'string' && raw.name.trim()) || ''
  if (!name || name.length > 90 || /[\u0000-\u001f<>&"'`]/.test(name)) throw new Error('请填写纯文本镜头名称')
  if (raw.dx != null && typeof raw.dx !== 'boolean') throw new Error('dx 必须为布尔值')
  const dx = !!raw.dx
  const min = number(raw.min, 1, 3000, 'min')
  const max = number(raw.max ?? min, min, 3000, 'max')
  const a0 = number(raw.a0, 0.5, 64, 'a0')
  const a1 = number(raw.a1 ?? a0, 0.5, 64, 'a1')
  const stop0 = number(raw.stop0 ?? Math.max(a0, 22), a0, 128, 'stop0')
  const stop1 = number(raw.stop1 ?? Math.max(a1, stop0), a1, 128, 'stop1')
  if (min === max && (a0 !== a1 || stop0 !== stop1)) throw new Error('定焦镜头两端的光圈应一致')
  const crop = number(raw.crop ?? (dx ? 24 / 15.7 : 1), 0.95, dx ? 1.56 : 1.03, 'crop')
  const rows = raw.cal ?? []
  if (!Array.isArray(rows) || rows.length > 256) throw new Error('cal 应为最多 256 行的数组')
  const cal = rows.map(row => {
    if (!Array.isArray(row) || row.length !== 4 ||
      !usable(row.slice(1), scaleFor(crop, dx) * diagonalRadius(dx)))
      throw new Error('cal 行应为 [mm,a,b,c]，曲线需单调且在范围内')
    return [number(row[0], min, max, '标定焦距'), ...row.slice(1)]
  }).sort((a, b) => a[0] - b[0])
  if (cal.some((row, i) => i && row[0] === cal[i - 1][0])) throw new Error('标定焦距不可重复')
  return { id: 'custom', custom: true, name, min, max, a0, a1, stop0, stop1, dx, crop,
    cal: cal.length ? cal : null }
}

// Reference inverse for numerical regression and non-GL consumers.
export function inverseRadius(rd, abc) {
  if (rd === 0) return 0
  let x = rd
  for (let i = 0; i < 8; i++) x = clamp(x - (radial(x, abc) - rd) / Math.max(slope(x, abc), 0.1), 0, 1.25 * rd)
  return x
}

// Fragment shader: solve source UV from desired distorted output UV. When
// rendering with a 1.25x overscan, map the returned UV around 0.5 by 1/1.25.
// Camera FOV must use sensor height * 1.25 for that overscan render.
export const warpGLSL = `
vec2 lensUV(vec2 uv, vec3 abc, float aspect, float calibrationScale) {
  if (all(equal(abc, vec3(0.0)))) return uv;
  vec2 p = uv - 0.5;
  float rd = length(p * vec2(aspect, 1.0)) * 2.0 * calibrationScale / min(1.0, aspect);
  if (rd < 0.000001) return uv;
  float a = abc.x, b = abc.y, c = abc.z, d = 1.0 - a - b - c;
  float x = rd;
  for (int i = 0; i < 8; i++) {
    float y = (((a*x+b)*x+c)*x+d)*x;
    float deriv = ((4.0*a*x+3.0*b)*x+2.0*c)*x+d;
    x = clamp(x - (y-rd)/max(deriv, 0.1), 0.0, 1.25*rd);
  }
  return 0.5 + p * (x / rd);
}
vec2 lensUV(vec2 uv, vec3 abc, float aspect) {
  return lensUV(uv, abc, aspect, 1.0);
}
`

