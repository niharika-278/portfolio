// Particle dissolve for the Creation of Adam loader.
//
// Builds a particle list from the real ink pixels of the two hand images
// (one particle per occupied cell of the actual silhouette, never a bounding
// box), draws the hands on a canvas as a base layer, then lets the dots drift
// out and fade. All particles are drawn on one canvas: no React components,
// no new dependencies, no trails. The module is isolated from the rest of the
// site; LoadingScreen.tsx owns the timeline and the background change.

type HandSource = {
  src: string
  /** Extra hold before this hand starts to dissolve, in ms. */
  delayMs: number
}

type Particle = {
  x: number
  y: number
  dx: number
  dy: number
  dist: number
  delay: number
  life: number
  r: number
  alpha: number
  wob: number
  wave: number
  phase: number
  fill: string
}

export type DissolveOptions = {
  canvas: HTMLCanvasElement
  stage: HTMLElement
  hands: HandSource[]
  durationMs: number
  /** Particles are ready and the base artwork is on the canvas. */
  onPrepared?: () => void
  /** Overall progress, 0..1. */
  onTick?: (p: number) => void
  /** All particles are gone and the canvas is cleared. */
  onDone?: () => void
}

export type DissolveHandle = { cancel(): void }

const TAU = Math.PI * 2

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`loader image failed: ${src}`))
    img.src = src
  })
}

// Let the main thread breathe between pixel-scan slices.
function yieldMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

