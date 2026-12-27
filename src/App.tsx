import { Suspense, useEffect, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import * as THREE from 'three'
import Scene from './scene/Scene'
import LoadingScreen from './ui/LoadingScreen'
import SiteNav, { SITE_NAV_SCROLL_EVENT } from '@/components/ui/SiteNav'
import SelectedWork from './ui/SelectedWork'
import Contact from './ui/Contact'
import HeroTypography from './ui/HeroTypography'
import HeroHandwriting from './ui/HeroHandwriting'
import ToolStackCloud from './ui/ToolStackCloud'
import {
  HERO_VH,
  REST_VH,
  SECTION_VH,
  SNAP_MARGIN_VH,
  STOP_MID_VH,
} from './data/scrollTimeline'
import { wake } from './lib/scheduler'
import { isSceneVisible } from './lib/sceneVisibility'

// Placeholder sections only. Real content comes later.
// side = where the text sits; the character sits on the opposite side.
type PortfolioSection = {
  id: string
  /** Stable in-page anchor, set only where the navbar links to a section. */
  anchor?: string
  side: 'left' | 'right'
  date?: string
  title: string
  note: string
}

const SECTIONS: PortfolioSection[] = [
  // Stop 1: the camera focuses on the MUJ sticker on the model's cheek, so
  // this is the section the navbar's ABOUT link lands on.
  { id: 'point-1', anchor: 'about', side: 'right', date: '2024 - 2028', title: 'Manipal University Jaipur', note: 'B.Tech in Computer Science and Engineering\nCGPA: 9.65/10.00' },
  { id: 'point-2', side: 'left', date: '', title: '5× Dean’s List Honouree', note: 'Recognised for consistent academic excellence across five consecutive semesters at Manipal University Jaipur.' },
  {
    id: 'point-3',
    side: 'right',
    date: '',
    title: 'Beyond the Classroom',
    note: '01 — LEADERSHIP\nIEEE Women in Engineering\nJunior Coordinator, Editorial | 2024–2025\n\n02 — CERTIFICATIONS\nNPTEL — Design & Analysis of Algorithms · Top 5%\nNPTEL — Data Structures & Algorithms using Python · Top 5%\nRed Hat Academy — System Administration I & II\nGoogle Cybersecurity Professional Certificate',
  },
  // Stop 4: Tech Stack slot. The card and icon orbit were removed; new
  // content will replace them here.
  { id: 'point-4', anchor: 'tech-stack', side: 'left', date: '', title: '', note: '' },
]

// Idle snap: when scrolling stops near any placeholder rest, ease the page to
// the middle of that rest so a fast flick cannot skip the placeholder.
// Soft version: it waits a bit longer, starts slow, only pulls a short way,
// and never pulls back against a scroll that is leaving the stop.
const SNAP_IDLE_MS = 220
const SNAP_MS_PER_VH = 14

function useStopSnap() {
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    let idle = 0
    let raf = 0
    let snapping = false
    // Last scroll direction: -1 up, 1 down, 0 unknown.
    let dir = 0
    let lastY = window.scrollY
    // True while a navbar jump is in flight; the idle snap stays out of its
    // way and releases once the jump's scroll events stop.
    let navScrolling = false
    let navRelease = 0

    const holdForNav = () => {
      navScrolling = true
      window.clearTimeout(navRelease)
      navRelease = window.setTimeout(() => {
        navScrolling = false
      }, SNAP_IDLE_MS + 100)
    }

    const cancel = () => {
      if (!snapping) return
      cancelAnimationFrame(raf)
      snapping = false
    }

    const snapTo = (target: number) => {
      const vh = window.innerHeight || 1
      const startY = window.scrollY
      const delta = target - startY
      if (Math.abs(delta) < 2) return
      const dur = Math.min(1100, 450 + (Math.abs(delta) / vh) * 100 * SNAP_MS_PER_VH)
      const t0 = performance.now()
      snapping = true
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / dur)
        // Cosine ease: slow start and slow end, so the pull never jerks.
        const e = (1 - Math.cos(Math.PI * t)) / 2
        window.scrollTo(0, startY + delta * e)
        if (t < 1) {
          raf = requestAnimationFrame(step)
        } else {
          snapping = false
          lastY = window.scrollY
        }
      }
      raf = requestAnimationFrame(step)
    }

    const onIdle = () => {
      if (snapping) return
      const vh = window.innerHeight || 1
      const sVh = (window.scrollY / vh) * 100
      let best = -1
      let bestDist = Infinity
      for (const mid of STOP_MID_VH) {
        const d = Math.abs(sVh - mid)
        if (d < bestDist) {
          bestDist = d
          best = mid
        }
      }
      if (best < 0 || bestDist > REST_VH / 2 + SNAP_MARGIN_VH) return
      // If the last scroll was moving away from the stop (the user is leaving
      // it), do not pull them back. This keeps a small nudge from feeling stuck.
      const away = (sVh - best) * dir > 0
      if (dir !== 0 && away && Math.abs(sVh - best) > 1) return
      snapTo((best / 100) * vh)
    }

    const onScroll = () => {
      if (snapping) return
      const y = window.scrollY
      const dy = y - lastY
      if (dy !== 0) {
        dir = dy > 0 ? 1 : -1
        lastY = y
      }
      if (navScrolling) {
        // Navbar jump in flight: keep the snap away while its scroll events
        // arrive, then hand back control without snapping (the nav lands
        // exactly on its top / rest / end targets).
        holdForNav()
        if (isSceneVisible()) wake()
        return
      }
      window.clearTimeout(idle)
      idle = window.setTimeout(onIdle, SNAP_IDLE_MS)
      if (isSceneVisible()) wake()
    }
    const onNavScroll = () => {
      cancel()
      window.clearTimeout(idle)
      holdForNav()
    }
    const onInput = () => {
      cancel()
      window.clearTimeout(idle)
      // A wheel / touch / key / pointer interrupt hands control straight
      // back to the normal snap behaviour.
      navScrolling = false
      window.clearTimeout(navRelease)
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('wheel', onInput, { passive: true })
    window.addEventListener('touchstart', onInput, { passive: true })
    window.addEventListener('keydown', onInput)
    window.addEventListener('pointerdown', onInput)
    window.addEventListener(SITE_NAV_SCROLL_EVENT, onNavScroll)
    return () => {
      window.clearTimeout(idle)
      window.clearTimeout(navRelease)
      cancel()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('wheel', onInput)
      window.removeEventListener('touchstart', onInput)
      window.removeEventListener('keydown', onInput)
      window.removeEventListener('pointerdown', onInput)
      window.removeEventListener(SITE_NAV_SCROLL_EVENT, onNavScroll)
    }
  }, [])
}

