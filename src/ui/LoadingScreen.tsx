import { useEffect, useRef, useState } from 'react'
import { useProgress } from '@react-three/drei'

// Full-screen typographic preloader: reads the three LoadingManager progress
// (useProgress) and counts from 0 to 100 in Fraunces. It never counts past the
// real progress, so the scene is ready when the screen fades out and unmounts.
// Count timing uses rAF; the fade and unmount use CSS transitions + setTimeout
// (reliable in background tabs and offscreen).
const COUNT_MS = 1400 // minimum time for the 0 -> 100 count, eased out
const FADE_DELAY_MS = 400 // hold on 100% before the fade starts
const REMOVE_DELAY_MS = 1100 // unmount after the fade ends

export default function LoadingScreen() {
  const { progress } = useProgress()
  // reached: the count has hit 100 and the real load is done (one-way false -> true,
  // so a burst of separate loads cannot make the count jump back).
  const [reached, setReached] = useState(false)
  const [hiding, setHiding] = useState(false) // fade started
  const [removed, setRemoved] = useState(false) // unmounted
  const [count, setCount] = useState(0)
  // Highest real progress seen, so the count never moves back.
  const peak = useRef(0)
  peak.current = Math.max(peak.current, Math.min(Math.max(progress, 0), 100))
  const reduceRef = useRef(false)

  // Count from 0 to 100. The target is the lower of the real progress and an
  // eased minimum-duration ramp, so the number moves smoothly and waits for
  // the real assets. Reduced motion skips the count (see the effect below).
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

  // After 100%: hold briefly -> fade out -> unmount (one-shot, locked to the
  // first time reached becomes true).
  useEffect(() => {
    if (!reached) return
    const t1 = setTimeout(() => setHiding(true), FADE_DELAY_MS)
    const t2 = setTimeout(() => setRemoved(true), REMOVE_DELAY_MS)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [reached])

  if (removed) return null

  return (
    <div className={`loading-screen${hiding ? ' is-hidden' : ''}`} aria-hidden="true">
      <div className="loading-count">{count}</div>
    </div>
  )
}
