import { useEffect, useRef } from 'react'
import type { CSSProperties } from 'react'
import javaIcon from '@/assets/tools/color/java.svg'
import pythonIcon from '@/assets/tools/color/python.svg'
import cIcon from '@/assets/tools/color/c.svg'
import javascriptIcon from '@/assets/tools/color/javascript.svg'
import typescriptIcon from '@/assets/tools/color/typescript.svg'
import sqlIcon from '@/assets/tools/color/sql.svg'
import nodeIcon from '@/assets/tools/color/nodedotjs.svg'
import expressIcon from '@/assets/tools/color/express.svg'
import restIcon from '@/assets/tools/color/rest.svg'
import springBootIcon from '@/assets/tools/color/springboot.svg'
import mysqlIcon from '@/assets/tools/color/mysql.svg'
import postgresIcon from '@/assets/tools/color/postgresql.svg'
import reactIcon from '@/assets/tools/color/react.svg'
import nextIcon from '@/assets/tools/color/nextdotjs.svg'
import tailwindIcon from '@/assets/tools/color/tailwindcss.svg'
import rechartsIcon from '@/assets/tools/color/recharts.svg'
import sklearnIcon from '@/assets/tools/color/scikitlearn.svg'
import pandasIcon from '@/assets/tools/color/pandas.svg'
import numpyIcon from '@/assets/tools/color/numpy.svg'
import gitIcon from '@/assets/tools/color/git.svg'
import githubIcon from '@/assets/tools/color/github.svg'
import mavenIcon from '@/assets/tools/color/apachemaven.svg'
import vscodeIcon from '@/assets/tools/color/visualstudiocode.svg'
import intellijIcon from '@/assets/tools/color/intellijidea.svg'
import dockerIcon from '@/assets/tools/color/docker.svg'
import vercelIcon from '@/assets/tools/color/vercel.svg'
import renderIcon from '@/assets/tools/color/render.svg'

type Tool = { name: string; icon: string }

// My tech stack, in the order of the section list.
const TOOLS: Tool[] = [
  { name: 'Java', icon: javaIcon },
  { name: 'Python', icon: pythonIcon },
  { name: 'C', icon: cIcon },
  { name: 'JavaScript', icon: javascriptIcon },
  { name: 'TypeScript', icon: typescriptIcon },
  { name: 'SQL', icon: sqlIcon },
  { name: 'Node.js', icon: nodeIcon },
  { name: 'Express.js', icon: expressIcon },
  { name: 'REST APIs', icon: restIcon },
  { name: 'Spring Boot', icon: springBootIcon },
  { name: 'MySQL', icon: mysqlIcon },
  { name: 'PostgreSQL', icon: postgresIcon },
  { name: 'React', icon: reactIcon },
  { name: 'Next.js', icon: nextIcon },
  { name: 'Tailwind CSS', icon: tailwindIcon },
  { name: 'Recharts', icon: rechartsIcon },
  { name: 'Scikit-learn', icon: sklearnIcon },
  { name: 'Pandas', icon: pandasIcon },
  { name: 'NumPy', icon: numpyIcon },
  { name: 'Git', icon: gitIcon },
  { name: 'GitHub', icon: githubIcon },
  { name: 'Maven', icon: mavenIcon },
  { name: 'VS Code', icon: vscodeIcon },
  { name: 'IntelliJ IDEA', icon: intellijIcon },
  { name: 'Docker', icon: dockerIcon },
  { name: 'Vercel', icon: vercelIcon },
  { name: 'Render', icon: renderIcon },
]

// The cloud is 8 columns of 4 icons. Icons fill column by column, and the
// list repeats to fill the last slots (the drift loop needs 4 per column).
const COLUMNS = 8
const ROWS = 4
const CLOUD: Tool[] = Array.from(
  { length: COLUMNS * ROWS },
  (_, i) => TOOLS[i % TOOLS.length],
)

