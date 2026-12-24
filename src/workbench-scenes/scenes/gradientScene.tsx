// Shader Gradient (MIT), ruucm and stone-skipper. See resources/third-party-notices.
import { useThree } from '@react-three/fiber'
import { presets, ShaderGradient, ShaderGradientCanvas } from '@shadergradient/react'
import { Component, type ReactNode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'

import type { CanvasSceneId, CanvasSceneRuntime } from '../canvasScenes'

const SETTINGS = {
  'shader-gradient': { props: presets.sunset.props, speed: 0.32 },
  'shader-universe': { props: presets.universe.props, speed: 0.12 },
  'shader-nighty-night': { props: presets.nightyNight.props, speed: 0.2 }
} as const

class SceneErrorBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.onFailure()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

function FramePolicy({
  animating,
  onReady,
  onFailure
}: {
  animating: boolean
  onReady: () => void
  onFailure: () => void
}) {
  const { gl, setFrameloop, invalidate } = useThree()
  useEffect(() => {
    setFrameloop(animating ? 'always' : 'demand')
    invalidate()
  }, [animating, setFrameloop, invalidate])
  useEffect(() => {
    const canvas = gl.domElement
    const lost = (event: Event) => {
      event.preventDefault()
      setFrameloop('never')
      onFailure()
    }
    canvas.addEventListener('webglcontextlost', lost)
    onReady()
    return () => canvas.removeEventListener('webglcontextlost', lost)
  }, [gl, onFailure, onReady, setFrameloop])
  return null
}

export function mountGradientScene(
  host: HTMLElement,
  scene: Exclude<CanvasSceneId, 'aurora' | 'side-rays' | 'prism'>,
  onFailure: () => void,
  onReady: () => void
): CanvasSceneRuntime {
  // The three presets use ambient 3d light, never remote HDR/environment assets.
  const { props, speed } = SETTINGS[scene]
  const mount = document.createElement('div')
  mount.className = 'xh-canvas-gradient-mount'
  host.appendChild(mount)
  const root = createRoot(mount)
  let lastAnimating: boolean | undefined
  const render = (animating: boolean) => {
    if (lastAnimating === animating) return
    lastAnimating = animating
    root.render(
      <SceneErrorBoundary onFailure={onFailure}>
        <ShaderGradientCanvas
          className="xh-canvas-gradient-surface"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
          pixelDensity={Math.min(devicePixelRatio||1, Math.sqrt(1600000 / Math.max(1, host.clientWidth * host.clientHeight)))}
          fov={props.fov}
          pointerEvents="none"
          lazyLoad={false}
          preserveDrawingBuffer={false}
          powerPreference="high-performance">
          <ShaderGradient
            {...props}
            type={props.type === 'sphere' ? 'sphere' : 'waterPlane'}
            range="disabled"
            envPreset={props.envPreset === 'dawn' ? 'dawn' : 'city'}
            control="props"
            lightType="3d"
            grain={props.grain === 'on' ? 'on' : 'off'}
            animate={animating ? 'on' : 'off'}
            uSpeed={speed}
            enableTransition={false}
          />
          <FramePolicy animating={animating} onReady={onReady} onFailure={onFailure} />
        </ShaderGradientCanvas>
      </SceneErrorBoundary>
    )
  }
  return {
    setAnimating: render,
    // React cannot synchronously unmount a nested root during another root's
    // commit. A separate mount element lets cleanup finish safely in a microtask.
    dispose() {
      mount.remove()
      queueMicrotask(() => root.unmount())
    }
  }
}
