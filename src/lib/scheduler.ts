// One requestAnimationFrame loop shared by the hero layers.
//
// - Subscribers get one call per frame while the loop is running.
// - `hold(true)` keeps the loop running (used by the typography while it is
//   visible, because its grain is animated every frame).
// - `wake()` keeps the loop running for a short time after input (scroll,
//   pointer, resize). The 3D scene uses this window to render and settle, then
//   it stops drawing until something moves again.
// - The loop stops completely when nobody holds it and no input woke it.
export type FrameFn = (now: number, awake: boolean) => void

const subs = new Set<FrameFn>()
let raf = 0
let holds = 0
let wakeUntil = 0

function shouldRun(now: number) {
  return holds > 0 || now < wakeUntil
}

function loop(now: number) {
  raf = 0
  // awake = there was input in the last WAKE_MS milliseconds.
  const awake = now < wakeUntil
  for (const fn of subs) fn(now, awake)
  if (subs.size > 0 && shouldRun(now) && !document.hidden) {
    raf = requestAnimationFrame(loop)
  }
}

function ensure() {
  if (raf !== 0 || subs.size === 0 || document.hidden) return
  if (!shouldRun(performance.now())) return
  raf = requestAnimationFrame(loop)
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) ensure()
  })
}

export function subscribeFrame(fn: FrameFn): () => void {
  subs.add(fn)
  ensure()
  return () => {
    subs.delete(fn)
  }
}

export const WAKE_MS = 1200

export function wake(ms: number = WAKE_MS) {
  wakeUntil = Math.max(wakeUntil, performance.now() + ms)
  ensure()
}

export function hold(on: boolean) {
  holds = Math.max(0, holds + (on ? 1 : -1))
  if (holds > 0) ensure()
}
