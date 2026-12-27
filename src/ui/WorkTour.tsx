import { useEffect, useRef } from 'react'
import coveShot from '@/assets/projects/cove.png'
import autocartStorefrontShot from '@/assets/projects/autocart-storefront.webp'
import autocartWorkspaceShot from '@/assets/projects/autocart-workspace.webp'
import subscriptShot from '@/assets/projects/subscript.webp'
import intelliretailShot from '@/assets/projects/intelliretail.webp'
import projectoryShot from '@/assets/projects/projectory.png'
import lamb from '@/assets/projects/lamb.webp'

type Chapter = {
  id: string
  title: string
  text: string
  tags: string[]
  image?: string
  link?: string
  alt: string
  width?: number
  height?: number
}

const CHAPTERS: Chapter[] = [
  {
    id: 'lamb',
    title: 'Lamb',
    text: 'An AI-powered clinic management platform built around an intelligent voice receptionist. Lamb connects real-time voice interactions with clinic workflows, helping automate patient communication and front-desk operations.',
    tags: ['TypeScript', 'Next.js', 'Fastify', 'PostgreSQL', 'LiveKit', 'AI'],
    image: lamb,
    link: 'https://trylamb.in',
    alt: 'Lamb medical clinic management platform.',
  },
  {
    id: 'autocart',
    title: 'AutoCart',
    text: 'An AI shopping agent that researches products, evaluates alternatives and explains what makes each option worth buying. From product discovery to sandboxed PayPal checkout, every purchase remains under human control.',
    tags: ['React', 'TypeScript', 'AI Agents', 'Channel3', 'PayPal'],
    image: autocartWorkspaceShot,
    link: 'https://auto-cart-3enn.onrender.com/',
    alt: 'AutoCart workspace showing evaluated products with match scores and AI assessments.',
    width: 1600,
    height: 810,
  },
  {
    id: 'cove',
    title: 'Cove',
    text: 'A shared YouTube watching experience where friends stay in sync. Cove combines synchronized playback, real-time messaging and WebSocket communication to make watching together as simple as sharing a link.',
    tags: ['React', 'TypeScript', 'Node.js', 'WebSockets', 'Tailwind CSS'],
    image: coveShot,
    link: 'https://cove-olive-alpha.vercel.app/',
    alt: 'Cove interface showcasing a synchronized playback room.',
    width: 1345,
    height: 906,
  },
  {
    id: 'subscript',
    title: 'Subscript',
    text: 'A privacy-focused subscription tracker that brings recurring expenses into one workspace. Track monthly spending, monitor upcoming renewals and stay within budget, with data stored locally in your own MySQL database.',
    tags: ['React', 'TypeScript', 'Node.js', 'Express.js', 'MySQL', 'Recharts'],
    image: subscriptShot,
    link: 'https://subscript-n.vercel.app/',
    alt: 'Subscript dashboard showing recurring expenses, budget and subscription analytics.',
    width: 1600,
    height: 753,
  },
  {
    id: 'projectory',
    title: 'Projectory',
    text: 'A project-based learning management platform for Manipal University Jaipur. It streamlines team formation, weekly progress monitoring, milestone evaluations and project archiving through a centralized workflow.',
    tags: ['Java', 'Spring Boot', 'MySQL', 'REST APIs', 'React', 'Tailwind CSS'],
    image: projectoryShot,
    alt: 'Projectory platform sign-in page.',
    width: 1076,
    height: 576,
  },
]

/* ---------------------------------------------------------
   The rope that pulls the app windows in, ported from
   omnirush (component 1). An 18-segment Verlet rope with
   gravity sag, damping and 12 distance-constraint passes per
   fixed 1/120 s step. The path is rebuilt as a smooth
   quadratic-bezier chain every frame while it moves.
   Behaviour and constants are unchanged.
   --------------------------------------------------------- */

const SEGMENTS = 18
const DT = 1 / 120
const GRAVITY = 820 * DT * DT // ~0.0569 px per fixed step

type Point = { x: number; y: number }
type Particle = { x: number; y: number; lastX: number; lastY: number }
type RopeEnd = { start: Point; end: Point }

class Thread {
  particles: Particle[] = []
  length = 0

