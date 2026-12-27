import { useEffect, useRef } from 'react'
import { hold, subscribeFrame, wake } from '../lib/scheduler'

// Hero typography: SDF text + flowMap erasure + restoration.
// The animated procedural grain was removed to cut GPU load. Two lines, same
// layout values as the standalone.
const CONFIG = {
  lines: ['NIHARIKA', 'AASWANI'],
  textColorRgb: [84 / 255, 35 / 255, 51 / 255], // #542333 deep burgundy

  fontFamily: '"LayGrotesk", sans-serif',
  fontWeight: 900,
  targetWidthRatioDesktop: 0.955,
  targetWidthRatioMobile: 0.96,
  letterSpacingEm: -0.024,
  lineHeightRatio: 0.88,
  // Raised slightly so the second line clears the shoulders (hair band is
  // narrower) and leaves some breathing room above the shoulders.
  verticalOffsetRatio: -0.105,

  sdfSpreadMinPx: 7,
  sdfSpreadMaxPx: 26,
  sdfRampWidth: 0.12,

  eraserRadius: 20,
  eraserRadiusMobile: 16,
  bleedSpeedPx: 1.5,
  bleedForce: 0.25,

  restorationDelayMs: 420,
  restorationDurationMs: 1050,

  maxDpr: 2,
  // Pixel cap for the typography canvas. The backing store stays near this size
  // on large or high-DPI screens.
  maxPixels: 1500000,
}

const VERT_SRC = `#version 300 es
  in vec2 aPos;
  out vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`

const MASK_FRAG_SRC = `#version 300 es
  precision highp float;

  in vec2 vUv;
  out vec4 outColor;

  uniform sampler2D uPrevMask;
  uniform vec2 uViewportSize;
  uniform float uDt;
  uniform float uRadius;
  uniform float uDelaySec;
  uniform float uDurationSec;
  uniform float uBleedSpeed;
  uniform float uBleedForce;

  uniform int uSegmentCount;
  uniform vec4 uSegments[16];

  float distToSegment(vec2 p, vec2 a, vec2 b) {
    vec2 ab = b - a;
    float lenSq = dot(ab, ab);
    if (lenSq < 0.0001) return length(p - a);
    float t = clamp(dot(p - a, ab) / lenSq, 0.0, 1.0);
    return length(p - (a + ab * t));
  }

  void main() {
    float edgeFade =
      step(0.0, vUv.x) * step(vUv.x, 1.0) *
      step(0.0, vUv.y) * step(vUv.y, 1.0);

    vec4 prev = texture(uPrevMask, vUv);
    float erasure = prev.r * edgeFade;
    float hold = prev.g * edgeFade;

    vec2 texel = vec2(uBleedSpeed) / uViewportSize;
    vec4 nL = texture(uPrevMask, vUv - vec2(texel.x, 0.0));
    vec4 nR = texture(uPrevMask, vUv + vec2(texel.x, 0.0));
    vec4 nU = texture(uPrevMask, vUv + vec2(0.0, texel.y));
    vec4 nD = texture(uPrevMask, vUv - vec2(0.0, texel.y));

    float maxNeighborE = max(max(nL.r, nR.r), max(nU.r, nD.r));
    float maxNeighborH = max(max(nL.g, nR.g), max(nU.g, nD.g));

    float bleedScale = clamp(uDt * 60.0, 0.25, 1.5);
    float blendedE = mix(erasure, maxNeighborE, uBleedForce * bleedScale * smoothstep(0.0, 0.35, maxNeighborH + erasure * 0.25));
    erasure = max(erasure, blendedE);
    hold = max(hold, mix(hold, maxNeighborH, uBleedForce * 0.45 * bleedScale));

    if (uSegmentCount > 0) {
      vec2 fragPx = vUv * uViewportSize;
      float minDist = 1e6;
      for (int i = 0; i < 16; i++) {
        if (i >= uSegmentCount) break;
        vec4 seg = uSegments[i];
        minDist = min(minDist, distToSegment(fragPx, seg.xy, seg.zw));
      }

      float stamp = clamp(1.0 - minDist / max(uRadius, 1.0), 0.0, 1.0);
      if (stamp > 0.001) {
        erasure = max(erasure, stamp);
        hold = max(hold, step(0.1, stamp));
      }
    }

    if (erasure > 0.0) {
      if (hold > 0.0) {
        hold = max(0.0, hold - uDt / max(uDelaySec, 0.001));
      } else {
        float stepDecay = uDt / max(uDurationSec, 0.001);
        erasure = max(0.0, erasure - stepDecay * (0.45 + 0.85 * erasure));
      }
    }

    outColor = vec4(erasure, hold, 0.0, 1.0);
  }
`

