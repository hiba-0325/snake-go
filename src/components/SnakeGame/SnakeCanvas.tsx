import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Direction, GameState, Point } from '../../game/types'
import './SnakeGame.css'

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function posToCanvas(p: Point, cellSize: number): { x: number; y: number } {
  return { x: p.x * cellSize, y: p.y * cellSize }
}

export function SnakeCanvas({
  state,
  onDirectionRequest,
  children,
}: {
  state: GameState
  onDirectionRequest: (dir: Direction) => void
  children?: ReactNode
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [size, setSize] = useState(0)

  const stateRef = useRef(state)
  useLayoutEffect(() => {
    stateRef.current = state
  }, [state])

  const swipeStartRef = useRef<{ x: number; y: number } | null>(null)
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const rafRef = useRef<number | null>(null)

  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const next = Math.floor(entry.contentRect.width)
      setSize(next)
    })

    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (size <= 0) return
    const canvas = canvasRef.current
    if (!canvas) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const pxSize = Math.floor(size * dpr)
    canvas.width = pxSize
    canvas.height = pxSize

    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    // Build a cached background for better contrast/performance.
    const gridSize = stateRef.current.gridSize
    const cellSize = size / gridSize
    const bg = document.createElement('canvas')
    bg.width = Math.floor(size * dpr)
    bg.height = Math.floor(size * dpr)
    const bgCtx = bg.getContext('2d')
    if (bgCtx) {
      bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0)

      // Subtle checkerboard depth.
      for (let y = 0; y < gridSize; y++) {
        for (let x = 0; x < gridSize; x++) {
          const isAlt = (x + y) % 2 === 0
          bgCtx.fillStyle = isAlt ? 'rgba(0,0,0,0.045)' : 'rgba(0,0,0,0.012)'
          bgCtx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize)
        }
      }

      // Grid lines with better spatial reference.
      bgCtx.strokeStyle = 'rgba(0,0,0,0.14)'
      bgCtx.lineWidth = 1
      for (let i = 1; i < gridSize; i++) {
        const v = Math.round(i * cellSize)
        bgCtx.beginPath()
        bgCtx.moveTo(v, 0)
        bgCtx.lineTo(v, size)
        bgCtx.stroke()

        bgCtx.beginPath()
        bgCtx.moveTo(0, v)
        bgCtx.lineTo(size, v)
        bgCtx.stroke()
      }

      // Outer border.
      bgCtx.strokeStyle = 'rgba(0,0,0,0.22)'
      bgCtx.strokeRect(0.5, 0.5, size - 1, size - 1)
    }
    bgCanvasRef.current = bg

    let mounted = true
    const frame = (now: number) => {
      if (!mounted) return
      const current = stateRef.current
      const gridSizeLocal = current.gridSize
      const cellSizeLocal = size / gridSizeLocal

      // Clear (but keep cached background).
      ctx.clearRect(0, 0, size, size)

      const bgCached = bgCanvasRef.current
      if (bgCached) {
        ctx.drawImage(bgCached, 0, 0, size, size)
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.02)'
        ctx.fillRect(0, 0, size, size)
      }

      // Food (with pulse + glow).
      const ageMs = Math.max(0, now - current.foodSpawnAt)
      const pulse = 0.5 + 0.5 * Math.sin(ageMs / 140)
      const baseFoodScale = current.food.kind === 'big' ? 1.12 : 0.82
      const scale = baseFoodScale * (1 + (current.food.kind === 'big' ? 0.10 : 0.13) * pulse)
      const foodCell = Math.min(1.28, scale) * cellSizeLocal

      const foodPos = posToCanvas(current.food.pos, cellSizeLocal)
      const cx = foodPos.x + cellSizeLocal / 2
      const cy = foodPos.y + cellSizeLocal / 2
      const foodX = cx - foodCell / 2
      const foodY = cy - foodCell / 2

      // Obstacles (internal walls).
      if (current.obstacles.length > 0) {
        ctx.save()
        const obsPad = Math.max(1.5, cellSizeLocal * 0.16)
        const obsR = Math.max(3, cellSizeLocal * 0.18)
        ctx.fillStyle = 'rgba(148, 163, 184, 0.45)'
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.85)'
        ctx.lineWidth = Math.max(1, cellSizeLocal * 0.06)
        current.obstacles.forEach((ob) => {
          const op = posToCanvas(ob, cellSizeLocal)
          const w = cellSizeLocal - obsPad * 2
          const h = cellSizeLocal - obsPad * 2
          roundedRect(ctx, op.x + obsPad, op.y + obsPad, w, h, obsR)
          ctx.fill()
          ctx.stroke()
        })
        ctx.restore()
      }

      // Portal (level transition).
      if (current.portalPos && current.portalUnlocked) {
        const pp = posToCanvas(current.portalPos, cellSizeLocal)
        const portalAge = now / 2
        const pPulse = 0.5 + 0.5 * Math.sin(portalAge / 160)
        const r = cellSizeLocal * (0.28 + pPulse * 0.08)
        const ringW = Math.max(2, cellSizeLocal * 0.08)
        const px = pp.x + cellSizeLocal / 2
        const py = pp.y + cellSizeLocal / 2

        ctx.save()
        ctx.shadowColor = 'rgba(99, 102, 241, 0.95)'
        ctx.shadowBlur = cellSizeLocal * (0.45 + pPulse * 0.25)
        const grad = ctx.createRadialGradient(px, py, r * 0.1, px, py, r * 1.4)
        grad.addColorStop(0, 'rgba(99, 102, 241, 0.65)')
        grad.addColorStop(1, 'rgba(99, 102, 241, 0)')
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(px, py, r * 1.25, 0, Math.PI * 2)
        ctx.fill()

        ctx.shadowBlur = 0
        ctx.strokeStyle = 'rgba(99, 102, 241, 0.95)'
        ctx.lineWidth = ringW
        ctx.beginPath()
        ctx.arc(px, py, r, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }

      ctx.save()
      const glow = current.food.kind === 'big' ? cellSizeLocal * 0.48 : cellSizeLocal * 0.30
      ctx.shadowColor = current.food.color
      ctx.shadowBlur = Math.max(3, glow)
      ctx.fillStyle = current.food.color
      if (current.food.kind === 'small') {
        const r = Math.max(2.5, foodCell * 0.28)
        ctx.beginPath()
        ctx.arc(cx, cy, r, 0, Math.PI * 2)
        ctx.fill()
      } else {
        const foodRadius = Math.max(3, foodCell * 0.26)
        roundedRect(ctx, foodX, foodY, foodCell, foodCell, foodRadius)
        ctx.fill()
      }

      ctx.shadowBlur = 0
      ctx.lineWidth = Math.max(1, cellSizeLocal * (current.food.kind === 'big' ? 0.1 : 0.08))
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'
      if (current.food.kind === 'small') {
        const r = Math.max(2.5, foodCell * 0.28)
        ctx.beginPath()
        ctx.arc(cx, cy, r, 0, Math.PI * 2)
        ctx.stroke()
      } else {
        const foodRadius = Math.max(3, foodCell * 0.26)
        roundedRect(ctx, foodX, foodY, foodCell, foodCell, foodRadius)
        ctx.stroke()
      }
      ctx.restore()

      // Snake (distinct head rendering).
      const bodyPad = Math.max(2, cellSizeLocal * 0.16)
      const headPad = Math.max(1.5, cellSizeLocal * 0.1)

      current.snake.forEach((seg, idx) => {
        const p = posToCanvas(seg.pos, cellSizeLocal)
        const isHead = idx === 0

        const innerPad = isHead ? headPad : bodyPad
        const w = cellSizeLocal - innerPad * 2
        const h = cellSizeLocal - innerPad * 2

        const radius = isHead
          ? Math.max(4, cellSizeLocal * 0.36)
          : Math.max(3, cellSizeLocal * 0.24)

        ctx.save()
        if (isHead) {
          ctx.shadowColor = seg.color
          ctx.shadowBlur = Math.max(3, cellSizeLocal * 0.45)
        } else {
          ctx.shadowBlur = 0
        }

        ctx.fillStyle = seg.color
        roundedRect(ctx, p.x + innerPad, p.y + innerPad, w, h, radius)
        ctx.fill()

        if (isHead) {
          // Slight inner highlight to make direction obvious.
          ctx.shadowBlur = 0
          ctx.strokeStyle = 'rgba(255,255,255,0.40)'
          ctx.lineWidth = Math.max(1, cellSizeLocal * 0.06)
          roundedRect(
            ctx,
            p.x + innerPad + w * 0.08,
            p.y + innerPad + h * 0.08,
            w * 0.84,
            h * 0.84,
            Math.max(3, radius * 0.7),
          )
          ctx.stroke()
        }

        ctx.restore()
      })

      // Recent "+points" feedback for food.
      if (current.lastAwardPoints > 0) {
        const awardAge = now - current.lastAwardAt
        if (awardAge >= 0 && awardAge <= 700) {
          const head = current.snake[0]
          if (head) {
            const headPx = posToCanvas(head.pos, cellSizeLocal)
            const hx = headPx.x + cellSizeLocal / 2
            const hy = headPx.y + cellSizeLocal / 2
            const t = 1 - awardAge / 700
            const yLift = cellSizeLocal * (0.15 + (1 - t) * 0.1)

            ctx.save()
            ctx.globalAlpha = Math.max(0, Math.min(1, t))
            ctx.shadowColor = current.lastAwardColor
            ctx.shadowBlur = Math.max(3, cellSizeLocal * 0.25)
            ctx.fillStyle = 'rgba(255, 255, 255, 0.95)'
            ctx.font = `900 ${Math.max(10, cellSizeLocal * 0.32)}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.fillText(`+${current.lastAwardPoints}`, hx, hy - yLift)
            ctx.restore()
          }
        }
      }

      rafRef.current = window.requestAnimationFrame(frame)
    }

    rafRef.current = window.requestAnimationFrame(frame)

    return () => {
      mounted = false
      if (rafRef.current != null) window.cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [size])

  function handleSwipeEnd(endX: number, endY: number) {
    const start = swipeStartRef.current
    swipeStartRef.current = null
    if (!start) return

    const dx = endX - start.x
    const dy = endY - start.y
    const ax = Math.abs(dx)
    const ay = Math.abs(dy)
    const threshold = 28

    if (ax < threshold && ay < threshold) return

    if (ax > ay) {
      onDirectionRequest(dx > 0 ? 'right' : 'left')
    } else {
      onDirectionRequest(dy > 0 ? 'down' : 'up')
    }
  }

  return (
    <div
      ref={wrapRef}
      className="boardWrap"
      tabIndex={0}
      aria-label="Snake board. Use arrow keys or swipe to move."
      onPointerDown={(e) => {
        // Only treat primary touch/mouse drags as swipes.
        if (e.isPrimary === false) return
        const t = e.target as HTMLElement | null
        if (t?.closest('.overlay')) return
        if (t?.closest('button')) return
        swipeStartRef.current = { x: e.clientX, y: e.clientY }
      }}
      onPointerUp={(e) => {
        handleSwipeEnd(e.clientX, e.clientY)
      }}
    >
      <canvas ref={canvasRef} className="snakeCanvas" />
      {children}
    </div>
  )
}

