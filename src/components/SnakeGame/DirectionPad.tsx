import type { Direction } from '../../game/types'

export function DirectionPad({
  onDirectionRequest,
}: {
  onDirectionRequest: (dir: Direction) => void
}) {
  return (
    <div className="directionPad" aria-label="Direction controls">
      <div className="dirSpacer" />
      <button
        type="button"
        className="dirButton"
        aria-label="Move up"
        onClick={() => onDirectionRequest('up')}
      >
        ▲
      </button>
      <div className="dirSpacer" />

      <button
        type="button"
        className="dirButton"
        aria-label="Move left"
        onClick={() => onDirectionRequest('left')}
      >
        ◀
      </button>

      <div className="dirSpacer" />

      <button
        type="button"
        className="dirButton"
        aria-label="Move right"
        onClick={() => onDirectionRequest('right')}
      >
        ▶
      </button>

      <div className="dirSpacer" />
      <button
        type="button"
        className="dirButton"
        aria-label="Move down"
        onClick={() => onDirectionRequest('down')}
      >
        ▼
      </button>
      <div className="dirSpacer" />
    </div>
  )
}