const COMPOSITE_FRAG_SRC = `#version 300 es
  precision highp float;

  in vec2 vUv;
  out vec4 outColor;

  uniform sampler2D uSdfTex;
  uniform sampler2D uMaskTex;
  uniform vec2 uViewportSize;
  uniform vec2 uMouseNorm;
  uniform float uMouseActive;
  uniform vec3 uTextColor;
  uniform float uRampWidth;

  void main() {
    vec4 glyphSample = texture(uSdfTex, vUv);
    float crispAlpha = glyphSample.r;
    float sdfNorm = glyphSample.g;
    float charCenterX = glyphSample.b;

    float origR = smoothstep(0.5 - uRampWidth, 0.5 + uRampWidth, sdfNorm);
    if (origR < 0.001 && crispAlpha < 0.001) {
      outColor = vec4(0.0);
      return;
    }

    float d = texture(uMaskTex, vUv).r;

    float prox = uMouseActive > 0.5
      ? clamp(abs(charCenterX - uMouseNorm.x), 0.0, 1.0)
      : 1.0;
    float verticalBand = uMouseActive > 0.5
      ? smoothstep(0.42, 0.10, abs(vUv.y - uMouseNorm.y))
      : 0.0;
    float cursorDist = uMouseActive > 0.5
      ? length((vUv - uMouseNorm) * vec2(uViewportSize.x / max(uViewportSize.y, 1.0), 1.0))
      : 1.0;
    float cursorProximity = uMouseActive > 0.5
      ? max((1.0 - prox) * verticalBand * 0.60, smoothstep(0.32, 0.02, cursorDist) * 0.85)
      : 0.0;
    float activity = max(smoothstep(0.0, 0.40, d), cursorProximity);

    // Flat ink fill. The animated grain layers were removed.
    if (d < 0.002 && cursorProximity < 0.02) {
      outColor = vec4(uTextColor * crispAlpha, crispAlpha);
      return;
    }

    // Erasure and restoration edge, driven by the mask only.
    float r = origR;
    if (d > 0.001) {
      float easedD = d * d * (3.0 - 2.0 * d);
      r -= easedD * easedD;
    }

    float tParam = mix(0.08, 0.96, activity);
    float softness = mix(0.015, 0.38, tParam);
    float thresh = mix(0.36, 0.50, tParam);
    float dispersed = smoothstep(
      mix(0.001, 0.24, tParam) - 0.06,
      mix(0.001, 0.24, tParam) + 0.06,
      smoothstep(thresh - softness, thresh + softness, r)
    );

    float disperseWeight = max(smoothstep(0.0, 0.16, d), cursorProximity * 0.50);
    float finalAlpha = mix(crispAlpha, dispersed, disperseWeight);

    outColor = vec4(uTextColor * finalAlpha, finalAlpha);
  }
`

// Felzenszwalb & Huttenlocher O(W*H) 1D squared Euclidean distance transform.
const EDT_INF = 1e9
function edt1d(f: Float32Array, d: Float32Array, v: Int32Array, z: Float32Array, n: number) {
  v[0] = 0
  z[0] = -EDT_INF
  z[1] = EDT_INF
  let k = 0
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    while (k > 0 && s <= z[k]) {
      k--
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    }
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = EDT_INF
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++
    const dx = q - v[k]
    d[q] = dx * dx + f[v[k]]
  }
}

function compute2dEdt(grid: Float32Array, w: number, h: number) {
  const maxDim = Math.max(w, h)
  const f = new Float32Array(maxDim)
  const d = new Float32Array(maxDim)
  const v = new Int32Array(maxDim)
  const z = new Float32Array(maxDim + 1)

  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x]
    edt1d(f, d, v, z, h)
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y]
  }
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) f[x] = grid[row + x]
    edt1d(f, d, v, z, w)
    for (let x = 0; x < w; x++) grid[row + x] = Math.sqrt(d[x])
  }
}

