import { useEffect, useRef } from 'react'
import { useReducedMotion } from '@/lib/useReducedMotion'
import {
  CARD_REVEAL_START_VH,
  CURTAIN_END_VH,
  CURTAIN_START_VH,
} from '@/data/scrollTimeline'
import WorkTour from '@/ui/WorkTour'

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

// Burgundy curtain + Projects section, mounted right after Tech Stack.
//
// The fixed .projects-curtain panel rises from the bottom of the viewport to
// the top after the last rest, covering the fixed 3D canvas (the avatar does
// not move). It stays in place as the Projects background. The Projects
// section is painted above the panel and holds the string-pull project tour
// (WorkTour.tsx), which runs its own rope and reveal logic.
//
// One scroll listener drives the curtain and the heading, so they cannot
// fall out of sync. Every value is a pure function of scrollY.
export default function SelectedWork() {
  const reduceMotion = useReducedMotion()
  const curtainRef = useRef<HTMLDivElement>(null)
  const headRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = document.documentElement
    // The navbar switches to cream ink when the Projects surface is under it:
    // once the burgundy curtain has fully covered the screen, or, with reduced
    // motion (no curtain), once the burgundy Projects section reaches the top.
    const navAtVh = reduceMotion ? CARD_REVEAL_START_VH : CURTAIN_END_VH
    const applyNav = (sVh: number) => {
      root.classList.toggle('is-projects', sVh >= navAtVh)
    }

    if (reduceMotion) {
      const onScroll = () => {
        const vh = window.innerHeight || 1
        applyNav((window.scrollY / vh) * 100)
      }
      onScroll()
      window.addEventListener('scroll', onScroll, { passive: true })
      window.addEventListener('resize', onScroll)
      return () => {
        window.removeEventListener('scroll', onScroll)
        window.removeEventListener('resize', onScroll)
        root.classList.remove('is-projects')
      }
    }

    let raf = 0

    const apply = () => {
      raf = 0
      const vh = window.innerHeight || 1
      const sVh = (window.scrollY / vh) * 100
      applyNav(sVh)

      // 1) Curtain: the burgundy top edge moves up 1:1 with scroll, from the
      //    bottom of the screen at CURTAIN_START_VH to the top at CURTAIN_END_VH,
      //    then stays in place as the Projects background.
      const p = clamp01(
  (sVh - CURTAIN_START_VH) /
  (CURTAIN_END_VH - CURTAIN_START_VH)
)

const curtain = curtainRef.current

if (curtain) {
  // Move curtain upwards.
  curtain.style.transform =
    `translate3d(0, ${((1 - p) * 100).toFixed(3)}%, 0)`

  // Preserve diagonal until the final 5% of the transition.
  const straightenProgress = clamp01((p - 0.95) / 0.05)
  const diagonal = 22 * (1 - straightenProgress)

  curtain.style.clipPath = `polygon(
    0 ${diagonal.toFixed(3)}%,
    100% 0%,
    100% 100%,
    0 100%
  )`
}

      // 2) Projects heading fades up over the last part of the rise.
      const hp = clamp01((p - 0.84) / 0.16)
      const head = headRef.current
      if (head) {
        head.style.opacity = hp.toFixed(3)
        head.style.transform = `translate3d(0, ${((1 - hp) * 16).toFixed(2)}px, 0)`
      }
    }

    const schedule = () => {
      if (raf === 0) raf = requestAnimationFrame(apply)
    }

    apply()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      root.classList.remove('is-projects')
      // Hand the styles back to CSS (reduced motion, remount).
      if (curtainRef.current) curtainRef.current.style.transform = ''
      if (headRef.current) {
        headRef.current.style.opacity = ''
        headRef.current.style.transform = ''
      }
    }
  }, [reduceMotion])

  return (
    <>
      {/* Fixed burgundy curtain. z-index 20 inside .content (z-index 10):
          above the Tech Stack section and the 3D canvas, below the Projects
          section. It stays in place as the Projects background. */}
      <div ref={curtainRef} className="projects-curtain" aria-hidden="true" />

      <section id="projects" className="projects">
        {/* Navbar PROJECTS target: the Projects heading. scroll-margin-top in
            styles.css lands it ~30px from the viewport top. */}
        <div className="projects-inner">
          <div ref={headRef} id="selected-work" className="projects-head">
            <h2>Projects</h2>
          </div>
          <WorkTour />
        </div>
      </section>
    </>
  )
}
