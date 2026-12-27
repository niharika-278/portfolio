import { CARD_REVEAL_START_VH, CURTAIN_END_VH } from '@/data/scrollTimeline'

// Whether the fixed 3D canvas can still be seen at a given scroll position.
// This is derived from the same timeline constants that drive the camera and
// the curtain (SelectedWork.tsx), so there is no second "magic" scroll height
// to keep in sync when the layout changes.
//
// - Normal motion: the burgundy curtain finishes rising at CURTAIN_END_VH and
//   becomes the opaque Projects background. The camera timeline keeps easing
//   until CAMERA_END_VH, but by then the canvas is completely covered.
// - Reduced motion: there is no rising panel. The opaque Projects section
//   reaches the top of the viewport at CARD_REVEAL_START_VH; until then part of
//   the canvas is still visible, so eye follow / parallax still need frames
//   even though the camera pose stopped changing at CAMERA_END_VH.
export function sceneCoverVh(reducedMotion: boolean): number {
  return reducedMotion ? CARD_REVEAL_START_VH : CURTAIN_END_VH
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  )
}

export function isSceneVisibleAt(sVh: number, reducedMotion = prefersReducedMotion()): boolean {
  return sVh < sceneCoverVh(reducedMotion)
}

/** Live visibility of the canvas, including tab visibility. */
export function isSceneVisible(): boolean {
  if (typeof window === 'undefined' || document.hidden) return false
  const vh = window.innerHeight || 1
  return isSceneVisibleAt((window.scrollY / vh) * 100)
}