// Rasterize typography at CSS pixel size and pack an RGBA float SDF buffer:
// R = glyph alpha, G = normalized SDF (0.5 at edge), B = nearest glyph centerX / w.
function buildTypographySdfData(cssWidth: number, cssHeight: number) {
  const w = Math.max(2, Math.round(cssWidth))
  const h = Math.max(2, Math.round(cssHeight))

  const offscreen = document.createElement('canvas')
  offscreen.width = w
  offscreen.height = h
  const ctx = offscreen.getContext('2d', { willReadFrequently: true })!

  const isMobile = w < 640
  const widthRatio = isMobile ? CONFIG.targetWidthRatioMobile : CONFIG.targetWidthRatioDesktop
  const maxAllowedWidth = w * widthRatio
  const maxAllowedHeight = h * (isMobile ? 0.62 : 0.68)

  function measureTrackedLine(text: string, fontSize: number) {
    ctx.font = `${CONFIG.fontWeight} ${fontSize}px ${CONFIG.fontFamily}`
    const tracking = fontSize * CONFIG.letterSpacingEm
    const chars = Array.from(text)
    let total = 0
    for (let i = 0; i < chars.length; i++) {
      total += ctx.measureText(chars[i]).width
      if (i < chars.length - 1) total += tracking
    }
    return total
  }

  let low = 24
  let high = 440
  let bestSize = 96
  for (let iter = 0; iter < 22; iter++) {
    const mid = (low + high) * 0.5
    const widest = Math.max(...CONFIG.lines.map((line) => measureTrackedLine(line, mid)))
    const blockHeight = mid * CONFIG.lineHeightRatio * CONFIG.lines.length
    if (widest <= maxAllowedWidth && blockHeight <= maxAllowedHeight) {
      bestSize = mid
      low = mid
    } else {
      high = mid
    }
  }

  ctx.font = `${CONFIG.fontWeight} ${bestSize}px ${CONFIG.fontFamily}`
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'

  const sampleMetrics = ctx.measureText('NIHARIKA')
  const ascent = sampleMetrics.actualBoundingBoxAscent || bestSize * 0.72
  const descent = sampleMetrics.actualBoundingBoxDescent || 0
  const glyphHeight = ascent + descent

  const lineAdvance = bestSize * CONFIG.lineHeightRatio
  const totalVisualHeight = glyphHeight + lineAdvance * (CONFIG.lines.length - 1)
  const topEdgeY = (h - totalVisualHeight) * 0.5 + h * CONFIG.verticalOffsetRatio
  const firstBaselineY = topEdgeY + ascent

  const glyphBoxes: { minX: number; maxX: number; centerX: number; minY: number; maxY: number }[] = []
  for (let lineIdx = 0; lineIdx < CONFIG.lines.length; lineIdx++) {
    const text = CONFIG.lines[lineIdx]
    const tracking = bestSize * CONFIG.letterSpacingEm
    const chars = Array.from(text)
    const widths = chars.map((c) => ctx.measureText(c).width)
    let total = 0
    for (let i = 0; i < widths.length; i++) {
      total += widths[i]
      if (i < widths.length - 1) total += tracking
    }

    let cursorX = w * 0.5 - total * 0.5
    const baseY = firstBaselineY + lineIdx * lineAdvance
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], cursorX, baseY)
      glyphBoxes.push({
        minX: cursorX,
        maxX: cursorX + widths[i],
        centerX: cursorX + widths[i] * 0.5,
        minY: baseY - ascent,
        maxY: baseY + descent,
      })
      cursorX += widths[i] + tracking
    }
  }

  const imgData = ctx.getImageData(0, 0, w, h).data
  const spread = Math.max(
    CONFIG.sdfSpreadMinPx,
    Math.min(CONFIG.sdfSpreadMaxPx, bestSize * 0.14)
  )
  const pad = Math.ceil(spread) + 4

  const minY = Math.max(0, Math.floor(topEdgeY) - pad)
  const maxY = Math.min(h - 1, Math.ceil(topEdgeY + totalVisualHeight) + pad)
  const bandH = Math.max(1, maxY - minY + 1)

  const outer = new Float32Array(w * bandH)
  const inner = new Float32Array(w * bandH)

  for (let y = 0; y < bandH; y++) {
    const srcY = minY + y
    const rowOff = y * w
    for (let x = 0; x < w; x++) {
      const a = imgData[(srcY * w + x) * 4 + 3] / 255
      if (a >= 0.5) {
        outer[rowOff + x] = 0
        inner[rowOff + x] = EDT_INF
      } else {
        outer[rowOff + x] = EDT_INF
        inner[rowOff + x] = 0
      }
    }
  }

  compute2dEdt(outer, w, bandH)
  compute2dEdt(inner, w, bandH)

  const rgba = new Float32Array(w * h * 4)
  const twoSpread = spread * 2.0

  for (let y = 0; y < bandH; y++) {
    const srcY = minY + y
    const glY = h - 1 - srcY
    const bandRow = y * w
    const glRow = glY * w

    for (let x = 0; x < w; x++) {
      const a = imgData[(srcY * w + x) * 4 + 3] / 255
      const dOut = outer[bandRow + x]
      const dIn = inner[bandRow + x]

      let sd: number
      if (a > 0.001 && a < 0.999 && (dOut <= 1.5 || dIn <= 1.5)) {
        sd = a - 0.5
      } else {
        sd = a >= 0.5 ? dIn - 0.5 : -(dOut - 0.5)
      }

      const sdfNorm = Math.max(0, Math.min(1, 0.5 + sd / twoSpread))

      let bestCenterX = x / w
      let bestDist = 1e9
      for (let g = 0; g < glyphBoxes.length; g++) {
        const box = glyphBoxes[g]
        if (srcY >= box.minY - pad && srcY <= box.maxY + pad) {
          const dist = Math.abs(x - box.centerX)
          if (dist < bestDist) {
            bestDist = dist
            bestCenterX = box.centerX / w
          }
        }
      }

      const outIdx = (glRow + x) * 4
      rgba[outIdx] = a
      rgba[outIdx + 1] = sdfNorm
      rgba[outIdx + 2] = bestCenterX
      rgba[outIdx + 3] = 1.0
    }
  }

  return { w, h, rgba, fontSize: bestSize }
}

