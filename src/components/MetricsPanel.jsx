/**
 * MetricsPanel.jsx
 *
 * Sidebar panel showing live simulation metrics.
 * Accepts the `metrics` object returned by sim.metrics() each tick.
 */
export function MetricsPanel({ metrics }) {
  if (!metrics) {
    return (
      <div className="flex items-center justify-center h-full text-gray-600 text-sm">
        Waiting for simulation…
      </div>
    )
  }

  const statGroups = [
    {
      label: 'Traffic flow',
      stats: [
        { label: 'Active vehicles',    value: metrics.activeVehicles,    sub: 'on campus now' },
        { label: 'Exited',             value: metrics.completedVehicles,  sub: 'total throughput' },
        { label: 'Avg speed',          value: metrics.avgSpeed.toFixed(1), sub: 'cells / tick' },
      ],
    },
    {
      label: 'Congestion',
      stats: [
        { label: 'Road queue',         value: metrics.roadQueueLength,    sub: 'stopped vehicles' },
        { label: 'Congested edges',    value: metrics.congestedEdges,     sub: '≥ 2 stopped' },
        { label: 'Peak edge density',  value: metrics.peakEdgeDensity.toFixed(3), sub: 'veh / cell' },
      ],
    },
    {
      label: 'Drop-off zones',
      stats: [
        { label: 'Bay occupancy',      value: metrics.totalBayOccupancy,  sub: 'vehicles in bays' },
        { label: 'Overflow queue',     value: metrics.bayOverflowQueue,   sub: 'waiting for bay slot' },
        { label: 'Dropping off',       value: metrics.vehiclesDroppingOff, sub: 'active transactions' },
      ],
    },
    {
      label: 'By school level',
      stats: [
        { label: 'Grade school',       value: metrics.gsDroppingOff,     sub: 'dropping off' },
        { label: 'High school',        value: metrics.hsDroppingOff,     sub: 'dropping off' },
        { label: 'University',         value: metrics.uniDroppingOff,    sub: 'dropping off' },
      ],
    },
  ]

  return (
    <div className="flex flex-col gap-5 p-4 overflow-y-auto h-full">

      {/* Clock + demand */}
      <div className="stat-card">
        <p className="stat-label">Simulation time</p>
        <p className="text-3xl font-semibold font-mono text-white tracking-tight">
          {metrics.timeLabel}
        </p>
        <p className="stat-sub">
          Demand {(metrics.demandRate * 60).toFixed(1)} veh / min
          &nbsp;·&nbsp; tick {metrics.tick}
        </p>
      </div>

      {/* Stat groups */}
      {statGroups.map(group => (
        <div key={group.label}>
          <p className="text-[10px] uppercase tracking-widest text-gray-600 mb-2 px-1">
            {group.label}
          </p>
          <div className="grid grid-cols-3 gap-2">
            {group.stats.map(s => (
              <div key={s.label} className="stat-card">
                <p className="stat-label truncate">{s.label}</p>
                <p className="stat-value text-lg">{s.value}</p>
                <p className="stat-sub truncate">{s.sub}</p>
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* Avg transit time */}
      <div className="stat-card">
        <p className="stat-label">Avg transit time</p>
        <p className="stat-value">{metrics.avgTransitTime} <span className="text-sm font-normal text-gray-500">ticks</span></p>
        <p className="stat-sub">entry → exit, completed vehicles</p>
      </div>

    </div>
  )
}