  constructor(a: Point, b: Point) {
    const sag = Math.min(24, Math.abs(b.y - a.y) * 0.28)

    for (let i = 0; i <= SEGMENTS; i++) {
      const t = i / SEGMENTS
      const bulge = 4 * sag * t * (1 - t)
      const x = a.x + (b.x - a.x) * t
      const y = a.y + (b.y - a.y) * t + bulge
      const prev = this.particles[i - 1]
      if (prev) this.length += Math.hypot(x - prev.x, y - prev.y)
      this.particles.push({ x, y, lastX: x, lastY: y })
    }
  }

  pin(a: Point, b: Point, snap?: boolean) {
    const p = this.particles
    const first = p[0]
    const last = p[SEGMENTS]

    if (snap) {
      for (let i = 1; i < SEGMENTS; i++) {
        const t = i / SEGMENTS
        const dx = (a.x - first.x) * (1 - t) + (b.x - last.x) * t
        p[i].x += dx
        p[i].lastX += dx
      }
    }
    Object.assign(first, a)
    Object.assign(last, b)
  }

  step(a: Point, b: Point) {
    this.pin(a, b, false)
    const p = this.particles

    // Verlet integration with inertia + gravity.
    for (let i = 1; i < SEGMENTS; i++) {
      const q = p[i]
      const vx = (q.x - q.lastX) * 0.968
      const vy = (q.y - q.lastY) * 0.968
      q.lastX = q.x
      q.lastY = q.y
      q.x += vx
      q.y += vy + GRAVITY
    }

    // Distance constraints, alternating direction to settle evenly.
    const rest = Math.max(this.length, Math.hypot(b.x - a.x, b.y - a.y)) / SEGMENTS
    for (let pass = 0; pass < 12; pass++) {
      for (let i = 0; i < SEGMENTS; i++) {
        const idx = pass % 2 ? SEGMENTS - 1 - i : i
        const c = p[idx]
        const n = p[idx + 1]
        const dx = n.x - c.x
        const dy = n.y - c.y
        const dist = Math.hypot(dx, dy)
        if (dist === 0) continue
        const diff = (dist - rest) / dist
        const amount = idx === 0 || idx === SEGMENTS - 1 ? diff : diff * 0.5
        if (idx > 0) {
          c.x += dx * amount
          c.y += dy * amount
        }
        if (idx + 1 < SEGMENTS) {
          n.x -= dx * amount
          n.y -= dy * amount
        }
      }
    }

    let motion = 0
    for (let i = 1; i < SEGMENTS; i++) {
      motion = Math.max(motion, Math.abs(p[i].x - p[i].lastX), Math.abs(p[i].y - p[i].lastY))
    }
    return motion
  }

  draw(path: SVGPathElement) {
    const p = this.particles
    const pt = (q: Point) => q.x.toFixed(2) + ' ' + q.y.toFixed(2)
    let d = 'M' + pt(p[0])
    for (let i = 1; i < SEGMENTS; i++) {
      const q = p[i]
      const n = p[i + 1]
      const mid = i === SEGMENTS - 1 ? n : { x: (q.x + n.x) / 2, y: (q.y + n.y) / 2 }
      d += 'Q' + pt(q) + ' ' + pt(mid)
    }
    path.setAttribute('d', d)
  }
}