type Renderer = {
  resize: (width: number, height: number, dpr: number) => void
  render: (
    dt: number,
    elapsedSec: number,
    segments: { x1: number; y1: number; x2: number; y2: number }[],
    hasActiveMask: boolean,
    mouseNorm: { x: number; y: number },
    mouseActive: boolean
  ) => void
  clear: () => void
  dispose?: () => void
}

// Primary WebGL2 pipeline: mask FBO ping-pong (erasure + bleed + restoration) and
// composite shader (SDF glyph fill and erasure blend).
function initWebGL2(canvas: HTMLCanvasElement): Renderer | null {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    powerPreference: 'high-performance',
  })
  if (!gl) return null

  const hasFloat = !!gl.getExtension('EXT_color_buffer_float')
  const hasHalfFloat = !!gl.getExtension('EXT_color_buffer_half_float')
  if (!hasFloat && !hasHalfFloat) return null

  function compileShader(type: number, source: string) {
    const shader = gl!.createShader(type)!
    gl!.shaderSource(shader, source)
    gl!.compileShader(shader)
    if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) {
      console.warn('Shader compile error:', gl!.getShaderInfoLog(shader))
      gl!.deleteShader(shader)
      return null
    }
    return shader
  }

  function createProgram(vertSrc: string, fragSrc: string) {
    const vs = compileShader(gl!.VERTEX_SHADER, vertSrc)
    const fs = compileShader(gl!.FRAGMENT_SHADER, fragSrc)
    if (!vs || !fs) return null
    const prog = gl!.createProgram()!
    gl!.attachShader(prog, vs)
    gl!.attachShader(prog, fs)
    gl!.linkProgram(prog)
    gl!.deleteShader(vs)
    gl!.deleteShader(fs)
    if (!gl!.getProgramParameter(prog, gl!.LINK_STATUS)) {
      console.warn('Program link error:', gl!.getProgramInfoLog(prog))
      gl!.deleteProgram(prog)
      return null
    }
    return prog
  }

  const maskProgram = createProgram(VERT_SRC, MASK_FRAG_SRC)
  const compositeProgram = createProgram(VERT_SRC, COMPOSITE_FRAG_SRC)
  if (!maskProgram || !compositeProgram) return null

  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  const vbo = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const posLoc = gl.getAttribLocation(maskProgram, 'aPos')
  gl.enableVertexAttribArray(posLoc)
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)
  gl.bindVertexArray(null)

  const sdfTexture = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, sdfTexture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)

  function createMaskTarget(w: number, h: number) {
    const tex = gl!.createTexture()!
    gl!.bindTexture(gl!.TEXTURE_2D, tex)
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE)
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE)
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR)
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR)
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA16F, w, h, 0, gl!.RGBA, gl!.HALF_FLOAT, null)

    const fbo = gl!.createFramebuffer()!
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbo)
    gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, tex, 0)
    const status = gl!.checkFramebufferStatus(gl!.FRAMEBUFFER)
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null)
    return { tex, fbo, valid: status === gl!.FRAMEBUFFER_COMPLETE }
  }

  const maskUniforms = {
    uPrevMask: gl.getUniformLocation(maskProgram, 'uPrevMask'),
    uViewportSize: gl.getUniformLocation(maskProgram, 'uViewportSize'),
    uDt: gl.getUniformLocation(maskProgram, 'uDt'),
    uRadius: gl.getUniformLocation(maskProgram, 'uRadius'),
    uDelaySec: gl.getUniformLocation(maskProgram, 'uDelaySec'),
    uDurationSec: gl.getUniformLocation(maskProgram, 'uDurationSec'),
    uBleedSpeed: gl.getUniformLocation(maskProgram, 'uBleedSpeed'),
    uBleedForce: gl.getUniformLocation(maskProgram, 'uBleedForce'),
    uSegmentCount: gl.getUniformLocation(maskProgram, 'uSegmentCount'),
    uSegments: gl.getUniformLocation(maskProgram, 'uSegments'),
  }

  const compositeUniforms = {
    uSdfTex: gl.getUniformLocation(compositeProgram, 'uSdfTex'),
    uMaskTex: gl.getUniformLocation(compositeProgram, 'uMaskTex'),
    uViewportSize: gl.getUniformLocation(compositeProgram, 'uViewportSize'),
    uMouseNorm: gl.getUniformLocation(compositeProgram, 'uMouseNorm'),
    uMouseActive: gl.getUniformLocation(compositeProgram, 'uMouseActive'),
    uTextColor: gl.getUniformLocation(compositeProgram, 'uTextColor'),
    uRampWidth: gl.getUniformLocation(compositeProgram, 'uRampWidth'),
  }

  let cssW = 1
  let cssH = 1
  let fboW = 1
  let fboH = 1
  const segBuf = new Float32Array(16 * 4)
  let pingPong = [createMaskTarget(2, 2), createMaskTarget(2, 2)]
  if (!pingPong[0].valid || !pingPong[1].valid) return null
  let readIdx = 0

  function clearFBOs() {
    for (let i = 0; i < 2; i++) {
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, pingPong[i].fbo)
      gl!.viewport(0, 0, fboW, fboH)
      gl!.clearColor(0, 0, 0, 1)
      gl!.clear(gl!.COLOR_BUFFER_BIT)
    }
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null)
  }

  function rebuildTypography() {
    const sdfData = buildTypographySdfData(cssW, cssH)
    gl!.bindTexture(gl!.TEXTURE_2D, sdfTexture)
    gl!.texImage2D(
      gl!.TEXTURE_2D,
      0,
      gl!.RGBA16F,
      sdfData.w,
      sdfData.h,
      0,
      gl!.RGBA,
      gl!.FLOAT,
      sdfData.rgba
    )
  }

  function resize(width: number, height: number, dpr: number) {
    cssW = Math.max(1, width)
    cssH = Math.max(1, height)
    canvas.width = Math.max(1, Math.round(cssW * dpr))
    canvas.height = Math.max(1, Math.round(cssH * dpr))

    fboW = Math.max(2, Math.round(cssW))
    fboH = Math.max(2, Math.round(cssH))

    pingPong.forEach((t) => {
      gl!.deleteTexture(t.tex)
      gl!.deleteFramebuffer(t.fbo)
    })
    pingPong = [createMaskTarget(fboW, fboH), createMaskTarget(fboW, fboH)]
    readIdx = 0
    clearFBOs()

    rebuildTypography()
  }

  function render(
    dt: number,
    _elapsedSec: number,
    segments: { x1: number; y1: number; x2: number; y2: number }[],
    hasActiveMask: boolean,
    mouseNorm: { x: number; y: number },
    mouseActive: boolean
  ) {
    gl!.bindVertexArray(vao)

    if (hasActiveMask || segments.length > 0) {
      const writeIdx = 1 - readIdx
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, pingPong[writeIdx].fbo)
      gl!.viewport(0, 0, fboW, fboH)

      gl!.useProgram(maskProgram)
      gl!.activeTexture(gl!.TEXTURE0)
      gl!.bindTexture(gl!.TEXTURE_2D, pingPong[readIdx].tex)
      gl!.uniform1i(maskUniforms.uPrevMask!, 0)
      gl!.uniform2f(maskUniforms.uViewportSize!, cssW, cssH)
      gl!.uniform1f(maskUniforms.uDt!, dt)

      const radius = cssW < 640 ? CONFIG.eraserRadiusMobile : CONFIG.eraserRadius
      gl!.uniform1f(maskUniforms.uRadius!, radius)
      gl!.uniform1f(maskUniforms.uDelaySec!, CONFIG.restorationDelayMs / 1000)
      gl!.uniform1f(maskUniforms.uDurationSec!, CONFIG.restorationDurationMs / 1000)
      gl!.uniform1f(maskUniforms.uBleedSpeed!, CONFIG.bleedSpeedPx)
      gl!.uniform1f(maskUniforms.uBleedForce!, CONFIG.bleedForce)

      const count = Math.min(segments.length, 16)
      gl!.uniform1i(maskUniforms.uSegmentCount!, count)
      if (count > 0) {
        for (let i = 0; i < count; i++) {
          segBuf[i * 4] = segments[i].x1
          segBuf[i * 4 + 1] = cssH - segments[i].y1
          segBuf[i * 4 + 2] = segments[i].x2
          segBuf[i * 4 + 3] = cssH - segments[i].y2
        }
        gl!.uniform4fv(maskUniforms.uSegments!, segBuf)
      }

      gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4)
      readIdx = writeIdx
    }

    // The composite quad covers the whole canvas and writes every pixel
    // (transparent where there is no glyph), so no clear is needed here.
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null)
    gl!.viewport(0, 0, canvas.width, canvas.height)

    gl!.useProgram(compositeProgram)
    gl!.activeTexture(gl!.TEXTURE0)
    gl!.bindTexture(gl!.TEXTURE_2D, sdfTexture)
    gl!.uniform1i(compositeUniforms.uSdfTex!, 0)

    gl!.activeTexture(gl!.TEXTURE1)
    gl!.bindTexture(gl!.TEXTURE_2D, pingPong[readIdx].tex)
    gl!.uniform1i(compositeUniforms.uMaskTex!, 1)

    gl!.uniform2f(compositeUniforms.uViewportSize!, cssW, cssH)
    gl!.uniform2f(compositeUniforms.uMouseNorm!, mouseNorm.x, mouseNorm.y)
    gl!.uniform1f(compositeUniforms.uMouseActive!, mouseActive ? 1.0 : 0.0)
    gl!.uniform3fv(compositeUniforms.uTextColor!, CONFIG.textColorRgb)
    gl!.uniform1f(compositeUniforms.uRampWidth!, CONFIG.sdfRampWidth)

    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4)
    gl!.bindVertexArray(null)
  }

  function dispose() {
    pingPong.forEach((t) => {
      gl!.deleteTexture(t.tex)
      gl!.deleteFramebuffer(t.fbo)
    })
    gl!.deleteTexture(sdfTexture)
    gl!.deleteBuffer(vbo)
    gl!.deleteVertexArray(vao)
    gl!.deleteProgram(maskProgram)
    gl!.deleteProgram(compositeProgram)
  }

  return { resize, render, clear: clearFBOs, dispose }
}

