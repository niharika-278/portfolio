// One scroll rule for the whole page (sections, gallery entry and pinned turn):
// every camera frame takes the same amount of scroll, and the camera rests for
// a long band at each of the 4 stops so a placeholder never just flies past.
// All lengths are in vh (1vh = 1% of the screen height), so the speed feels the
// same on every screen size.
//
//   frame 0   = hero (top of the page)
//   frame 50  = stop 1, 100 = stop 2, 150 = stop 3, 200 = stop 4  (rest)
//   frame 200..268 = hold on the Tech Stack pose; the camera does not move
//   while the cream curtain rises over the section.
//
// Every leg, the first one (hero -> stop 1) included, moves 50 frames in 88vh
// of scroll (1.76vh per frame), so the camera speed is the same on all legs.

export const STOP_FRAMES = [50, 100, 150, 200] as const
export const REST_VH = 64 // long rest at each stop, in scroll (about 6 wheel notches)
export const SNAP_MARGIN_VH = 4 // idle snap also catches a stop missed by this much scroll
export const PX_PER_FRAME_VH = 1.76 // scroll per camera frame (50 frames = 88vh)
export const TOTAL_FRAMES = 268

// Each stop's section top sits 30vh from the top of the screen at mid rest.
export const STOP_LINE_VH = 30

// Layout that follows the rule (in vh):
//   hero     0..HERO_VH  first screen, scroll cue at its bottom
//   sections SECTION_VH each, top of section k sits at HERO_VH + SECTION_VH * (k - 1)
//   curtain  CURTAIN_START_VH..CURTAIN_END_VH  cream panel rises over Tech Stack
//   projects LAST_SECTION_BOTTOM_VH..  Projects section on the cream panel
export const LEG_SCROLL_VH = 50 * PX_PER_FRAME_VH // 88: scroll per 50-frame leg
export const SECTION_VH = LEG_SCROLL_VH + REST_VH // 152
export const HERO_SCROLL_VH = LEG_SCROLL_VH // 88: scroll to the start of rest 1
export const HERO_VH = HERO_SCROLL_VH + STOP_LINE_VH + REST_VH / 2
export const LAST_SECTION_BOTTOM_VH = HERO_VH + 4 * SECTION_VH

// Rest ranges (scroll vh) for the 4 stops.
const RESTS: { start: number; end: number }[] = []
for (let k = 0; k < STOP_FRAMES.length; k++) {
  const start = k === 0 ? HERO_SCROLL_VH : RESTS[k - 1].end + LEG_SCROLL_VH
  RESTS.push({ start, end: start + REST_VH })
}
export const REST_STARTS_VH = RESTS.map((r) => r.start)
export const STOP_MID_VH = RESTS.map((r) => (r.start + r.end) / 2)

const LAST_STOP = STOP_FRAMES[STOP_FRAMES.length - 1]
export const LAST_REST_END_VH = RESTS[RESTS.length - 1].end

// Curtain + Projects. Right after the Tech Stack rest ends, a fixed burgundy
// panel rises from the bottom of the screen to the top over 100vh of scroll,
// one pixel per pixel (it starts at the rest end so there is no dead scroll).
// The avatar stays still, so the panel simply covers it. The panel then stays
// in place and becomes the Projects background.
export const CURTAIN_START_VH = LAST_REST_END_VH // 608
export const CURTAIN_END_VH = CURTAIN_START_VH + 100 // 708
// The Projects section (top at LAST_SECTION_BOTTOM_VH) arrives at the viewport
// top and pins after the panel is up. The cards then enter, staggered, over
// CARD_REVEAL_VH of scroll.
export const CARD_REVEAL_START_VH = LAST_SECTION_BOTTOM_VH // 758
export const CARD_REVEAL_VH = 36
// Projects section height. It is pinned (sticky) for PROJECTS_VH - 100vh, so
// the showcase holds still while the cards enter.
export const PROJECTS_VH = 150
// Longest camera leg: the frame reaches TOTAL_FRAMES after the last rest.
export const CAMERA_END_VH = LAST_REST_END_VH + (TOTAL_FRAMES - LAST_STOP) * PX_PER_FRAME_VH

// Camera frame for a scroll position in vh. Flat inside each rest, linear
// everywhere else, so the camera speed per pixel of scroll stays steady within
// each leg.
export function frameAtScrollVh(s: number): number {
  let prevEnd = 0
  let prevFrame = 0
  for (let k = 0; k < STOP_FRAMES.length; k++) {
    const f = STOP_FRAMES[k]
    const { start, end } = RESTS[k]
    const legFrames = k === 0 ? STOP_FRAMES[0] : STOP_FRAMES[k] - STOP_FRAMES[k - 1]
    if (s <= start) return prevFrame + Math.max(0, s - prevEnd) / (LEG_SCROLL_VH / legFrames)
    if (s <= end) return f
    prevEnd = end
    prevFrame = f
  }
  const frame = prevFrame + (s - prevEnd) / PX_PER_FRAME_VH
  return Math.min(TOTAL_FRAMES, Math.max(0, frame))
}

