export type Point = { x: number; y: number }

export type Direction = 'up' | 'down' | 'left' | 'right'

export type GameStatus = 'ready' | 'running' | 'paused' | 'gameover'

export type ColorMode = 'wholeSnake' | 'headLatestTailKeeps'

export type SnakeSegment = {
  pos: Point
  color: string
}

export type Food = {
  pos: Point
  color: string
  kind: 'small' | 'big'
}

export type GameState = {
  gridSize: number
  level: number
  status: GameStatus
  score: number
  lastAwardAt: number
  lastAwardPoints: number
  lastAwardColor: string
  baseTickMs: number
  snake: SnakeSegment[]
  dir: Direction
  queuedDir: Direction
  food: Food
  foodSpawnAt: number
  obstacles: Point[]
  portalPos: Point | null
  portalUnlocked: boolean
  origin: Point
  colorMode: ColorMode
  tickMs: number
  lastMoveAt: number
}

