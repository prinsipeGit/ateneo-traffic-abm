/**
 * useSimulation.js
 *
 * Owns the CampusSimulation instance, the rAF loop, and all
 * live-adjustable parameters.
 *
 * Returns
 * ───────
 *   sim          – raw CampusSimulation instance (for canvas / direct reads)
 *   metrics      – current tick snapshot (updates every rendered frame)
 *   running      – boolean play/pause state
 *   speed        – ticks-per-frame (1–10)
 *   params       – current parameter values
 *   setSpeed     – change ticks per frame
 *   updateParam  – live-mutate a single parameter on the running sim
 *   play / pause / reset
 */
import { useRef, useState, useEffect, useCallback } from 'react'
import { CampusSimulation } from '../simulation.js'

export const DEFAULT_PARAMS = {
  spawnMultiplier:     1.0,   // ×  DemandSchedule base rate
  greenDuration:       6,     // ticks
  redDuration:         6,     // ticks
  pedestrianProb:      0.05,  // probability per tick
  dropoffCapacity:     5,     // bay slots per zone
}

function buildSim(params) {
  return new CampusSimulation({
    seed:                 42,
    ticksPerMinute:       6,
    simulationStartMinute:420,
    greenDuration:        params.greenDuration,
    redDuration:          params.redDuration,
    pedestrianSpawnProb:  params.pedestrianProb,
    dropoffCapacity:      params.dropoffCapacity,
  })
}

export function useSimulation() {
  const simRef     = useRef(null)
  const rafRef     = useRef(null)
  const runningRef = useRef(false)

  const [metrics, setMetrics] = useState(null)
  const [running, setRunning] = useState(false)
  const [speed,   setSpeed]   = useState(3)
  const [params,  setParams]  = useState(DEFAULT_PARAMS)

  // Initialise on mount
  useEffect(() => {
    simRef.current = buildSim(DEFAULT_PARAMS)
    // Apply default multiplier (1.0 — no-op but keeps state in sync)
    simRef.current.spawnMultiplier = DEFAULT_PARAMS.spawnMultiplier
    setMetrics(simRef.current.metrics())
  }, [])

  // rAF loop — reads speed via closure so we always use the latest value
  const speedRef = useRef(speed)
  useEffect(() => { speedRef.current = speed }, [speed])

  const loop = useCallback(() => {
    if (!runningRef.current) return
    const sim = simRef.current
    if (!sim) return
    for (let i = 0; i < speedRef.current; i++) sim.step()
    setMetrics(sim.metrics())
    rafRef.current = requestAnimationFrame(loop)
  }, [])

  const play = useCallback(() => {
    if (runningRef.current) return
    runningRef.current = true
    setRunning(true)
    rafRef.current = requestAnimationFrame(loop)
  }, [loop])

  const pause = useCallback(() => {
    runningRef.current = false
    setRunning(false)
    cancelAnimationFrame(rafRef.current)
  }, [])

  const reset = useCallback((overrideParams) => {
    pause()
    const p = overrideParams ?? params
    simRef.current = buildSim(p)
    simRef.current.spawnMultiplier = p.spawnMultiplier
    setMetrics(simRef.current.metrics())
  }, [pause, params])

  useEffect(() => () => cancelAnimationFrame(rafRef.current), [])

  /**
   * Live-mutate a single param on the running simulation.
   * Most params take effect immediately — no reset needed.
   * dropoffCapacity is the one exception and triggers a full reset.
   *
   * @param {'spawnMultiplier'|'greenDuration'|'redDuration'|'pedestrianProb'|'dropoffCapacity'} key
   * @param {number} value
   */
  const updateParam = useCallback((key, value) => {
    const next = { ...params, [key]: value }
    setParams(next)

    const sim = simRef.current
    if (!sim) return

    switch (key) {
      case 'spawnMultiplier':
        sim.spawnMultiplier = value
        break

      case 'greenDuration':
        for (const tl of sim.trafficLights.values()) tl.greenDuration = value
        break

      case 'redDuration':
        for (const tl of sim.trafficLights.values()) tl.redDuration = value
        break

      case 'pedestrianProb':
        sim.pedestrianSpawnProb = value
        break

      case 'dropoffCapacity':
        // Bay capacity lives inside each DropOffZone instance —
        // easiest to rebuild rather than drain and resize all bays.
        pause()
        simRef.current = buildSim(next)
        simRef.current.spawnMultiplier = next.spawnMultiplier
        setMetrics(simRef.current.metrics())
        break

      default:
        break
    }
  }, [params, pause])

  return {
    sim:         simRef.current,
    metrics,
    running,
    speed,
    params,
    setSpeed,
    updateParam,
    play,
    pause,
    reset,
  }
}