// Canvas 2D fallback when WebGL2 float targets are unsupported.
function initCanvas2DFallback(canvas: HTMLCanvasElement): Renderer | null {
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  let cssW = 1
  let cssH = 1
  let curDpr = 1
  const textCanvas = document.createElement('canvas')
  const maskCanvas = document.createElement('canvas')
  const maskCtx = maskCanvas.getContext('2d')!
  const stamps: { x1: number; y1: number; x2: number; y2: number; radius: number; time: number }[] = []

  function drawText(width: number, height: number, dpr: number) {
    textCanvas.width = Math.max(1, Math.round(width * dpr))
    textCanvas.height = Math.max(1, Math.round(height * dpr))
    const tctx = textCanvas.getContext('2d')!
    tctx.scale(dpr, dpr)
    const isMobile = width < 640
    const maxW = width * (isMobile ? CONFIG.targetWidthRatioMobile : CONFIG.targetWidthRatioDesktop)
    const maxH = height * (isMobile ? 0.62 : 0.68)
    let low = 24
    let high = 440
    let best = 96
    for (let i = 0; i < 20; i++) {
      const mid = (low + high) * 0.5
      tctx.font = `${CONFIG.fontWeight} ${mid}px ${CONFIG.fontFamily}`
      const tracking = mid * CONFIG.letterSpacingEm
      const widest = Math.max(
        ...CONFIG.lines.map((line) => {
          const chars = Array.from(line)
          return chars.reduce(
            (s, c, idx) => s + tctx.measureText(c).width + (idx < chars.length - 1 ? tracking : 0),
            0
          )
        })
      )
      if (widest <= maxW && mid * CONFIG.lineHeightRatio * CONFIG.lines.length <= maxH) {
        best = mid
        low = mid
      } else {
        high = mid
      }
    }
    tctx.font = `${CONFIG.fontWeight} ${best}px ${CONFIG.fontFamily}`
    tctx.fillStyle = '#542333'
    tctx.textBaseline = 'alphabetic'
    const m = tctx.measureText('NIHARIKA')
    const asc = m.actualBoundingBoxAscent || best * 0.72
    const desc = m.actualBoundingBoxDescent || 0
    const lineAdv = best * CONFIG.lineHeightRatio
    const totalH = asc + desc + lineAdv * (CONFIG.lines.length - 1)
    const base0 = (height - totalH) * 0.5 + height * CONFIG.verticalOffsetRatio + asc
    CONFIG.lines.forEach((line, li) => {
      const tracking = best * CONFIG.letterSpacingEm
      const chars = Array.from(line)
      const widths = chars.map((c) => tctx.measureText(c).width)
      const w = widths.reduce((a, b) => a + b, 0) + tracking * (chars.length - 1)
      let x = width * 0.5 - w * 0.5
      chars.forEach((c, ci) => {
        tctx.fillText(c, x, base0 + li * lineAdv)
        x += widths[ci] + tracking
      })
    })
  }

  function rebuildTypography() {
    drawText(cssW, cssH, curDpr)
  }

  function resize(width: number, height: number, dpr: number) {
    cssW = Math.max(1, width)
    cssH = Math.max(1, height)
    curDpr = dpr
    canvas.width = Math.max(1, Math.round(cssW * dpr))
    canvas.height = Math.max(1, Math.round(cssH * dpr))
    maskCanvas.width = canvas.width
    maskCanvas.height = canvas.height
    drawText(cssW, cssH, dpr)
  }

  function render(
    _dt: number,
    _elapsedSec: number,
    segments: { x1: number; y1: number; x2: number; y2: number }[]
  ) {
    const now = performance.now()
    const radius = cssW < 640 ? CONFIG.eraserRadiusMobile : CONFIG.eraserRadius
    for (let i = 0; i < segments.length; i++) {
      stamps.push({
        x1: segments[i].x1,
        y1: segments[i].y1,
        x2: segments[i].x2,
        y2: segments[i].y2,
        radius,
        time: now,
      })
    }
    const life = CONFIG.restorationDelayMs + CONFIG.restorationDurationMs
    while (stamps.length > 0 && now - stamps[0].time > life) stamps.shift()

    ctx!.setTransform(1, 0, 0, 1, 0, 0)
    ctx!.clearRect(0, 0, canvas.width, canvas.height)
    ctx!.drawImage(textCanvas, 0, 0)

    if (stamps.length > 0) {
      maskCtx.setTransform(curDpr, 0, 0, curDpr, 0, 0)
      maskCtx.clearRect(0, 0, cssW, cssH)
      maskCtx.lineCap = 'round'
      maskCtx.lineJoin = 'round'
      for (let i = 0; i < stamps.length; i++) {
        const s = stamps[i]
        const age = now - s.time
        let str = 1
        if (age > CONFIG.restorationDelayMs) {
          const p = Math.min(1, (age - CONFIG.restorationDelayMs) / CONFIG.restorationDurationMs)
          str = 1 - p * p * (3 - 2 * p)
        }
        if (str <= 0.01) continue
        maskCtx.globalAlpha = str
        maskCtx.shadowColor = '#000'
        maskCtx.shadowBlur = s.radius * 0.4
        maskCtx.strokeStyle = '#000'
        maskCtx.lineWidth = s.radius * 1.5
        maskCtx.beginPath()
        maskCtx.moveTo(s.x1, s.y1)
        maskCtx.lineTo(s.x2, s.y2)
        maskCtx.stroke()
      }
      maskCtx.shadowBlur = 0
      maskCtx.globalAlpha = 1
      ctx!.globalCompositeOperation = 'destination-out'
      ctx!.drawImage(maskCanvas, 0, 0)
      ctx!.globalCompositeOperation = 'source-over'
    }
  }

  return {
    resize,
    render,
    clear: () => {
      stamps.length = 0
    },
  }
}

