import { useCallback, useEffect, useLayoutEffect, useReducer, useRef } from 'react'
import type {
  ColorMode,
  Direction,
  Food,
  GameState,
  GameStatus,
  Point,
  SnakeSegment,
} from './types'
import { pointsEqual, randomHexColor } from './colors'

type Action =
  | { type: 'START' }
  | { type: 'RESTART' }
  | { type: 'TICK' }
  | { type: 'TOGGLE_PAUSE' }
  | { type: 'SET_DIR'; dir: Direction }
  | { type: 'SET_COLOR_MODE'; mode: ColorMode }

const DIRS: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
}

const OPPOSITE: Record<Direction, Direction> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
}

function movePoint(p: Point, dir: Direction): Point {
  const d = DIRS[dir]
  return { x: p.x + d.x, y: p.y + d.y }
}

function posKey(p: Point): string {
  return `${p.x},${p.y}`
}

function spawnFood(gridSize: number, occupied: Point[]): Food {
  const occupiedSet = new Set(occupied.map(posKey))
  const attempts = Math.max(200, gridSize * gridSize)
  for (let i = 0; i < attempts; i++) {
    const x = Math.floor(Math.random() * gridSize)
    const y = Math.floor(Math.random() * gridSize)
    const key = `${x},${y}`
    if (!occupiedSet.has(key)) {
      const kind: Food['kind'] = Math.random() < 0.35 ? 'big' : 'small'
      return { pos: { x, y }, color: randomHexColor(), kind }
    }
  }

  // Fallback: compute free cells.
  const free: Point[] = []
  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      const key = `${x},${y}`
      if (!occupiedSet.has(key)) free.push({ x, y })
    }
  }

  const chosen = free[Math.floor(Math.random() * free.length)]
  const kind: Food['kind'] = Math.random() < 0.35 ? 'big' : 'small'
  return { pos: chosen, color: randomHexColor(), kind }
}

function foodPoints(kind: Food['kind']): number {
  return kind === 'big' ? 15 : 5
}

function maxAbsDistance(a: Point, b: Point): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
}

function generateObstacles(gridSize: number, level: number): Point[] {
  const obstacles: Point[] = []

  // Nokia-style progression: walls appear only as you level up.
  // Level 1..4 should be an open arena (no inner walls).
  if (level < 5) return obstacles

  const insetBase = 3 + Math.floor((level - 1) / 2)
  const inset = Math.min(insetBase, Math.floor(gridSize / 2) - 3)
  const left = inset
  const right = gridSize - inset - 1
  const top = inset
  const bottom = gridSize - inset - 1

  if (right <= left || bottom <= top) return obstacles

  // Hollow inner square "walls" with openings (so it never traps the snake).
  const perimeterX = right - left + 1
  // Make the opening wide enough to keep navigation comfortable.
  const gapLen = Math.max(3, Math.floor(perimeterX / 6))
  const topGapStart = left + 1 + Math.floor(Math.random() * Math.max(1, perimeterX - 2 - gapLen))
  const topGapEnd = Math.min(right - 1, topGapStart + gapLen - 1)

  for (let x = left; x <= right; x++) {
    // Open segment on the top wall for connectivity.
    if (!(x >= topGapStart && x <= topGapEnd)) obstacles.push({ x, y: top })
    obstacles.push({ x, y: bottom })
  }
  for (let y = top; y <= bottom; y++) {
    obstacles.push({ x: left, y })
    obstacles.push({ x: right, y })
  }

  // Extra blocks inside the hollow area (keep density low to avoid "soft trapping").
  const innerW = Math.max(0, right - left - 1)
  const innerH = Math.max(0, bottom - top - 1)
  const innerArea = innerW * innerH
  const density = Math.min(0.055 + (level - 5) * 0.007, 0.085)
  // Keep early levels safe: only ring walls (with opening) until level 8.
  const extraCount = level < 8 ? 0 : Math.floor(innerArea * density)

  // Protect the entrance corridor under the opening so the snake can always exit/enter.
  const protectedXMin = topGapStart
  const protectedXMax = topGapEnd
  const protectedYMax = Math.min(top + 3, bottom - 1)

  for (let i = 0; i < extraCount; i++) {
    const x = left + 1 + Math.floor(Math.random() * innerW)
    const y = top + 1 + Math.floor(Math.random() * innerH)

    // Skip cells that would block the only opening corridor.
    if (x >= protectedXMin && x <= protectedXMax && y <= protectedYMax) continue

    obstacles.push({ x, y })
  }

  const seen = new Set(obstacles.map(posKey))
  return Array.from(seen).map((k) => {
    const [sx, sy] = k.split(',').map(Number)
    return { x: sx, y: sy }
  })
}

