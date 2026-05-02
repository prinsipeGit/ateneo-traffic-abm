/**
 * ParameterPanel.jsx
 *
 * Live-adjustable simulation parameters.
 * Each slider immediately mutates the running simulation via updateParam().
 * Drop-off capacity is the exception — it triggers a reset, shown with a note.
 */

const SLIDERS = [
  {
    key:   'spawnMultiplier',
    label: 'Spawn rate',
    min:   0.25, max: 3.0, step: 0.25,
    format: v => `${v.toFixed(2)}×`,
    hint:  'Scales the time-of-day demand curve',
    live:  true,
  },
  {
    key:   'greenDuration',
    label: 'Green phase',
    min:   2, max: 40, step: 1,
    format: v => `${v} ticks`,
    hint:  'How long each gate stays open per cycle',
    live:  true,
  },
  {
    key:   'redDuration',
    label: 'Red phase',
    min:   2, max: 40, step: 1,
    format: v => `${v} ticks`,
    hint:  'How long each gate stays closed per cycle',
    live:  true,
  },
  {
    key:   'pedestrianProb',
    label: 'Pedestrian rate',
    min:   0, max: 0.30, step: 0.01,
    format: v => `${(v * 100).toFixed(0)}%`,
    hint:  'Probability per tick a pedestrian spawns',
    live:  true,
  },
  {
    key:   'dropoffCapacity',
    label: 'Bay capacity',
    min:   1, max: 12, step: 1,
    format: v => `${v} cars`,
    hint:  'Slots per drop-off zone — resets simulation',
    live:  false,   // requires rebuild
  },
]

export function ParameterPanel({ params, updateParam }) {
  return (
    <div className="flex flex-col gap-1 px-4 py-3 overflow-y-auto">
      <p className="text-[10px] uppercase tracking-widest text-gray-600 mb-2">
        Parameters
      </p>

      {SLIDERS.map(({ key, label, min, max, step, format, hint, live }) => {
        const value = params[key] ?? min
        return (
          <div key={key} className="mb-3">
            {/* Label row */}
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-gray-400">{label}</span>
              <span className="text-xs font-mono font-medium text-white tabular-nums">
                {format(value)}
              </span>
            </div>

            {/* Slider */}
            <input
              type="range"
              min={min}
              max={max}
              step={step}
              value={value}
              onChange={e => updateParam(key, parseFloat(e.target.value))}
              className="w-full accent-blue-500"
            />

            {/* Hint */}
            <p className="text-[10px] text-gray-700 mt-0.5">
              {hint}
              {!live && (
                <span className="ml-1 text-amber-700">· resets sim</span>
              )}
            </p>
          </div>
        )
      })}
    </div>
  )
}
