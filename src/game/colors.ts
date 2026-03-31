import type { Point } from './types'

export function randomHexColor(): string {
  // Vivid, slightly constrained palette for better contrast.
  const r = Math.floor(80 + Math.random() * 175)
  const g = Math.floor(80 + Math.random() * 175)
  const b = Math.floor(80 + Math.random() * 175)
  return `rgb(${r}, ${g}, ${b})`
}

export function pointsEqual(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n))
}

