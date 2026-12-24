/** Scene ids are durable document metadata; rendering libraries stay lazy. */
export const CANVAS_SCENES = [
  { id: 'aurora', label: '极光白' },
  { id: 'side-rays', label: '暗夜光束' },
  { id: 'prism', label: '姿态棱镜' },
  { id: 'shader-gradient', label: '日落流体' },
  { id: 'shader-universe', label: '宇宙流体' },
  { id: 'shader-nighty-night', label: '深夜流体' }
] as const

export type CanvasSceneId = (typeof CANVAS_SCENES)[number]['id']
export type CanvasSceneSelection = CanvasSceneId | 'none'

export function isCanvasSceneId(value: unknown): value is CanvasSceneId {
  return CANVAS_SCENES.some((scene) => scene.id === value)
}

export interface CanvasSceneRuntime {
  setAnimating: (animating: boolean) => void
  dispose: () => void
}