function spawnPortal(
  gridSize: number,
  occupied: Point[],
  obstacles: Point[],
  origin: Point,
): Point {
  const occupiedSet = new Set(occupied.map(posKey))
  const obstacleSet = new Set(obstacles.map(posKey))

  // Compute reachable cells from `origin` to avoid spawning the portal in an "unreachable pocket".
  const reachable = new Set<string>()
  const q: Point[] = [origin]
  reachable.add(posKey(origin))

  while (q.length > 0) {
    const cur = q.shift()
    if (!cur) break
    const neighbors: Point[] = [
      { x: cur.x + 1, y: cur.y },
      { x: cur.x - 1, y: cur.y },
      { x: cur.x, y: cur.y + 1 },
      { x: cur.x, y: cur.y - 1 },
    ]
    for (const n of neighbors) {
      if (n.x < 0 || n.y < 0 || n.x >= gridSize || n.y >= gridSize) continue
      const k = posKey(n)
      if (reachable.has(k)) continue
      if (obstacleSet.has(k)) continue
      if (occupiedSet.has(k)) continue
      reachable.add(k)
      q.push(n)
    }
  }

  // Prefer a portal near where you are, but still not inside walls.
  const radius = Math.max(2, Math.floor(gridSize / 4))
  const minX = Math.max(0, origin.x - radius)
  const maxX = Math.min(gridSize - 1, origin.x + radius)
  const minY = Math.max(0, origin.y - radius)
  const maxY = Math.min(gridSize - 1, origin.y + radius)

  const candidates: Point[] = []
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const p = { x, y }
      const k = posKey(p)
      if (occupiedSet.has(k)) continue
      if (obstacleSet.has(k)) continue
      if (!reachable.has(k)) continue
      candidates.push(p)
    }
  }
  if (candidates.length > 0) {
    return candidates[Math.floor(Math.random() * candidates.length)]
  }

  const attempts = Math.max(200, gridSize * gridSize)
  for (let i = 0; i < attempts; i++) {
    const x = Math.floor(Math.random() * gridSize)
    const y = Math.floor(Math.random() * gridSize)
    const k = `${x},${y}`
    if (occupiedSet.has(k)) continue
    if (obstacleSet.has(k)) continue
    if (!reachable.has(k)) continue
    return { x, y }
  }

  return origin
}

