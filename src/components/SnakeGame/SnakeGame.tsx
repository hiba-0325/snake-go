import { useEffect, useMemo, useRef, useState } from 'react'
import { DirectionPad } from './DirectionPad'
import { SnakeCanvas } from './SnakeCanvas'
import './SnakeGame.css'
import type { ColorMode, Direction } from '../../game/types'
import { useSnakeGame } from '../../game/useSnakeGame'

export function SnakeGame() {
  const { state, start, restart, requestDirection, setColorMode, togglePause } = useSnakeGame({
    gridSize: 24,
    tickMs: 110,
    colorMode: 'wholeSnake',
  })

  const statusRef = useRef(state.status)
  useEffect(() => {
    statusRef.current = state.status
  }, [state.status])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        togglePause()
        return
      }

      if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight'
      ) {
        e.preventDefault()
        const dir: Direction =
          e.key === 'ArrowUp'
            ? 'up'
            : e.key === 'ArrowDown'
              ? 'down'
              : e.key === 'ArrowLeft'
                ? 'left'
                : 'right'
        requestDirection(dir)
        return
      }

      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        if (statusRef.current === 'running') return
        if (statusRef.current === 'gameover') restart()
        start()
      }
    }

    window.addEventListener('keydown', onKeyDown, { passive: false })
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [requestDirection, restart, start, togglePause])

  const [highScore] = useState(() => {
    const raw = window.localStorage.getItem('go-snake-high-score')
    if (!raw) return 0
    const parsed = Number(raw)
    if (!Number.isFinite(parsed)) return 0
    return Math.max(0, parsed)
  })

  const displayedHighScore =
    state.status === 'gameover' ? Math.max(highScore, state.score) : highScore

  useEffect(() => {
    if (state.status !== 'gameover') return
    if (state.score <= highScore) return
    window.localStorage.setItem('go-snake-high-score', String(state.score))
  }, [highScore, state.score, state.status])

  const colorModeLabel = useMemo(() => {
    return state.colorMode === 'wholeSnake' ? 'Whole snake' : 'Head latest'
  }, [state.colorMode])

  function handleToggleColorMode(mode: ColorMode) {
    setColorMode(mode)
  }

  const overlay =
    state.status === 'running' ? null : (
      <div className="overlay overlayEnter" role="dialog" aria-label="Game status">
        <div className="overlayTitle">
          {state.status === 'gameover'
            ? 'Game Over'
            : state.status === 'paused'
              ? 'Paused'
              : 'Snake'}
        </div>
        <div className="overlayHint">
          {state.status === 'gameover' ? (
            <>
              Final score: <b>{state.score}</b>
              {displayedHighScore > 0 ? (
                <>
                  <br />
                  High score: <b>{displayedHighScore}</b>
                </>
              ) : null}
            </>
          ) : state.status === 'paused' ? (
            <>
              Score: <b>{state.score}</b>
              <br />
              Level: <b>{state.level}</b>
              <br />
              Press Escape to resume
            </>
          ) : (
            <>
              Score: <b>{state.score}</b>
              <br />
              Level: <b>{state.level}</b>
              <br />
              Press Enter (or Space) to start
            </>
          )}
        </div>
        <div className="overlayActions">
          <button
            className="overlayButton"
            type="button"
            onClick={() => {
              if (state.status === 'gameover') {
                restart()
                start()
                return
              }
              if (state.status === 'paused') {
                togglePause()
                return
              }
              start()
            }}
          >
            {state.status === 'gameover' ? 'Restart' : state.status === 'paused' ? 'Resume' : 'Start'}
          </button>
          <div className="overlayHint" style={{ opacity: 0.85 }}>
            Use arrow keys or swipe. Avoid walls and yourself.
          </div>
        </div>
      </div>
    )

  return (
    <div className="snakeGame">
      <div className="snakeTop">
        <div />
        <div className="score" aria-live="polite">
          <div className="scoreMain">Score: {state.score}</div>
          <div className="scoreSub">Level: {state.level}</div>
          <div className="scoreSub" style={{ fontSize: 13, opacity: 0.85 }}>
            Portal: {state.portalUnlocked ? 'Unlocked' : 'Reaching...'}
          </div>
          {highScore > 0 ? <div className="scoreSub">High: {highScore}</div> : null}
        </div>

        <div className="modeToggle">
          <div className="modeToggleLabel">Colors: {colorModeLabel}</div>
          <div className="modeToggleButtons" role="group" aria-label="Snake color mode">
            <button
              type="button"
              className={
                state.colorMode === 'wholeSnake'
                  ? 'modeToggleButton modeToggleButtonActive'
                  : 'modeToggleButton'
              }
              onClick={() => handleToggleColorMode('wholeSnake')}
            >
              Whole
            </button>
            <button
              type="button"
              className={
                state.colorMode === 'headLatestTailKeeps'
                  ? 'modeToggleButton modeToggleButtonActive'
                  : 'modeToggleButton'
              }
              onClick={() => handleToggleColorMode('headLatestTailKeeps')}
            >
              Tail Keeps
            </button>
          </div>
        </div>
      </div>

      <SnakeCanvas state={state} onDirectionRequest={requestDirection}>
        {overlay}
      </SnakeCanvas>

      <DirectionPad onDirectionRequest={requestDirection} />
    </div>
  )
}

