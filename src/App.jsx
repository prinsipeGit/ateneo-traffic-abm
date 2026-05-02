/**
 * App.jsx — root component
 *
 * Layout
 * ┌──────────────────────────┬────────────────────┐
 * │                          │   MetricsPanel     │
 * │   SimulationCanvas       │   (stat cards)     │
 * │   (main, fills space)    ├────────────────────┤
 * │                          │   ParameterPanel   │
 * │                          │   (sliders)        │
 * ├──────────────────────────┴────────────────────┤
 * │   SparklineStrip  (speed + queue, full width) │
 * ├───────────────────────────────────────────────┤
 * │   Controls bar                                │
 * └───────────────────────────────────────────────┘
 */
import { useSimulation }    from './hooks/useSimulation.js'
import { SimulationCanvas } from './components/SimulationCanvas.jsx'
import { MetricsPanel }     from './components/MetricsPanel.jsx'
import { ParameterPanel }   from './components/ParameterPanel.jsx'
import { SparklineStrip }   from './components/SparklineStrip.jsx'
import { Controls }         from './components/Controls.jsx'

export default function App() {
  const {
    sim, metrics, running, speed, params,
    setSpeed, updateParam, play, pause, reset,
  } = useSimulation()

  return (
    <div className="flex flex-col h-screen bg-gray-950 overflow-hidden">

      {/* ── Header ────────────────────────────────────────────────────────── */}
      <header className="flex items-center justify-between px-5 py-2.5
                         border-b border-gray-800 bg-gray-900 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
          <h1 className="text-sm font-semibold text-white tracking-tight">
            Ateneo Campus Traffic ABM
          </h1>
          <span className="text-xs text-gray-600 hidden sm:block">
            Nagel-Schreckenberg · Mesa port
          </span>
        </div>

        {metrics && (
          <div className="flex items-center gap-4 text-xs text-gray-500">
            <span className="font-mono text-gray-300">{metrics.timeLabel}</span>
            <span><span className="text-white">{metrics.activeVehicles}</span> active</span>
            <span><span className="text-green-400">{metrics.completedVehicles}</span> exited</span>
            <span><span className="text-orange-400">{metrics.roadQueueLength}</span> queued</span>
          </div>
        )}
      </header>

      {/* ── Main body ─────────────────────────────────────────────────────── */}
      <div className="flex flex-1 min-h-0">

        {/* Canvas */}
        <main className="flex-1 min-w-0 bg-gray-950">
          <SimulationCanvas sim={sim} metrics={metrics} />
        </main>

        {/* Sidebar — metrics top, params bottom */}
        <aside className="w-72 shrink-0 border-l border-gray-800 bg-gray-950
                          flex flex-col overflow-hidden">

          {/* Metrics cards — scrollable if tall */}
          <div className="flex-1 min-h-0 overflow-y-auto border-b border-gray-800">
            <MetricsPanel metrics={metrics} />
          </div>

          {/* Parameter sliders */}
          <div className="shrink-0 border-t border-gray-800">
            <ParameterPanel params={params} updateParam={updateParam} />
          </div>

        </aside>
      </div>

      {/* ── Sparklines ────────────────────────────────────────────────────── */}
      <div className="h-28 shrink-0 border-t border-gray-800 bg-gray-950">
        <SparklineStrip metrics={metrics} />
      </div>

      {/* ── Controls bar ──────────────────────────────────────────────────── */}
      <Controls
        metrics={metrics}
        running={running}
        speed={speed}
        setSpeed={setSpeed}
        play={play}
        pause={pause}
        reset={reset}
      />

    </div>
  )
}
