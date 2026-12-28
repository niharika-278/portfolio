import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useProgress } from '@react-three/drei'
import handLeft from '../assets/loader/hand-left.png'
import handRight from '../assets/loader/hand-right.png'
import { startHandDissolve } from './loaderDissolve'
import type { DissolveHandle } from './loaderDissolve'

// Full-screen preloader: dark screen with the two pink halftone hands
// (hands-pink.html). The real load progress (useProgress) moves the hands
// together until the fingertips touch at 100%. Then the hands dissolve into
// ink-dot particles on a canvas while the background fades from black to the
// portfolio cream. The loader then fades out onto the hero, which is already
// rendered behind it. The count timing uses rAF; the particle system lives in
// loaderDissolve.ts.
const COUNT_MS = 1400 // minimum time for the 0 -> 100 progress, eased out
const DISSOLVE_MS = 1500 // particle dissolve length
const SETTLE_MS = 100 // short hold at 100% before the dissolve starts
const FADE_MS = 450 // loader fade out to the site (must match --loader-fade in CSS)
const SCREEN_FADE_AT = 0.84 // dissolve progress where the loader starts fading out
const BG_START = 0.48 // dissolve progress where the cream background starts
const BG_END = 0.94 // dissolve progress where the cream background is full
const REDUCED_FADE_MS = 300

const HANDS = [
  { src: handLeft, delayMs: 0 },
  { src: handRight, delayMs: 0.05 * DISSOLVE_MS },
]

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export default function LoadingScreen() {
  const { progress } = useProgress()
  // reached: the progress has hit 100 and the real load is done (one-way false -> true,
  // so a burst of separate loads cannot make it jump back).
  const [reached, setReached] = useState(false)
  const [hiding, setHiding] = useState(false) // fade started
  const [removed, setRemoved] = useState(false) // unmounted
  const [dissolving, setDissolving] = useState(false) // canvas takes over from the <img> hands
  const [count, setCount] = useState(0)
  // Highest real progress seen, so the shown progress never moves back.
  const peak = useRef(0)
  peak.current = Math.max(peak.current, Math.min(Math.max(progress, 0), 100))
  const reduceRef = useRef(false)

  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const creamRef = useRef<HTMLDivElement>(null)
  const hidingRef = useRef(false)
  const hideOnce = () => {
    if (hidingRef.current) return
    hidingRef.current = true
    setHiding(true)
  }

  // Move from 0 to 100. The target is the lower of the real progress and an
  // eased minimum-duration ramp, so the hands move smoothly and wait for
  // the real assets. Reduced motion skips the ramp (see the effect below).
  useEffect(() => {
    reduceRef.current =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    if (reduceRef.current) return
    let raf = 0
    let shown = 0
    const t0 = performance.now()
    let last = t0
    const step = (now: number) => {
      // rAF timestamps can be a little behind performance.now() on the first
      // frame; never let dt go negative (it would explode the easing factor).
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000))
      last = now
      const t = Math.min(1, Math.max(0, (now - t0) / COUNT_MS))
      const ramp = 100 * (1 - Math.pow(1 - t, 3))
      const target = Math.min(peak.current, ramp)
      shown += (target - shown) * (1 - Math.pow(0.0005, dt))
      if (target >= 100 && shown >= 99.6) shown = 100
      const rounded = Math.round(shown)
      setCount((c) => (c === rounded ? c : rounded))
      if (shown >= 100) {
        setReached(true)
        return
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [])

  // Reduced motion: show the real progress directly and finish at 100%.
  useEffect(() => {
    if (!reduceRef.current) return
    const rounded = Math.round(peak.current)
    setCount((c) => (c === rounded ? c : rounded))
    if (progress >= 100) setReached(true)
  }, [progress])

  // After 100%: dissolve the hands into particles, fade the background to
  // cream, then fade the loader out and unmount. Reduced motion: no particles,
  // just a short cream crossfade and fade out.
  useEffect(() => {
    if (!reached) return
    let cancelled = false

    if (reduceRef.current) {
      const cream = creamRef.current
      if (cream) {
        cream.style.transition = `opacity ${REDUCED_FADE_MS}ms ease`
        cream.style.opacity = '1'
      }
      setDissolving(true)
      hideOnce()
      const t = window.setTimeout(() => setRemoved(true), REDUCED_FADE_MS + FADE_MS)
      return () => {
        cancelled = true
        window.clearTimeout(t)
      }
    }

    let handle: DissolveHandle | null = null
    let removeTimer = 0
    const settle = window.setTimeout(() => {
      if (cancelled) return
      const canvas = canvasRef.current
      const stage = stageRef.current
      if (!canvas || !stage) {
        setRemoved(true)
        return
      }
      handle = startHandDissolve({
        canvas,
        stage,
        hands: HANDS,
        durationMs: DISSOLVE_MS,
        onPrepared: () => {
          if (!cancelled) setDissolving(true)
        },
        onTick: (p) => {
          const cream = creamRef.current
          if (cream) cream.style.opacity = String(smooth(BG_START, BG_END, p))
          if (p >= SCREEN_FADE_AT) hideOnce()
        },
        onDone: () => {
          if (cancelled) return
          hideOnce()
          removeTimer = window.setTimeout(() => setRemoved(true), FADE_MS)
        },
      })
    }, SETTLE_MS)

    return () => {
      cancelled = true
      window.clearTimeout(settle)
      window.clearTimeout(removeTimer)
      handle?.cancel()
    }
  }, [reached])

  if (removed) return null

  return (
    <div
      className={`loading-screen${hiding ? ' is-hidden' : ''}${dissolving ? ' is-dissolving' : ''}`}
      aria-hidden="true"
    >
      <div ref={creamRef} className="loading-cream" />
      <div ref={stageRef} className="loading-stage" style={{ '--p': count / 100 } as CSSProperties}>
        <img className="loading-hand loading-hand-left" src={handLeft} alt="" draggable={false} />
        <img className="loading-hand loading-hand-right" src={handRight} alt="" draggable={false} />
      </div>
      <canvas ref={canvasRef} className="loading-canvas" />
    </div>
  )
}