export function startHandDissolve(opts: DissolveOptions): DissolveHandle {
  let cancelled = false
  let raf = 0
  let clearCanvas = () => {}

  const run = async () => {
    const canvas = opts.canvas
    const stage = opts.stage
    const rect = stage.getBoundingClientRect()
    if (rect.width < 1 || rect.height < 1) {
      opts.onDone?.()
      return
    }

    // The canvas covers the full viewport (particles drift past the stage), and
    // every position below is in viewport CSS pixels.
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const vw = window.innerWidth
    const vh = window.innerHeight
    canvas.width = Math.max(1, Math.round(vw * dpr))
    canvas.height = Math.max(1, Math.round(vh * dpr))
    const ctx = canvas.getContext('2d', { alpha: true })
    if (!ctx) {
      opts.onDone?.()
      return
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    clearCanvas = () => ctx.clearRect(0, 0, vw, vh)

    let imgs: HTMLImageElement[]
    try {
      imgs = await Promise.all(opts.hands.map((h) => loadImage(h.src)))
    } catch {
      if (!cancelled) opts.onDone?.()
      return
    }
    if (cancelled) return

    // Fewer, larger cells on slow devices and touch screens, so weaker GPUs
    // draw fewer dots per frame. Source ink coverage is about 11%, so a 3 px
    // cell gives roughly 2,000 dots per hand.
    const coarse =
      (navigator.hardwareConcurrency ?? 8) <= 4 ||
      (window.matchMedia?.('(pointer: coarse)').matches ?? false)
    const cell = coarse ? 4 : 3
    const moveScale = Math.max(0.65, rect.width / 598)
    const dotScale = Math.max(0.7, rect.width / 683)
    const duration = opts.durationMs

    const palette = new Map<number, string>()
    const fillFor = (r: number, g: number, b: number) => {
      const key = (r << 16) | (g << 8) | b
      let fill = palette.get(key)
      if (!fill) {
        fill = `rgb(${r},${g},${b})`
        palette.set(key, fill)
      }
      return fill
    }

    const particles: Particle[] = []
    const cx = rect.left + rect.width * 0.5
    const cy = rect.top + rect.height * 0.55

    for (let hi = 0; hi < imgs.length; hi++) {
      const img = imgs[hi]
      const w = img.naturalWidth
      const h = img.naturalHeight
      if (!w || !h) continue
      const off = document.createElement('canvas')
      off.width = w
      off.height = h
      const octx = off.getContext('2d', { willReadFrequently: true })
      if (!octx) continue
      octx.drawImage(img, 0, 0)
      const data = octx.getImageData(0, 0, w, h).data

      // One chosen ink pixel per occupied cell (reservoir sample), so the
      // particles follow the real silhouette, with no block pattern.
      const cols = Math.ceil(w / cell)
      const chosen = new Map<number, number>()
      const counts = new Map<number, number>()
      const total = w * h
      const SCAN_SLICE = 40000
      let i = 0
      while (i < total) {
        const stop = Math.min(total, i + SCAN_SLICE)
        for (; i < stop; i++) {
          if (data[i * 4 + 3] < 24) continue
          const px = i % w
          const py = (i / w) | 0
          const key = (((py / cell) | 0) * cols) + ((px / cell) | 0)
          const c = (counts.get(key) ?? 0) + 1
          counts.set(key, c)
          if (c === 1 || Math.random() < 1 / c) chosen.set(key, i)
        }
        if (i < total) {
          await yieldMain()
          if (cancelled) return
        }
      }

      const handDelay = opts.hands[hi].delayMs
      const waveOffset = hi * 2.1
      const handParticles: Particle[] = []
      chosen.forEach((index) => {
        const p = index * 4
        const sx = rect.left + ((index % w) / w) * rect.width
        const sy = rect.top + (((index / w) | 0) / h) * rect.height

        // Drift outward from the middle of the stage, lifted a little upward,
        // with a random angle spread so the motion is not uniform.
        const ox = (sx - cx) / rect.width
        const oy = (sy - cy) / rect.width
        const ang = Math.atan2(oy, ox) + (Math.random() - 0.5) * 0.9
        let dx = Math.cos(ang)
        let dy = Math.sin(ang) - 0.32
        const len = Math.hypot(dx, dy) || 1
        dx /= len
        dy /= len

        // Delay: a soft wave across the art plus random stagger. Some dots
        // hold in place before they leave, so the art stays readable early on.
        const wave = 0.5 + 0.5 * Math.sin(sx * 0.045 + sy * 0.07 + waveOffset)
        const delay =
          handDelay + (Math.pow(Math.random(), 1.4) * 0.20 + wave * 0.07) * duration

        handParticles.push({
          x: sx,
          y: sy,
          dx,
          dy,
          dist: (16 + Math.random() * 50) * moveScale,
          delay,
          life: (0.44 + Math.random() * 0.24) * duration,
          r: cell * (0.30 + Math.random() * 0.22) * dotScale,
          alpha: 0.78 + Math.random() * 0.22,
          wob: (0.6 + Math.random() * 3) * moveScale,
          wave: 2.5 + Math.random() * 5,
          phase: Math.random() * TAU,
          fill: fillFor(data[p], data[p + 1], data[p + 2]),
        })
      })
      // Interleave the two hands a little so they do not dissolve in blocks.
      particles.push(...handParticles)
    }

    if (cancelled || particles.length === 0) {
      if (!cancelled) opts.onDone?.()
      return
    }

    // The base artwork (real hand images, nearest-neighbour for the pixel
    // look) fades out while the dots take over in the first 30% of the run.
    const base = imgs.map((img) => {
      const off = document.createElement('canvas')
      off.width = img.naturalWidth
      off.height = img.naturalHeight
      off.getContext('2d')?.drawImage(img, 0, 0)
      return off
    })

    const count = particles.length
    const t0 = performance.now()

    const frame = (now: number) => {
      if (cancelled) return
      const elapsed = now - t0
      const p = Math.min(1, elapsed / duration)

      ctx.globalAlpha = 1
      ctx.clearRect(0, 0, vw, vh)

      const baseT = Math.min(1, elapsed / (duration * 0.3))
      const baseAlpha = 1 - baseT * baseT * (3 - 2 * baseT)
      if (baseAlpha > 0.002) {
        ctx.imageSmoothingEnabled = false
        ctx.globalAlpha = baseAlpha
        for (let k = 0; k < base.length; k++) {
          ctx.drawImage(base[k], rect.left, rect.top, rect.width, rect.height)
        }
      }

      for (let k = 0; k < count; k++) {
        const q = particles[k]
        const local = (elapsed - q.delay) / q.life
        if (local >= 1) continue
        const a = local <= 0 ? 0 : local
        // Ease-out drift: quick release, then it slows like settling dust.
        const moved = a <= 0 ? 0 : 1 - (1 - a) * (1 - a)
        const wobble = q.wob * Math.sin(q.phase + a * q.wave) * a
        const x = q.x + q.dx * q.dist * moved - q.dy * wobble
        const y = q.y + q.dy * q.dist * moved + q.dx * wobble
        // Hold full ink, then fade over the last part of the life.
        const f = a <= 0.3 ? 0 : (a - 0.3) / 0.7
        const fade = f * f * (3 - 2 * f)
        const alpha = q.alpha * (1 - fade)
        if (alpha <= 0.004) continue
        ctx.globalAlpha = alpha
        ctx.fillStyle = q.fill
        ctx.beginPath()
        ctx.arc(x, y, q.r, 0, TAU)
        ctx.fill()
      }
      ctx.globalAlpha = 1

      opts.onTick?.(p)
      if (elapsed >= duration) {
        ctx.clearRect(0, 0, vw, vh)
        opts.onDone?.()
        return
      }
      raf = requestAnimationFrame(frame)
    }

    opts.onPrepared?.()
    raf = requestAnimationFrame(frame)
  }

  run()

  return {
    cancel() {
      cancelled = true
      cancelAnimationFrame(raf)
      clearCanvas()
    },
  }
}
