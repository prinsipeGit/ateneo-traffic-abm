/**
 * Controls.jsx
 *
 * Bottom control bar: play/pause/reset, speed slider, and a console
 * dump button that prints full metrics to the browser DevTools.
 */
export function Controls({ metrics, running, speed, setSpeed, play, pause, reset }) {
  const toggle = () => running ? pause() : play()

  return (
    <div className="flex items-center gap-4 px-4 py-3 bg-gray-900 border-t border-gray-800 flex-wrap">

      {/* Play / Pause / Reset */}
      <div className="flex items-center gap-2">
        <button
          onClick={toggle}
          className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 active:bg-blue-700
                     text-sm font-medium text-white transition-colors min-w-[72px]"
        >
          {running ? 'Pause' : 'Play'}
        </button>
        <button
          onClick={reset}
          className="px-4 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 active:bg-gray-900
                     text-sm font-medium text-gray-300 transition-colors"
        >
          Reset
        </button>
      </div>

      {/* Divider */}
      <div className="h-6 w-px bg-gray-800" />

      {/* Speed */}
      <div className="flex items-center gap-3">
        <label className="text-xs text-gray-500 whitespace-nowrap">
          Speed
        </label>
        <input
          type="range"
          min={1} max={10} step={1}
          value={speed}
          onChange={e => setSpeed(Number(e.target.value))}
          className="w-24 accent-blue-500"
        />
        <span className="text-xs font-mono text-gray-400 min-w-[32px]">
          {speed}×
        </span>
      </div>

      {/* Divider */}
      <div className="h-6 w-px bg-gray-800" />

      {/* Live quick-stats inline */}
      {metrics && (
        <div className="flex items-center gap-5 text-xs text-gray-500">
          <span>
            <span className="text-white font-medium tabular-nums">{metrics.activeVehicles}</span>
            {' '}active
          </span>
          <span>
            <span className="text-green-400 font-medium tabular-nums">{metrics.completedVehicles}</span>
            {' '}exited
          </span>
          <span>
            <span className="text-orange-400 font-medium tabular-nums">{metrics.roadQueueLength}</span>
            {' '}queued
          </span>
          <span>
            <span className="text-purple-400 font-medium tabular-nums">{metrics.congestedEdges}</span>
            {' '}congested edges
          </span>
        </div>
      )}

      {/* DevTools dump — useful during dev */}
      <button
        onClick={() => metrics && console.table(metrics)}
        className="ml-auto text-xs text-gray-700 hover:text-gray-500 transition-colors"
        title="Print full metrics to DevTools console"
      >
        log metrics
      </button>

    </div>
  )
}