function createInitialState({
  gridSize,
  tickMs,
  colorMode,
  level = 1,
}: {
  gridSize: number
  tickMs: number
  colorMode: ColorMode
  level?: number
}): GameState {
  const now = Date.now()
  const mid = Math.floor(gridSize / 2)
  const origin = { x: mid, y: mid }
  let obstacles = generateObstacles(gridSize, level)

  // Head is the first segment; the snake extends leftwards initially.
  const initialSnake: SnakeSegment[] = [
    { pos: { x: mid, y: mid }, color: 'rgb(34, 197, 94)' },
    { pos: { x: mid - 1, y: mid }, color: 'rgb(34, 197, 94)' },
    { pos: { x: mid - 2, y: mid }, color: 'rgb(34, 197, 94)' },
    { pos: { x: mid - 3, y: mid }, color: 'rgb(34, 197, 94)' },
  ]

  // Ensure the snake always starts on free cells (no instant "unwinnable" levels).
  const forbidden = new Set([
    posKey(origin),
    ...initialSnake.map((s) => posKey(s.pos)),
  ])
  obstacles = obstacles.filter((o) => !forbidden.has(posKey(o)))

  const food = spawnFood(
    gridSize,
    [...initialSnake.map((s) => s.pos), ...obstacles],
  )

  const initialDir: Direction = 'right'
  const status: GameStatus = 'ready'

  return {
    gridSize,
    level,
    status,
    score: 0,
    snake: initialSnake,
    dir: initialDir,
    queuedDir: initialDir,
    food,
    foodSpawnAt: now,
    obstacles,
    portalPos: null,
    portalUnlocked: false,
    origin,
    colorMode,
    baseTickMs: tickMs,
    tickMs,
    lastAwardAt: 0,
    lastAwardPoints: 0,
    lastAwardColor: 'rgb(255, 255, 255)',
    lastMoveAt: Date.now(),
  }
}

function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'SET_COLOR_MODE': {
      if (action.mode === state.colorMode) return state
      if (action.mode === 'wholeSnake') {
        const headColor = state.snake[0]?.color ?? 'rgb(34, 197, 94)'
        return {
          ...state,
          colorMode: action.mode,
          snake: state.snake.map((seg) => ({ ...seg, color: headColor })),
        }
      }
      return { ...state, colorMode: action.mode }
    }

    case 'START': {
      if (state.status === 'running') return state
      if (state.status === 'gameover') return state
      return { ...state, status: 'running', lastMoveAt: Date.now() }
    }

    case 'RESTART': {
      return createInitialState({
        gridSize: state.gridSize,
        tickMs: state.baseTickMs,
        colorMode: state.colorMode,
        level: 1,
      })
    }

    case 'TOGGLE_PAUSE': {
      if (state.status === 'gameover' || state.status === 'ready') return state
      const nextStatus: GameStatus = state.status === 'paused' ? 'running' : 'paused'
      return { ...state, status: nextStatus }
    }

    case 'SET_DIR': {
      if (state.status !== 'running') return state
      if (action.dir === state.dir) return state
      if (action.dir === OPPOSITE[state.dir]) return state
      return { ...state, queuedDir: action.dir }
    }

    case 'TICK': {
      if (state.status !== 'running') return state

      const nextDir = state.queuedDir
      const head = state.snake[0]
      if (!head) return state

      const newHead = movePoint(head.pos, nextDir)
      // Wall collision.
      if (
        newHead.x < 0 ||
        newHead.y < 0 ||
        newHead.x >= state.gridSize ||
        newHead.y >= state.gridSize
      ) {
        return { ...state, status: 'gameover' }
      }

      const obstacleSet = new Set(state.obstacles.map(posKey))
      if (obstacleSet.has(posKey(newHead))) {
        return { ...state, status: 'gameover' }
      }

      const isEating = pointsEqual(newHead, state.food.pos)

      // Portal unlock + level progression.
      // "Around half of the map" from the original spawn point triggers the next portal.
      const unlockAt = state.gridSize / 2 - 2
      const distFromOrigin = maxAbsDistance(state.origin, newHead)
      let portalUnlocked = state.portalUnlocked
      let portalPos = state.portalPos

      if (!portalUnlocked && distFromOrigin >= unlockAt) {
        portalUnlocked = true
        portalPos = spawnPortal(
          state.gridSize,
          [...state.snake.map((s) => s.pos), state.food.pos, newHead],
          state.obstacles,
          newHead,
        )
      }

      if (portalPos && pointsEqual(newHead, portalPos)) {
        const nextLevel = state.level + 1
        const nextTickMs = Math.max(55, Math.floor(state.tickMs * 0.9))
        const nextState = createInitialState({
          gridSize: state.gridSize,
          tickMs: nextTickMs,
          colorMode: state.colorMode,
          level: nextLevel,
        })

        // Keep score across levels.
        return {
          ...nextState,
          status: 'running',
          score: state.score,
        }
      }

      // Self collision check: when not eating, the tail moves away.
      const snakeToCheck = isEating ? state.snake : state.snake.slice(0, -1)
      const hitSelf = snakeToCheck.some((seg) => pointsEqual(seg.pos, newHead))
      if (hitSelf) return { ...state, status: 'gameover' }

      const headColor = head.color
      const eatColor = state.food.color
      const awardPoints = foodPoints(state.food.kind)

      let nextSnake: SnakeSegment[]
      if (isEating) {
        if (state.colorMode === 'wholeSnake') {
          nextSnake = [
            { pos: newHead, color: eatColor },
            ...state.snake.map((seg) => ({ ...seg, color: eatColor })),
          ]
        } else {
          nextSnake = [{ pos: newHead, color: eatColor }, ...state.snake]
        }
      } else {
        // Move forward (grow is handled above via "isEating")
        nextSnake = [{ pos: newHead, color: headColor }, ...state.snake.slice(0, -1)]
      }

      const nextFood = isEating
        ? spawnFood(
            state.gridSize,
            (() => {
              const occupiedForFood: Point[] = [
                ...nextSnake.map((s) => s.pos),
                ...state.obstacles,
              ]
              if (portalPos) occupiedForFood.push(portalPos)
              return occupiedForFood
            })(),
          )
        : state.food
      const nextFoodSpawnAt = isEating ? Date.now() : state.foodSpawnAt

      return {
        ...state,
        dir: nextDir,
        queuedDir: nextDir,
        snake: nextSnake,
        food: nextFood,
        foodSpawnAt: nextFoodSpawnAt,
        score: isEating ? state.score + awardPoints : state.score,
        lastAwardAt: isEating ? Date.now() : state.lastAwardAt,
        lastAwardPoints: isEating ? awardPoints : state.lastAwardPoints,
        lastAwardColor: isEating ? state.food.color : state.lastAwardColor,
        level: state.level,
        portalUnlocked,
        portalPos,
        status: 'running',
        lastMoveAt: Date.now(),
      }
    }
    default:
      return state
  }
}

