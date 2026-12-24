import { Mesh, Program, Renderer, Triangle } from 'ogl'

import type { CanvasSceneRuntime } from '../canvasScenes'
import { prismFragment } from './prismShader'

export function mountPrismScene(host: HTMLElement, onFailure: () => void, onReady: () => void): CanvasSceneRuntime {
  const renderer = new Renderer({
    dpr: 1,
    alpha: true,
    antialias: false,
    depth: false
  })
  const gl = renderer.gl
  gl.disable(gl.DEPTH_TEST)
  gl.disable(gl.CULL_FACE)
  const canvas = gl.canvas as HTMLCanvasElement
  canvas.setAttribute('aria-hidden', 'true')
  host.appendChild(canvas)
  const resolution = new Float32Array(2)
  const offset = new Float32Array(2)
  const geometry = new Triangle(gl)
  const program = new Program(gl, {
    vertex: 'attribute vec2 position; void main() { gl_Position = vec4(position, 0.0, 1.0); }',
    fragment: prismFragment,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      iResolution: { value: resolution },
      iTime: { value: 0 },
      uHeight: { value: 3.5 },
      uBaseHalf: { value: 2.75 },
      uUseBaseWobble: { value: 0 },
      uRot: { value: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]) },
      uGlow: { value: 1.34 },
      uOffsetPx: { value: offset },
      uNoise: { value: 0.055 },
      uSaturation: { value: 1.42 },
      uScale: { value: 2.9 },
      uHueShift: { value: 0.18 },
      uColorFreq: { value: 1.12 },
      uBloom: { value: 1 },
      uCenterShift: { value: 0.875 },
      uInvBaseHalf: { value: 1 / 2.75 },
      uInvHeight: { value: 1 / 3.5 },
      uMinAxis: { value: 2.75 },
      uPxScale: { value: 1 },
      uTimeScale: { value: 1 },
      uLightMode: { value: 0 }
    }
  })
  const mesh = new Mesh(gl, { geometry, program })
  let frame = 0
  let animating = false
  let disposed = false
  let time = 0
  let previous = performance.now()
  const draw = () => {
    if (disposed) return
    program.uniforms.iTime.value = time
    program.uniforms.uHueShift.value = 0.18 + Math.sin(time * 0.12) * 0.08
    renderer.render({ scene: mesh })
  }
  const tick = (now: number) => {
    if (!animating || disposed) return
    time += Math.min((now - previous) / 1000, 0.1)
    previous = now
    try {
      draw()
    } catch {
      animating = false
      onFailure()
      return
    }
    frame = requestAnimationFrame(tick)
  }
  const resize = () => {
    renderer.dpr = Math.min(devicePixelRatio||1, Math.sqrt(1600000 / Math.max(1, host.clientWidth * host.clientHeight)))
    renderer.setSize(host.clientWidth || 1, host.clientHeight || 1)
    resolution[0] = gl.drawingBufferWidth
    resolution[1] = gl.drawingBufferHeight
    offset[0] = -resolution[0] * 0.13
    program.uniforms.uPxScale.value = 1 / (resolution[1] * 0.29)
    draw()
  }
  const lost = (event: Event) => {
    event.preventDefault()
    animating = false
    cancelAnimationFrame(frame)
    onFailure()
  }
  canvas.addEventListener('webglcontextlost', lost)
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  onReady()
  return {
    setAnimating(next) {
      if (next === animating || disposed) return
      animating = next
      cancelAnimationFrame(frame)
      if (next) {
        previous = performance.now()
        frame = requestAnimationFrame(tick)
      } else draw()
    },
    dispose() {
      disposed = true
      animating = false
      cancelAnimationFrame(frame)
      observer.disconnect()
      canvas.removeEventListener('webglcontextlost', lost)
      geometry.remove()
      program.remove()
      canvas.remove()
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
}