// Moving icon cloud, ported from omnirush (component 2: connector cloud).
// All pointer state lives inside this component: the listeners sit on the
// cloud element only, and the animation loop stops fully on pointerleave.
// Cursor moves outside the grid do not touch the icons.
export default function ToolStackCloud() {
  const cloudRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = cloudRef.current
    if (!el) return

    // Pause the CSS drift animation unless the cloud is on screen, so the
    // compositor does not animate 8 columns forever while scrolled away.
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        el.classList.toggle('is-visible', e.isIntersecting)
      }
    }, { threshold: 0.1 })
    io.observe(el)

    const pointer = el.querySelector<HTMLElement>('.team-pointer')
    const torch = el.querySelector<HTMLElement>('.team-torch')
    const icons = Array.from(el.querySelectorAll<HTMLElement>('.team-logo-column > span'))
    const touched = new Set<HTMLElement>()
    const props = ['--near', '--px', '--py', '--ux', '--uy', '--lx', '--ly']

    let raf = 0
    let mx = 0
    let my = 0 // raw pointer
    let sx = 0
    let sy = 0 // smoothed torch position
    let box = el.getBoundingClientRect()

    const clamp = (v: number) => Math.max(-1, Math.min(1, v)).toFixed(3)

    function clear(icon: HTMLElement) {
      props.forEach((p) => icon.style.removeProperty(p))
      icon.removeAttribute('data-active')
      touched.delete(icon)
    }

    function place(node: HTMLElement | null, x: number, y: number) {
      if (node) node.style.transform = 'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, 0)'
    }

    function frame() {
      sx += (mx - sx) * 0.35
      sy += (my - sy) * 0.35
      box = el!.getBoundingClientRect()
      place(torch, sx - box.left, sy - box.top)

      const boxes = icons.map((icon) => [icon, icon.getBoundingClientRect()] as const)

      for (const [icon, r] of boxes) {
        const cx = r.left + r.width / 2
        const cy = r.top + r.height / 2
        const dx = mx - cx
        const dy = my - cy
        const dist = Math.hypot(dx, dy) || 1

        // Outside the component's influence radius: fully restore.
        if (Math.min(dist, Math.hypot(sx - cx, sy - cy)) > r.width * 2.6) {
          if (touched.has(icon)) clear(icon)
          continue
        }

        touched.add(icon)
        icon.style.setProperty('--lx', (sx - r.left).toFixed(1) + 'px')
        icon.style.setProperty('--ly', (sy - r.top).toFixed(1) + 'px')
        icon.style.setProperty('--near', Math.max(0, 1 - dist / (r.width * 2.2)).toFixed(3))
        icon.style.setProperty('--px', clamp(dx / (r.width / 2)))
        icon.style.setProperty('--py', clamp(dy / (r.height / 2)))
        icon.style.setProperty('--ux', (dx / dist).toFixed(3))
        icon.style.setProperty('--uy', (dy / dist).toFixed(3))
        icon.toggleAttribute('data-active', mx >= r.left && mx <= r.right && my >= r.top && my <= r.bottom)
      }

      raf = requestAnimationFrame(frame)
    }

    function onMove(e: PointerEvent) {
      if (e.pointerType !== 'mouse') return
      mx = e.clientX
      my = e.clientY
      if (!raf) box = el!.getBoundingClientRect()
      place(pointer, mx - box.left, my - box.top)

      if (!el!.hasAttribute('data-pointer')) {
        sx = mx
        sy = my
        place(torch, mx - box.left, my - box.top)
        el!.setAttribute('data-pointer', '')
      }
      if (!raf) raf = requestAnimationFrame(frame)
    }

    function onLeave() {
      cancelAnimationFrame(raf)
      raf = 0
      el!.removeAttribute('data-pointer')
      Array.from(touched).forEach(clear)
    }

    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerleave', onLeave)

    return () => {
      io.disconnect()
      onLeave()
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
    }
  }, [])

  return (
    <div
      ref={cloudRef}
      className="team-logos"
      role="img"
      aria-label="My tech stack: Java, Python, C, JavaScript, TypeScript, SQL, Node.js, Express.js, REST APIs, Spring Boot, MySQL, PostgreSQL, React, Next.js, Tailwind CSS, Recharts, Scikit-learn, Pandas, NumPy, Git, GitHub, Maven, VS Code, IntelliJ IDEA, Docker, Vercel and Render"
    >
      {/* Only the icon columns get the edge fade. The torch and pointer sit
          outside this wrapper, so the cursor glow is never cut off. */}
      <div className="team-cloud-mask" aria-hidden="true">
        {Array.from({ length: COLUMNS }, (_, col) => (
          <div key={col} className="team-logo-column">
            {[0, 1].map((copy) =>
              CLOUD.slice(col * ROWS, col * ROWS + ROWS).map((tool, row) => (
                <span key={`${copy}-${row}`} data-name={tool.name}>
                  {/* Quote the URL: small SVGs are inlined as data URLs that contain spaces and quotes. */}
                  <i style={{ '--logo': `url("${tool.icon}")` } as CSSProperties} />
                  <span className="icon-label">{tool.name}</span>
                </span>
              )),
            )}
          </div>
        ))}
      </div>

      <div className="team-torch" aria-hidden="true" />
      <div className="team-pointer" aria-hidden="true" />
    </div>
  )
}