// The typography fades out over the first half of the hero scroll. The video
// background stays fixed behind the model for the whole page.
const HERO_FADE_START = 0.04
const HERO_FADE_END = 0.5

// Numbers inside Brandes headings use Fraunces (Brandes has no numerals).
const NUM_TOKEN = /(\d[\d.,]*[×x%]?)/g
function withNumberFont(text: string) {
  return text.split(NUM_TOKEN).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="heading-num">
        {part}
      </span>
    ) : (
      part
    ),
  )
}

export default function App() {
  const heroTypeRef = useRef<HTMLDivElement>(null)
  const heroNotesRef = useRef<HTMLDivElement>(null)
  const [heroOn, setHeroOn] = useState(true)
  const heroOnRef = useRef(true)

  // The scroll cue is only for the hero. Hide it once scrolling starts so it
  // does not sit over the face in the close-up shots.
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useStopSnap()

  useEffect(() => {
    const apply = () => {
      const vh = window.innerHeight || 1
      const f = Math.min(1, Math.max(0, (window.scrollY / vh - HERO_FADE_START) / (HERO_FADE_END - HERO_FADE_START)))
      const hidden = f >= 0.999 ? 'hidden' : 'visible'
      const type = heroTypeRef.current
      if (type) {
        type.style.opacity = String(1 - f)
        type.style.visibility = hidden
      }
      const notes = heroNotesRef.current
      if (notes) {
        notes.style.opacity = String(1 - f)
        notes.style.visibility = hidden
      }
      // Only update React state when the value really changes (one time at the
      // end of the hero fade), so scrolling does not re-render the tree.
      const on = f < 0.999
      if (on !== heroOnRef.current) {
        heroOnRef.current = on
        setHeroOn(on)
      }
    }
    const onScroll = () => {
      apply()
      // Only wake the scene while it can actually be seen: once the curtain
      // (or, with reduced motion, the Projects section) covers the canvas,
      // there is nothing behind it to redraw.
      if (isSceneVisible()) wake()
    }
    const onResize = () => {
      apply()
      if (isSceneVisible()) wake()
    }
    apply()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)
    wake()
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return (
    <>
      <LoadingScreen />

      {/* Persistent navigation: fixed top-right for the whole scroll. */}
      <SiteNav />

      {/* Background video: fixed behind the model for the whole scroll. */}
      <div className="hero-bg" aria-hidden="true">
        
      </div>

      {/* Interactive typography: hero only, behind the model, fades out on scroll. */}
      <div ref={heroTypeRef} className="hero-type" aria-hidden="true">
        <HeroTypography active={heroOn} />
      </div>

      {/* Fixed 3D stage. pointer-events: none -> no drag, no zoom, no orbit.
          frameloop="demand": the scene renders only when the shared scheduler
          invalidates it (scroll, pointer, resize, easing). */}
      <div className="scene-bg">
        <Canvas
          shadows={{ type: THREE.PCFShadowMap }}
          frameloop="demand"
          dpr={[1, 1.5]}
          camera={{ position: [0, 1.75, 6], fov: 30, near: 0.1, far: 500 }}
          gl={{ antialias: true, stencil: false, depth: true, toneMapping: THREE.NoToneMapping }}
        >
          <Suspense fallback={null}>
            <Scene hero={heroOn} />
          </Suspense>
        </Canvas>
      </div>

      {/* Handwritten annotations: hero only, fades out with the typography. */}
      <div ref={heroNotesRef} className="hero-notes">
        <HeroHandwriting />
      </div>

      {/* Scrollable content. Scroll position drives the camera timeline. */}
      <main className="content">
        {/* Hero height comes from HERO_VH (scrollTimeline.ts). The hero is the first screen. */}
        <section id="home" className="hero" style={{ minHeight: `${HERO_VH}vh`, paddingBottom: `${HERO_VH - 100 + 5}vh` }}>
          <div className={`scroll-cue${scrolled ? ' is-hidden' : ''}`} aria-hidden="true">
            <span>SCROLL</span>
            <span className="scroll-cue-line" />
          </div>
        </section>

        {SECTIONS.map((s, i) => (
          <section key={s.id} id={s.anchor} className={`placeholder ${s.side}`} data-point={s.id} style={{ minHeight: `${SECTION_VH}vh` }}>
            {/* point-4 is the Tech Stack slot: the moving icon cloud sits on
                the left, next to the 3D model. */}
            {s.id === 'point-4' ? (
              <div className="tools-cloud">
                <h2 className="tools-cloud-title">The tools I build with</h2>
                <ToolStackCloud />
              </div>
            ) : (
              <div className="placeholder-card">
                {s.date !== '' && <span className="placeholder-no">{s.date ?? `0${i + 1}`}</span>}
                <h2>{withNumberFont(s.title)}</h2>
                <p>
                  {s.note.split('\n').map((line, li, arr) => (
                    <span key={li}>
                      {/^(?:\d\d — |Languages$|Backend$|Databases$|Frontend$|AI\/ML & Data$|Tools$)/.test(line) ? <strong>{line}</strong> : line}
                      {li < arr.length - 1 ? '\n' : ''}
                    </span>
                  ))}
                </p>
              </div>
            )}
          </section>
        ))}

        {/* Burgundy curtain + Projects. The panel rises over the Tech Stack
            section (and the fixed 3D canvas), then stays as the Projects
            background. The navbar's PROJECTS link lands inside this section. */}
        <SelectedWork />

        {/* Editorial Contact section, directly after Projects. */}
        <Contact />
      </main>
    </>
  )
}
