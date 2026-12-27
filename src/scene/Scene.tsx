import { Suspense, useMemo, useRef, useEffect, useState, type MutableRefObject } from 'react'
import { useThree, useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { EffectComposer, DepthOfField, SMAA } from '@react-three/postprocessing'
import * as THREE from 'three'
import Env from './Env'
import { frameAtScrollVh } from '../data/scrollTimeline'
import { subscribeFrame, wake } from '../lib/scheduler'
import { isSceneVisible } from '../lib/sceneVisibility'
import { SITE_NAV_SCROLL_EVENT } from '../components/ui/SiteNav'

const MODEL_URL = `${import.meta.env.BASE_URL}models/niharika.glb`
useGLTF.preload(MODEL_URL)

// Camera keyframes computed from niharika.glb geometry. All values are world-space
// after the model group (position [0, 0.4, -0.7], scale 2.25).
//   focus : point on the face to explore (from the GLB decal bounds in world space)
//   az/el : camera orbit around focus in degrees (az 0 = in front of the face,
//           +az = camera on the +x side, -az = camera on the -x side)
//   dist  : dolly distance from focus in world units
//   shift : where the focus lands on screen in NDC (x<0 = left half, x>0 = right half)
//   roll  : camera roll around the view axis in degrees (cinematic tilt)
//   bokeh : depth-of-field blur strength (0 = off, sharp)
//   range : sharp depth zone around the focus point in world units
//   sticker: 1 = focus the depth of field on the sticker meshes when the glb has them
//   blur  : world units to push the DoF focus past the face (0 = sharp face, >0 = soft face)
// One key before node 0 (hero) and one key per node (M + 1 keys), plus swing keys.
type CamKey = {
  frame: number
  az: number
  el: number
  dist: number
  focus: readonly [number, number, number]
  shift: readonly [number, number]
  roll: number
  bokeh: number
  range: number
  sticker: number
  blur?: number
}
const CAM_KEYS: readonly CamKey[] = [
  // hero: frontal portrait, full face and shoulders/hands in view, centred
  { frame: 0, az: 0, el: 3, dist: 8.6, focus: [0.03, 1.04, 0.03], shift: [0, 0], roll: 0, bokeh: 0, range: 2, sticker: 0 },
  // node 1: MUJ sticker, top of the +x cheek, face LEFT, soft tilt, eyes blurred.
  // Pulled back from the macro so the head's right edge clears the text column
  // and the section text sits on the cream background.
  { frame: 50, az: 34, el: 4, dist: 2.0, focus: [0.43, 1.47, -0.08], shift: [-0.5, 0.06], roll: 3, bokeh: 8, range: 0.22, sticker: 0 },
  // soft swing between MUJ and Dean's List
  { frame: 75, az: 44, el: 6, dist: 1.5, focus: [0.44, 1.39, -0.06], shift: [0, 0.03], roll: 0, bokeh: 0, range: 2, sticker: 0 },
  // node 2: Dean's List, lower on the same cheek, macro, face RIGHT
  { frame: 100, az: 55, el: 8, dist: 0.82, focus: [0.43, 1.32, -0.07], shift: [0.46, 0.05], roll: -2.5, bokeh: 11, range: 0.085, sticker: 0 },
  // swing across the front of the face to the other cheek
  { frame: 130, az: -10, el: 2, dist: 1.9, focus: [-0.05, 1.3, 0.0], shift: [0, 0.02], roll: 0, bokeh: 0, range: 2, sticker: 0 },
  // node 3: other cheek, low angle so the face towers over the camera,
  // all three stickers (laptop, dino, IEEE) visible, face LEFT
  { frame: 150, az: -46, el: -10, dist: 1.4, focus: [-0.28, 1.28, 0.0], shift: [-0.36, 0.06], roll: 3, bokeh: 9, range: 0.16, sticker: 0 },
  // pull back
  { frame: 175, az: 4, el: 3, dist: 3.0, focus: [0.0, 1.42, 0.02], shift: [0, 0.02], roll: 0, bokeh: 0, range: 2, sticker: 0 },
  // node 4: Tech Stack, front-facing like the hero (az 0), all stickers,
  // shifted right to leave room for the tools cloud. Held to the end of the
  // page. The character stays still after this stop; the cream curtain rises
  // in front of it (see SelectedWork.tsx).
  { frame: 200, az: 0, el: 3, dist: 5.4, focus: [0.06, 1.44, 0.06], shift: [0.46, 0.02], roll: 0, bokeh: 0, range: 2, sticker: 0 },
  { frame: 268, az: 0, el: 3, dist: 5.4, focus: [0.06, 1.44, 0.06], shift: [0.46, 0.02], roll: 0, bokeh: 0, range: 2, sticker: 0 },
]
const CAM_FOV = 30
const UP = new THREE.Vector3(0, 1, 0)

// 所有光源（from reference）
function Lights() {
  const c = {
    envIntensity: 0.85,
    hemiIntensity: 1.0,
    hemiSky: '#ffffff',
    hemiGround: '#404040',
    keyIntensity: 1.55,
    keyColor: '#ffd9c6',
    keyPos: [5, 8, 5] as [number, number, number],
    fillIntensity: 1.35,
    fillColor: '#9fc6ff',
    fillPos: [-5, 4, -4] as [number, number, number],
  }

  // The key light and the model never move, so the shadow map only needs one render.
  const keyLight = useRef<THREE.DirectionalLight>(null)
  useEffect(() => {
    const l = keyLight.current
    if (!l) return
    l.shadow.autoUpdate = false
    l.shadow.needsUpdate = true
  }, [])

  return (
    <>
      <Env
        intensity={c.envIntensity}
        rotationX={0}
        rotationY={0}
        rotationZ={0}
        asBackground={false}
        bgIntensity={0.4}
        bgBlur={0}
      />
      <hemisphereLight args={[c.hemiSky, c.hemiGround, c.hemiIntensity]} />
      <directionalLight
        ref={keyLight}
        position={c.keyPos}
        intensity={c.keyIntensity}
        color={c.keyColor}
        castShadow
        shadow-mapSize={[2048, 2048]}
      />
      <directionalLight position={c.fillPos} intensity={c.fillIntensity} color={c.fillColor} />
    </>
  )
}

// Depth-of-field state shared between the camera timeline (Character) and Post.
type DofState = { focus: THREE.Vector3; bokeh: number; range: number }

// niharika.glb: model + scroll-driven camera timeline + eye follow cursor
function Character({ dofRef }: { dofRef: MutableRefObject<DofState> }) {
  const posX = 0
  const posY = 0.4
  const posZ = -0.7
  const scale = 2.25
  const rotationY = 0

  const cam = {
    damping: 0.1, // frame easing (same as reference)
    parallax: 4, // mouse orbit around the look target, degrees (same as reference)
    parallaxEase: 0.1,
  }

  const eye = {
    enabled: true,
    gain: 1,
    maxYaw: 15,
    maxPitch: 8,
    turnYaw: 65, // degrees: eyes follow the camera while it passes the side of the head
    invertX: false,
    invertY: false,
    smooth: 0.44,
    crossEye: 8,
    crossRadius: 0.25,
  }

  const get = useThree((s) => s.get)
  const { scene } = useGLTF(MODEL_URL)

  // Clone model and collect the top-level eye objects + sticker meshes.
  const { model, eyes, stickers } = useMemo(() => {
    const clone = scene.clone(true)
    const eyes: any[] = []
    const stickers: any[] = []
    clone.traverse((o: any) => {
      if (o.isMesh) {
        o.castShadow = true
        o.receiveShadow = true
        if (/sticker|decal/i.test(o.name || '')) stickers.push(o)
      }
      if (/eye/i.test(o.name || '')) {
        // My model has Eye_Left / Eye_Right parents with Eye_*_1 / Eye_*_2 child meshes.
        // Only rotate the top-level eye node; rotating children too would double the rotation.
        let nested = false
        let p = o.parent
        while (p) {
          if (/eye/i.test(p.name || '')) {
            nested = true
            break
          }
          p = p.parent
        }
        if (!nested) eyes.push({ obj: o, base: o.quaternion.clone(), x: o.position.x })
      }
    })
    // The opaque body/eye shells are closed meshes. Culling back faces halves the
    // triangles the GPU processes. Checked against all camera stops: same image.
    // Transparent decals keep their original side.
    clone.traverse((o: any) => {
      if (!o.isMesh || !o.material) return
      const list = Array.isArray(o.material) ? o.material : [o.material]
      for (const m of list) {
        // The body, eye shells and cornea are closed (convex) meshes, so back
        // faces are never visible: rendering only the front halves the triangles
        // the GPU processes.
        if (m.side === THREE.DoubleSide && !m.transparent) {
          m.side = THREE.FrontSide
          m.needsUpdate = true
        }
        // The cornea is a clear shell over the iris. Three's transmission pass
        // re-renders the opaque scene into a full-resolution MSAA + mipmapped
        // target every frame, which is the heaviest part of the camera move on
        // integrated GPUs (no resolution-scale API in r169). Drawing the cornea
        // as a specular-only additive layer (black base = no diffuse, no tint)
        // keeps its glass highlights and reflections over the eye meshes.
        if (m.transmission > 0) {
          m.transmission = 0
          m.color.setRGB(0, 0, 0)
          m.opacity = 1
          m.transparent = true
          m.depthWrite = false
          m.blending = THREE.AdditiveBlending
          m.needsUpdate = true
        }
      }
    })
    if (eyes.length > 1) {
      const xs = eyes.map((e) => e.x)
      const mid = (Math.min(...xs) + Math.max(...xs)) / 2
      eyes.forEach((e) => (e.sx = e.x < mid ? -1 : 1))
    } else {
      eyes.forEach((e) => (e.sx = 0))
    }
    return { model: clone, eyes, stickers }
  }, [scene])

  // Window-level mouse input (eased in smouse), same as reference.
  const mouse = useRef({ x: 0, y: 0 })
  const smouse = useRef({ x: 0, y: 0 })
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      // Keep the pointer state current even while the canvas is covered, so the
      // first visible frame after the curtain opens tracks the real cursor.
      // Only wake the scheduler when a frame can actually be seen: pointer
      // movement over the curtain / Projects / Contact is irrelevant to the 3D
      // scene and must not keep it drawing.
      mouse.current.x = (e.clientX / window.innerWidth) * 2 - 1
      mouse.current.y = -((e.clientY / window.innerHeight) * 2 - 1)
      if (isSceneVisible()) wake() // eyes and parallax ease, then the scene can sleep
    }
    window.addEventListener('mousemove', onMove, { passive: true })
    return () => window.removeEventListener('mousemove', onMove)
  }, [])

  // Viewport height is cached and updated on resize (no layout read per frame).
  const vhRef = useRef(typeof window !== 'undefined' ? window.innerHeight || 1 : 1)
  useEffect(() => {
    const onResize = () => {
      vhRef.current = window.innerHeight || 1
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // After the model mounts, draw for a short window so first frames settle.
  useEffect(() => {
    wake(1600)
  }, [model])

  // World-space center of the sticker meshes (if the glb has them), used as DoF focus.
  const stickerCenter = useRef<THREE.Vector3 | null>(null)

  const isMobile = useRef(
    typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches === true || window.innerWidth <= 640)
  )

  const frameSmooth = useRef(0)
  // Set by a navbar click: the next frame cuts the camera straight to the
  // scroll target instead of easing through every shot in between.
  const cutRef = useRef(false)
  useEffect(() => {
    const onNavClick = () => {
      cutRef.current = true
      wake()
    }
    window.addEventListener(SITE_NAV_SCROLL_EVENT, onNavClick)
    return () => window.removeEventListener(SITE_NAV_SCROLL_EVENT, onNavClick)
  }, [])

  const tmpEuler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'))
  const tmpQuat = useRef(new THREE.Quaternion())
  const desiredQuat = useRef(new THREE.Quaternion())
  const tmpVec = useRef(new THREE.Vector3())

  const camPos = useRef(new THREE.Vector3())
  const camTarget = useRef(new THREE.Vector3())
  const camQuat = useRef(new THREE.Quaternion())
  const camFocus = useRef(new THREE.Vector3())
  const camForward = useRef(new THREE.Vector3())
  const camRight = useRef(new THREE.Vector3())
  const camUp = useRef(new THREE.Vector3())
  const lookMat = useRef(new THREE.Matrix4())
  const paraEuler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'))
  const paraQuat = useRef(new THREE.Quaternion())

  useFrame((_, dt) => {
    const a = 1 - Math.pow(cam.damping, dt)

    // Find the sticker center once (after the group has its world matrix).
    if (stickers.length > 0 && !stickerCenter.current) {
      model.updateWorldMatrix(true, true)
      const box = new THREE.Box3()
      for (const s of stickers) box.expandByObject(s)
      if (!box.isEmpty()) stickerCenter.current = box.getCenter(new THREE.Vector3())
    }

    // 1) Scroll -> timeline frame. One rule for the whole page (scrollTimeline.ts):
    //    steady camera speed per pixel of scroll, with a short rest at each of
    //    the 4 stops. Hero, sections, gallery entry and the pinned turn all use it.
    const sVh = (window.scrollY / Math.max(1, vhRef.current)) * 100
    const frameTarget = frameAtScrollVh(sVh)
    const cut = cutRef.current
    if (cut) {
      // Navbar jump: cut straight to the destination shot and reset the mouse
      // parallax so the first frame is the exact destination view.
      cutRef.current = false
      frameSmooth.current = frameTarget
      smouse.current.x = mouse.current.x
      smouse.current.y = mouse.current.y
    } else {
      frameSmooth.current += (frameTarget - frameSmooth.current) * a
    }
    const frame = frameSmooth.current

    // 2) Sample camera keyframes (linear between keys = steady speed) and build the
    //    shot from orbit + dolly + look-at target around the focal face point.
    let k = 0
    while (k < CAM_KEYS.length - 2 && frame > CAM_KEYS[k + 1].frame) k++
    const k0 = CAM_KEYS[k]
    const k1 = CAM_KEYS[Math.min(k + 1, CAM_KEYS.length - 1)]
    const span = Math.max(1, k1.frame - k0.frame)
    const t = THREE.MathUtils.clamp((frame - k0.frame) / span, 0, 1)
    const lp = THREE.MathUtils.lerp
    const focus = camFocus.current.set(
      lp(k0.focus[0], k1.focus[0], t),
      lp(k0.focus[1], k1.focus[1], t),
      lp(k0.focus[2], k1.focus[2], t)
    )
    const az = THREE.MathUtils.degToRad(lp(k0.az, k1.az, t))
    const el = THREE.MathUtils.degToRad(lp(k0.el, k1.el, t))
    const camDist = lp(k0.dist, k1.dist, t)
    const shiftX = lp(k0.shift[0], k1.shift[0], t)
    const shiftY = lp(k0.shift[1], k1.shift[1], t)
    const roll = lp(k0.roll, k1.roll, t)
    const bokeh = lp(k0.bokeh, k1.bokeh, t)
    const range = lp(k0.range, k1.range, t)
    const stickerW = lp(k0.sticker, k1.sticker, t)
    const blur = lp(k0.blur ?? 0, k1.blur ?? 0, t)

    // Camera orbits the focal point and dollies in/out.
    camPos.current.set(
      focus.x + camDist * Math.sin(az) * Math.cos(el),
      focus.y + camDist * Math.sin(el),
      focus.z + camDist * Math.cos(az) * Math.cos(el)
    )

    const camera: any = get().camera
    const aspect = camera.isPerspectiveCamera ? camera.aspect : 1.6
    const tanV = Math.tan(THREE.MathUtils.degToRad(CAM_FOV) / 2)
    camForward.current.copy(focus).sub(camPos.current).normalize()
    camRight.current.crossVectors(camForward.current, UP).normalize()
    camUp.current.crossVectors(camRight.current, camForward.current)

    // Aim off the focus point so it lands at (shiftX, shiftY) on screen:
    // the explored facial region sits beside the content column.
    camTarget.current
      .copy(focus)
      .addScaledVector(camRight.current, -shiftX * camDist * tanV * aspect)
      .addScaledVector(camUp.current, -shiftY * camDist * tanV)
    lookMat.current.lookAt(camPos.current, camTarget.current, UP)
    camQuat.current.setFromRotationMatrix(lookMat.current)

    // 4) Copy to the active camera + orbit-style mouse parallax around the look target.
    if (camera.isPerspectiveCamera) {
      const me = 1 - Math.pow(cam.parallaxEase, dt)
      smouse.current.x += (mouse.current.x - smouse.current.x) * me
      smouse.current.y += (mouse.current.y - smouse.current.y) * me
      if (!isMobile.current) {
        const ax = THREE.MathUtils.degToRad(cam.parallax)
        paraEuler.current.set(-smouse.current.y * ax, -smouse.current.x * ax, 0)
        paraQuat.current.setFromEuler(paraEuler.current)
        tmpVec.current.copy(camPos.current).sub(camTarget.current).applyQuaternion(paraQuat.current)
        tmpVec.current.add(camTarget.current)
        camera.position.copy(tmpVec.current)
        camera.quaternion.multiplyQuaternions(paraQuat.current, camQuat.current)
      } else {
        camera.position.copy(camPos.current)
        camera.quaternion.copy(camQuat.current)
      }
      if (roll !== 0) camera.rotateZ(THREE.MathUtils.degToRad(roll))
      camera.updateMatrixWorld()
      if (camera.fov !== CAM_FOV) {
        camera.fov = CAM_FOV
        camera.updateProjectionMatrix()
      }
    }

    // 4a) Depth of field: focus on the shot focus point, or the sticker meshes
    //     when the key asks for it and the glb has them. The character group
    //     never moves: the Tech Stack shot stays still until the curtain covers it.
    const df = dofRef.current
    df.focus.copy(focus)
    if (stickerW > 0 && stickerCenter.current) df.focus.lerp(stickerCenter.current, stickerW)
    // push the sharp focus past the head along the view direction so the face goes soft
    if (blur > 0) df.focus.addScaledVector(camForward.current, blur)
    df.bokeh = bokeh
    df.range = range

    // 5) Eye follow cursor (same math as reference). Works during all camera transitions.
    if (!eye.enabled || eyes.length === 0 || isMobile.current) return
    const sx = eye.invertX ? -1 : 1
    const sy = eye.invertY ? -1 : 1

    let ax = 0
    let ay = 0
    for (const e of eyes) {
      e.obj.getWorldPosition(tmpVec.current).project(camera)
      ax += tmpVec.current.x
      ay += tmpVec.current.y
    }
    ax /= eyes.length
    ay /= eyes.length

    // Fade eye-follow out when the camera leaves the front of the face (the
    // turnaround), and instead turn the eyes toward the camera. At side angles
    // cursor-driven yaw pushes the iris under the lid and shows only the white
    // eye, while a base-pose eye looks blank in profile too. Following the
    // camera keeps the iris visible through the side pass.
    const frontal = Math.abs(Math.cos(az))
    const eyeW = THREE.MathUtils.smoothstep(frontal, 0.35, 0.75)
    const azWrap = THREE.MathUtils.euclideanModulo(az + Math.PI, Math.PI * 2) - Math.PI
    const turnMax = THREE.MathUtils.degToRad(eye.turnYaw)
    const turnYaw = THREE.MathUtils.clamp(azWrap, -turnMax, turnMax) * (1 - eyeW)

    const mx = mouse.current.x - ax
    const my = mouse.current.y - ay
    const yawBase = sx * mx * THREE.MathUtils.degToRad(eye.maxYaw) * eye.gain * eyeW + turnYaw
    const pitch = sy * -my * THREE.MathUtils.degToRad(eye.maxPitch) * eye.gain * eyeW

    const dist = Math.hypot(mx, my)
    const convWeight = THREE.MathUtils.clamp(1 - dist / eye.crossRadius, 0, 1)
    const convRad = THREE.MathUtils.degToRad(eye.crossEye) * convWeight * eyeW

    for (const e of eyes) {
      const yaw = yawBase - e.sx * convRad
      tmpEuler.current.set(pitch, yaw, 0)
      tmpQuat.current.setFromEuler(tmpEuler.current)
      desiredQuat.current.copy(tmpQuat.current).multiply(e.base)
      e.obj.quaternion.slerp(desiredQuat.current, cut ? 1 : eye.smooth)
    }
  })

  return (
    <group position={[posX, posY, posZ]} rotation={[0, (rotationY * Math.PI) / 180, 0]} scale={scale}>
      <primitive object={model} />
    </group>
  )
}

// Post-processing: DepthOfField -> SMAA. Bloom is left out because the 3D canvas
// is transparent over the hero background, and bloom adds a bright halo around
// the model on a transparent canvas.
// DoF focus, blur strength and sharp range follow the camera timeline.
//
// The bokeh scale is 0 at the hero, at the two sharp swings (frames 75 and 130)
// and from frame 175 through the end of the timeline. Running DoF there only
// burns passes that cannot change the image, so its EffectPass is switched off
// while the blur is below DOF_OFF_BELOW and back on above DOF_ON_ABOVE. The gap
// is hysteresis so a bokeh value resting on the limit cannot toggle the pass
// every frame; both limits are far below a visible blur radius.
const DOF_OFF_BELOW = 0.08
const DOF_ON_ABOVE = 0.2
const DOF_TARGET: [number, number, number] = [0, 1.4, 0.1]

function Post({ dofRef, enabled }: { dofRef: MutableRefObject<DofState>; enabled: boolean }) {
  const dof = useRef<any>(null)
  const composer = useRef<any>(null)
  const dofPass = useRef<any>(null)

  // The composer stays mounted for the whole page. Mounting/unmounting it on
  // every hero→section hop reallocates its input/output/depth targets and makes
  // the GPU recompile both effect passes (a visible hitch on each navigation).
  // `enabled=false` makes the wrapper skip composer.render() while the hero is
  // on screen, so the scene still renders directly with the canvas MSAA.
  const [prewarm, setPrewarm] = useState(true)
  const prewarmRef = useRef(true)
  useEffect(() => {
    if (!prewarm) return
    // Compile both passes once while the loading overlay still covers the
    // canvas, then give the hero back its direct render path.
    let frames = 0
    let raf = 0
    const step = () => {
      if (++frames >= 3) {
        prewarmRef.current = false
        setPrewarm(false)
      } else {
        raf = requestAnimationFrame(step)
      }
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [prewarm])

  useFrame(() => {
    const e = dof.current
    if (!e) return
    const d = dofRef.current
    if (e.target) e.target.copy(d.focus)
    e.bokehScale = d.bokeh
    if (e.cocMaterial) e.cocMaterial.focusRange = Math.max(1e-4, d.range)

    // The composer wraps each effect group in its own EffectPass (DoF and SMAA
    // are separate passes because SMAA is a convolution effect). Switching off
    // the DoF pass skips its internal render targets and composite draw while
    // SMAA keeps running on the scene buffer.
    const c = composer.current
    let pass = dofPass.current
    if (pass && !c?.passes?.includes(pass)) {
      dofPass.current = null
      pass = null
    }
    if (!pass) {
      pass = c?.passes?.find((p: any) => p.effects?.includes(e))
      if (!pass) return
      dofPass.current = pass
    }
    if (prewarmRef.current) {
      // Render the DoF pass once so its shader is compiled before it is first
      // needed; the timeline state is restored on the next frame.
      pass.enabled = true
      return
    }
    if (pass.enabled) {
      if (d.bokeh <= DOF_OFF_BELOW) pass.enabled = false
    } else if (d.bokeh >= DOF_ON_ABOVE) {
      pass.enabled = true
    }
  })

  // The R3F wrapper rebuilds its EffectPasses whenever `children` changes
  // identity. Keep the element stable so toggling `enabled` cannot re-create
  // passes (which would leak their render targets on every navigation).
  const passes = useMemo(
    () => (
      <>
        <DepthOfField
          ref={dof}
          target={DOF_TARGET as any}
          worldFocusRange={2}
          bokehScale={0}
          height={480}
        />
        <SMAA />
      </>
    ),
    []
  )

  return (
    <EffectComposer
      ref={composer}
      enabled={enabled || prewarm}
      multisampling={0}
      stencilBuffer={false}
      depthBuffer
    >
      {passes}
    </EffectComposer>
  )
}

// Connected to the shared frame scheduler. With frameloop="demand" the scene
// draws one frame per scheduler tick while input is active (scroll, pointer,
// resize, model load) and one final frame when the easing settles. When nothing
// moves, no Three.js frame is drawn.
function SceneLoop({ hero }: { hero: boolean }) {
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    // hero switches the draw path (direct MSAA render vs post composer).
    invalidate()
  }, [hero, invalidate])
  useEffect(() => {
    let lastAwake = false
    return subscribeFrame((_now, awake) => {
      // The canvas is fully hidden once the curtain (or, with reduced motion,
      // the Projects section) covers it. Skip Three.js frames then even if the
      // scheduler is still awake for the DOM layers. Scrolling back into view
      // wakes the scheduler again via App, so the next frame uses the current
      // scroll position and pointer state (no stale first frame).
      if (!isSceneVisible()) {
        lastAwake = false
        return
      }
      if (awake || lastAwake) invalidate()
      lastAwake = awake
    })
  }, [invalidate])
  return null
}

export default function Scene({ hero = false }: { hero?: boolean }) {
  const dofRef = useRef<DofState>({ focus: new THREE.Vector3(0, 1.4, 0.1), bokeh: 0, range: 2 })
  return (
    <>
      <SceneLoop hero={hero} />
      <Suspense fallback={null}>
        <Lights />
        <Character dofRef={dofRef} />
      </Suspense>
      <Post dofRef={dofRef} enabled={!hero} />
    </>
  )
}