export function useSnakeGame({
  gridSize = 24,
  tickMs = 110,
  colorMode = 'wholeSnake',
}: {
  gridSize?: number
  tickMs?: number
  colorMode?: ColorMode
} = {}) {
  const [state, dispatch] = useReducer(
    reducer,
    undefined,
    () => createInitialState({ gridSize, tickMs, colorMode }),
  )

  const stateRef = useRef(state)
  useLayoutEffect(() => {
    stateRef.current = state
  }, [state])

  useEffect(() => {
    let rafId = 0
    let last = performance.now()
    let acc = 0

    const frame = (now: number) => {
      const current = stateRef.current
      const dt = now - last
      last = now

      if (current.status === 'running') {
        acc += dt
        const tickMsLocal = current.tickMs
        while (acc >= tickMsLocal) {
          dispatch({ type: 'TICK' })
          acc -= tickMsLocal
        }
      } else {
        acc = 0
      }

      rafId = window.requestAnimationFrame(frame)
    }

    rafId = window.requestAnimationFrame(frame)
    return () => window.cancelAnimationFrame(rafId)
  }, [dispatch])

  const start = useCallback(() => dispatch({ type: 'START' }), [dispatch])
  const restart = useCallback(() => dispatch({ type: 'RESTART' }), [dispatch])
  const requestDirection = useCallback(
    (dir: Direction) => dispatch({ type: 'SET_DIR', dir }),
    [dispatch],
  )
  const setColorMode = useCallback(
    (mode: ColorMode) => dispatch({ type: 'SET_COLOR_MODE', mode }),
    [dispatch],
  )

  const togglePause = useCallback(() => dispatch({ type: 'TOGGLE_PAUSE' }), [dispatch])

  return {
    state,
    start,
    restart,
    togglePause,
    requestDirection,
    setColorMode,
  }
}