// String-pull project tour. The list is rendered by React; the pull and rope
// simulation run in this effect on the tour element only.
export default function WorkTour() {
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const wide = window.matchMedia('(width > 760px)')
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')

    const visuals = Array.from(root.querySelectorAll<HTMLElement>('.tour-visual'))
    const apps = visuals.map((v) => v.querySelector<HTMLElement>('.tour-app'))
    const copies = Array.from(root.querySelectorAll<HTMLElement>('.tour-copy'))
    const paths = Array.from(root.querySelectorAll<SVGPathElement>('.tour-threads path'))

    const offsets = apps.map(() => 0)
    const pulls = new Map<number, { from: number; start: number }>() // window index -> { from, start }
    const copyAnims = new Map<HTMLElement, Animation>() // copy element -> WAAPI animation
    const active = new Set<number>() // rope indices currently simulating

    let ends: RopeEnd[] = []
    let ropes: Thread[] = []
    let raf = 0
    let last = 0
    let carry = 0
    let lastScroll = window.scrollY
    let goingDown = false

    // Where each rope attaches: the inner bottom corner of one window
    // to the inner top corner of the next, alternating sides.
    function measure(): RopeEnd[] {
      const box = root!.getBoundingClientRect()
      const rects = visuals.map((v) => v.getBoundingClientRect())
      return paths.map(function (_, i) {
        const a = rects[i]
        const b = rects[i + 1]
        const side = a.left < b.left ? 0.72 : 0.28
        return {
          start: { x: a.left - box.left + a.width * side, y: a.bottom - box.top },
          end: { x: b.left - box.left + b.width * (1 - side), y: b.top - box.top },
        }
      })
    }

    function pinAndDraw(i: number, snap?: boolean) {
      const e = ends[i]
      const rope = ropes[i]
      if (!e || !rope) return
      rope.pin(
        { x: e.start.x + offsets[i], y: e.start.y },
        { x: e.end.x + offsets[i + 1], y: e.end.y },
        !!snap,
      )
      rope.draw(paths[i])
    }

    function rebuild() {
      if (!wide.matches) {
        active.clear()
        ends = []
        ropes = []
        return
      }
      ends = measure()
      ropes = ends.map(function (e, i) {
        const rope = new Thread(e.start, e.end)
        pinAndDraw(i, true)
        return rope
      })
      if (pulls.size) startLoop()
    }

    function startLoop() {
      if (raf) return
      last = performance.now()
      carry = 0
      raf = requestAnimationFrame(frame)
    }

    function setOffset(i: number, value: number, snap?: boolean) {
      offsets[i] = value
      const app = apps[i]
      if (app) app.style.transform = value ? 'translateX(' + value + 'px)' : ''
      ;[i - 1, i].forEach(function (j) {
        if (j < 0 || j >= ropes.length) return
        active.add(j)
        if (snap) pinAndDraw(j, true)
      })
    }

    function frame(now: number) {
      carry += Math.min(0.05, Math.max(0, now - last) / 1000)
      last = now

      const steps = Math.floor(carry / DT)
      carry -= steps * DT
      const before = offsets.slice()

      // Spring each pulled window back into place: cubic ease-out, 820 ms.
      pulls.forEach(function (state, i) {
        const k = Math.min(1, Math.max(0, (now - state.start) / 820))
        setOffset(i, state.from * Math.pow(1 - k, 3), false)
        if (k === 1) pulls.delete(i)
      })

      // Advance the ropes with sub-frame interpolation for smooth deformation.
      active.forEach(function (i) {
        const e = ends[i]
        const rope = ropes[i]
        if (!e || !rope) return
        let motion = Infinity
        for (let s = 1; s <= steps; s++) {
          const u = s / steps
          const da = before[i] + (offsets[i] - before[i]) * u
          const db = before[i + 1] + (offsets[i + 1] - before[i + 1]) * u
          motion = rope.step(
            { x: e.start.x + da, y: e.start.y },
            { x: e.end.x + db, y: e.end.y },
          )
        }
        if (steps) rope.draw(paths[i])
        else pinAndDraw(i, false)

        if (!pulls.has(i) && !pulls.has(i + 1) && motion < 0.012) active.delete(i)
      })

      raf = pulls.size || active.size ? requestAnimationFrame(frame) : 0
    }

    function reveal(el: HTMLElement) {
      const awaiting = el.hasAttribute('data-awaiting')
      el.removeAttribute('data-awaiting')
      if (!goingDown || !awaiting || reduced.matches || el.contains(document.activeElement)) return

      const i = visuals.indexOf(el)
      if (i >= 0) {
        const r = el.getBoundingClientRect()
        const distance = wide.matches
          ? i % 2 === 0
            ? document.documentElement.clientWidth - r.left + 24
            : -r.right - 24
          : i % 2 === 1
            ? document.documentElement.clientWidth - r.left + 24
            : -r.right - 24

        setOffset(i, distance, true)
        pulls.set(i, { from: distance, start: performance.now() })
        startLoop()
      } else {
        const child = el.firstElementChild
        if (!child) return
        const anim = child.animate(
          [
            { opacity: 0, transform: 'translateY(9px) scale(.98)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 230, easing: 'cubic-bezier(.16,.8,.3,1)' },
        )
        copyAnims.set(el, anim)
        anim.onfinish = function () {
          copyAnims.delete(el)
        }
      }
    }

    function deactivate(el: HTMLElement) {
      el.removeAttribute('data-awaiting')
      const anim = copyAnims.get(el)
      if (anim) {
        anim.cancel()
        copyAnims.delete(el)
      }
      const i = visuals.indexOf(el)
      if (pulls.delete(i)) {
        setOffset(i, 0, true)
        startLoop()
      }
    }

    function reset() {
      pulls.forEach(function (_, i) {
        deactivate(visuals[i])
      })
      copyAnims.forEach(function (_, el) {
        deactivate(el)
      })
      cancelAnimationFrame(raf)
      raf = 0
      active.clear()
      rebuild()
    }

    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        const el = entry.target as HTMLElement
        if (entry.isIntersecting) {
          reveal(el)
          return
        }
        deactivate(el)
        const below = entry.boundingClientRect.top >= (entry.rootBounds ? entry.rootBounds.bottom : window.innerHeight)
        el.toggleAttribute('data-awaiting', below && !el.contains(document.activeElement))
      })
    })

    function onFocus(e: FocusEvent) {
      const target = e.target as Element | null
      const el = target?.closest<HTMLElement>('.tour-visual, .tour-copy')
      if (el) deactivate(el)
    }

    function onScroll() {
      const y = Math.max(0, window.scrollY)
      if (y === lastScroll) return
      goingDown = y > lastScroll
      lastScroll = y
      if (!goingDown && (pulls.size || copyAnims.size || active.size)) reset()
    }

    const resize = new ResizeObserver(rebuild)
    resize.observe(root)
    ;[...visuals, ...copies].forEach(function (el) {
      observer.observe(el)
      resize.observe(el)
    })

    window.addEventListener('scroll', onScroll, { passive: true })
    root.addEventListener('focusin', onFocus)
    wide.addEventListener('change', reset)
    reduced.addEventListener('change', reset)

    rebuild()

    return function destroy() {
      observer.disconnect()
      resize.disconnect()
      window.removeEventListener('scroll', onScroll)
      root.removeEventListener('focusin', onFocus)
      wide.removeEventListener('change', reset)
      reduced.removeEventListener('change', reset)
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <div ref={rootRef} className="work-tour" id="workTour">
      {CHAPTERS.map((chapter) => (
        <article key={chapter.id} className="tour-chapter">
          <div className="tour-copy">
            <div>
              <h3>{chapter.title}</h3>
              <p>{chapter.text}</p>
              <ul className="tour-tags" aria-label="Tech stack">
                {chapter.tags.map((tag) => (
                  <li key={tag}>{tag}</li>
                ))}
              </ul>
              {chapter.link && (
                <a href={chapter.link} target="_blank" rel="noopener noreferrer">
                  Explore <span aria-hidden="true">→</span>
                </a>
              )}
            </div>
          </div>
          <figure className="tour-visual">
  {chapter.image ? (
    <a
      className="tour-app"
      href={chapter.link ?? chapter.image}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={
        chapter.link
          ? `Open the ${chapter.title} project in a new tab`
          : `Open the ${chapter.title} screenshot in a new tab`
      }
    >
      <img
        src={chapter.image}
        width={chapter.width}
        height={chapter.height}
        alt={chapter.alt}
        loading="lazy"
        decoding="async"
      />
    </a>
  ) : (
    <div className="tour-app tour-placeholder" aria-label="Lamb project preview">
      <span>LAMB</span>
      <p>Intelligent healthcare workflows.</p>
      <small>PROJECT PREVIEW</small>
    </div>
  )}
</figure>
        </article>
      ))}

      <svg className="tour-threads" aria-hidden="true" focusable="false">
        {CHAPTERS.slice(1).map((chapter) => (
          <path key={chapter.id} />
        ))}
      </svg>
    </div>
  )
}