type Seg = { x1: number; y1: number; x2: number; y2: number }

function mountHeroTypography(
  canvas: HTMLCanvasElement,
  fallback: HTMLDivElement,
  activeRef: { current: boolean }
) {
  if (typeof window === 'undefined') return () => {}
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return () => {}

  const rendererMaybe = initWebGL2(canvas) || initCanvas2DFallback(canvas)
  if (!rendererMaybe) return () => {}
  let renderer: Renderer | null = rendererMaybe
  let holding = false
  function setHold(on: boolean) {
    if (holding === on) return
    holding = on
    hold(on)
  }

  let viewportW = 1
  let viewportH = 1
  let pendingSegments: Seg[] = []
  let lastPointer: { x: number; y: number } | null = null
  let mouseNorm = { x: 0.5, y: 0.5 }
  let mouseActive = false
  let lastActivityTime = -1
  let lastFrameTime = performance.now()
  const startTime = lastFrameTime
  const totalMaskLifetimeSec = (CONFIG.restorationDelayMs + CONFIG.restorationDurationMs) / 1000 + 0.9
  let maskCleared = true
  let fontReady = false
  let needSync = true
  let touchDown = false
  let disposed = false

  const dprNow = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxDpr)
    const budget = Math.sqrt(CONFIG.maxPixels / Math.max(1, viewportW * viewportH))
    return Math.max(0.75, Math.min(dpr, budget))
  }

  function applyResize() {
    if (!renderer) return
    const rect = canvas.getBoundingClientRect()
    viewportW = rect.width || window.innerWidth || 1
    viewportH = rect.height || window.innerHeight || 1
    renderer.resize(viewportW, viewportH, dprNow())
    renderer.render(0.016, (performance.now() - startTime) / 1000, [], false, mouseNorm, mouseActive)
    fallback.classList.add('is-hidden')
  }

  // Called once per shared scheduler frame (see lib/scheduler.ts).
  function tick(now: number) {
    if (disposed) return
    if (!activeRef.current) {
      lastPointer = null
      touchDown = false
      mouseActive = false
      pendingSegments = []
      setHold(false)
      return
    }
    if (!fontReady || !renderer) return
    if (needSync) {
      needSync = false
      applyResize()
      lastFrameTime = performance.now()
    }
    const dt = Math.min((now - lastFrameTime) / 1000, 0.05)
    lastFrameTime = now
    const elapsedSec = (now - startTime) / 1000

    const segments = pendingSegments
    pendingSegments = []

    const timeSinceActivity = lastActivityTime < 0 ? Infinity : (now - lastActivityTime) / 1000
    const hasActiveMask = timeSinceActivity <= totalMaskLifetimeSec

    if (hasActiveMask || segments.length > 0) {
      maskCleared = false
    } else if (!maskCleared) {
      renderer.clear()
      maskCleared = true
    }

    renderer.render(dt, elapsedSec, segments, hasActiveMask, mouseNorm, mouseActive)

    // The grain is gone, so frames are only needed while an erasure or its
    // restoration is on screen. The shared loop can sleep after that.
    setHold(hasActiveMask || segments.length > 0)
  }

  const unsubscribe = subscribeFrame((now) => tick(now))

  // The typography layer is fixed and fills the viewport, so client coordinates
  // are already canvas coordinates. No layout read is needed per pointer event.
  function toCanvasCoords(clientX: number, clientY: number) {
    return { x: clientX, y: clientY }
  }

  function pushPointerSample(x: number, y: number) {
    mouseNorm.x = Math.max(0, Math.min(1, x / Math.max(viewportW, 1)))
    mouseNorm.y = Math.max(0, Math.min(1, 1 - y / Math.max(viewportH, 1)))
    mouseActive = true

    if (lastPointer) {
      if (Math.abs(x - lastPointer.x) + Math.abs(y - lastPointer.y) > 0.25) {
        pendingSegments.push({ x1: lastPointer.x, y1: lastPointer.y, x2: x, y2: y })
      }
    } else {
      pendingSegments.push({ x1: x, y1: y, x2: x, y2: y })
    }

    if (pendingSegments.length > 16) pendingSegments = pendingSegments.slice(-16)

    lastPointer = { x, y }
    lastActivityTime = performance.now()
    wake()
  }

  function onPointerMove(e: PointerEvent) {
    if (!activeRef.current || !fontReady) return
    if (e.pointerType === 'touch' && !touchDown) return
    const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null
    if (coalesced && coalesced.length > 0) {
      for (let i = 0; i < coalesced.length; i++) {
        const pt = toCanvasCoords(coalesced[i].clientX, coalesced[i].clientY)
        pushPointerSample(pt.x, pt.y)
      }
    } else {
      const pt = toCanvasCoords(e.clientX, e.clientY)
      pushPointerSample(pt.x, pt.y)
    }
  }

  function onPointerDown(e: PointerEvent) {
    if (!activeRef.current || !fontReady) return
    if (e.pointerType !== 'touch') return
    touchDown = true
    lastPointer = null
    const pt = toCanvasCoords(e.clientX, e.clientY)
    pushPointerSample(pt.x, pt.y)
  }

  function onPointerEnd(e: PointerEvent) {
    if (e.pointerType !== 'touch') return
    touchDown = false
    lastPointer = null
    mouseActive = false
  }

  function onPointerLeave() {
    lastPointer = null
    touchDown = false
    mouseActive = false
  }

  let resizeRaf: number | null = null
  function onResize() {
    if (resizeRaf !== null) cancelAnimationFrame(resizeRaf)
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = null
      lastPointer = null
      if (fontReady && activeRef.current) applyResize()
      else needSync = true
      wake()
    })
  }

  const ro = new ResizeObserver(() => onResize())
  ro.observe(canvas)

  // Context loss: show the static text fallback and stop drawing. On restore,
  // rebuild the GL resources and render the SDF typography again.
  function onContextLost(e: Event) {
    e.preventDefault()
    setHold(false)
    renderer = null
    lastPointer = null
    touchDown = false
    mouseActive = false
    pendingSegments = []
    fallback.classList.remove('is-hidden')
  }

  function onContextRestored() {
    if (disposed) return
    const next = initWebGL2(canvas)
    if (!next) return
    renderer = next
    needSync = true
    wake()
  }

  canvas.addEventListener('webglcontextlost', onContextLost, false)
  canvas.addEventListener('webglcontextrestored', onContextRestored, false)

  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('pointerdown', onPointerDown, { passive: true })
  window.addEventListener('pointerup', onPointerEnd, { passive: true })
  window.addEventListener('pointercancel', onPointerEnd, { passive: true })
  window.addEventListener('pointerleave', onPointerLeave, { passive: true })
  window.addEventListener('blur', onPointerLeave)
  window.addEventListener('resize', onResize)

  // Wait for the custom font before building the SDF texture.
  ;(async () => {
    try {
      const url = `${import.meta.env.BASE_URL}fonts/LayGrotesk-Trial-Black.otf`
      const ff = new FontFace('LayGrotesk', `url("${url}")`, { weight: '900' })
      document.fonts.add(ff)
      await ff.load()
    } catch {
      // The fallback family stays; the SDF still builds with the system sans.
    }
    try {
      await document.fonts.load('900 16px "LayGrotesk"')
    } catch {
      // ignore
    }
    if (document.fonts?.ready) await document.fonts.ready
    if (disposed) return
    fontReady = true
    if (activeRef.current) applyResize()
    else needSync = true
  })()

  return () => {
    disposed = true
    setHold(false)
    unsubscribe()
    if (resizeRaf !== null) cancelAnimationFrame(resizeRaf)
    ro.disconnect()
    canvas.removeEventListener('webglcontextlost', onContextLost)
    canvas.removeEventListener('webglcontextrestored', onContextRestored)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerdown', onPointerDown)
    window.removeEventListener('pointerup', onPointerEnd)
    window.removeEventListener('pointercancel', onPointerEnd)
    window.removeEventListener('pointerleave', onPointerLeave)
    window.removeEventListener('blur', onPointerLeave)
    window.removeEventListener('resize', onResize)
    renderer?.dispose?.()
  }
}

export default function HeroTypography({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fallbackRef = useRef<HTMLDivElement>(null)
  const activeRef = useRef(active)
  activeRef.current = active

  useEffect(() => {
    const canvas = canvasRef.current
    const fallback = fallbackRef.current
    if (!canvas || !fallback) return
    return mountHeroTypography(canvas, fallback, activeRef)
  }, [])

  return (
    <>
      <canvas ref={canvasRef} className="hero-type-canvas" aria-hidden="true" />
      <div ref={fallbackRef} className="hero-type-fallback" aria-hidden="true">
        <div>
          <span>NIHARIKA</span>
          <span>AASWANI</span>
        </div>
      </div>
    </>
  )
}
