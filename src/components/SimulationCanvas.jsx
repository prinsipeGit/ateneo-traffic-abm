/**
 * SimulationCanvas.jsx — Phase 2 full renderer
 *
 * Draws the Ateneo campus road network on a Canvas 2D element and
 * animates vehicles as moving dots using NS rules from simulation.js.
 *
 * Node positions are taken directly from the notebook's `pos` dict.
 * Y-axis is flipped (Python pos has y going up; canvas y goes down).
 *
 * Rendering layers (back → front):
 *   1. Background
 *   2. Road edges  (thick dark lines + dashed centre line)
 *   3. Direction arrows on edges
 *   4. Nodes  (color-coded circles by type)
 *   5. Node labels  (shown for non-intersection types)
 *   6. Vehicles  (colored dots by state)
 *   7. Active crossing overlays  (pulsing ring)
 *   8. Traffic light rings on entry/exit nodes
 *   9. Legend + clock
 */
import { useRef, useEffect, useCallback } from 'react'

// ─── Node positions from notebook visualise_campus_graph() pos dict ──────────
const NODE_POS = {
  'gate3_entry':    [0.5,  0.0],  'gate3.1_entry':  [0.3,  0.0],
  'gate2_entry':    [8.0,  0.0],  'gate3.2_exit':   [-0.7, 0.0],
  'gate3.5_exit':   [-0.2, 0.0], 'gate2.9_exit':   [1.0,  0.0],
  'gate2.5_exit':   [7.0, -0.2],
  'ped_cross_1':    [0.4,  2.0],  'inter_leong':    [0.5,  3.0],
  'dropoff_leong':  [1.0,  3.0],  'dropoff_xavier': [2.0,  5.5],
  'ped_cross_2':    [1.5,  5.5],  'ped_cross_3':    [2.0,  7.0],
  'inter_A':        [2.5,  7.5],  'inter_H':        [1.25, 5.0],
  'inter_J':        [1.1,  4.0],  'ID_deposit':     [0.8,  0.6],
  'inter_E':        [1.0,  8.0],  'ped_cross_7':    [0.7,  7.8],
  'inter_bel':      [0.0,  6.0],  'dropoff_bel':    [-0.5, 6.0],
  'ped_cross_8':    [0.1,  6.5],  'ped_cross_10':   [0.0,  5.5],
  'inter_I':        [0.0,  4.0],  'ped_cross_11':   [-0.5, 1.0],
  'ID_claiming':    [-0.2, 2.0],  'ped_cross_4':    [3.0,  7.0],
  'inter_gonzaga':  [4.0,  6.0],  'dropoff_gonzaga':[3.5,  5.0],
  'ped_cross_5':    [5.0,  5.0],  'inter_B':        [6.0,  4.5],
  'inter_jsec':     [5.5,  3.0],  'dropoff_jsec':   [5.0,  3.0],
  'ped_cross_6':    [5.75, 1.0],  'inter_C':        [5.75, 0.5],
  'inter_G':        [5.75, 0.0],  'inter_Q':        [6.75, 0.0],
  'ped_cross_16':   [7.1,  0.0],  'ID_claiming_2':  [7.7,  0.2],
  'inter_D':        [8.0,  1.0],  'ped_cross_9':    [7.1,  1.0],
  'inter_F':        [7.0,  3.8],  'ID_deposit_2':   [8.0,  0.2],
  'inter_K':        [-2.5, 8.0],  'ped_cross_13':   [-2.0, 8.0],
  'inter_L':        [-6.0, 7.7],  'inter_jhs':      [-3.5, 8.0],
  'dropoff_jhs':    [-3.5, 8.25], 'inter_shs':      [-4.6, 8.1],
  'dropoff_shs':    [-4.25,8.25], 'inter_P':        [-4.0, 7.7],
  'inter_M':        [10.0, 1.0],  'inter_N':        [10.5, 1.0],
  'inter_O':        [10.5, 3.5],  'ped_cross_14':   [10.0, 1.2],
  'ped_cross_15':   [10.5, 1.2],  'inter_gs1':      [10.5, 3.0],
  'dropoff_gs1':    [10.75,3.0],  'inter_gs2':      [9.0,  3.7],
  'dropoff_gs2':    [9.0,  3.9],
}

// ─── Visual config ────────────────────────────────────────────────────────────
const NODE_STYLE = {
  entry:               { color: '#22c55e', radius: 7,  label: true  },
  exit:                { color: '#ef4444', radius: 7,  label: true  },
  dropoff:             { color: '#3b82f6', radius: 6,  label: true  },
  intersection:        { color: '#334155', radius: 3,  label: false },
  pedestrian_crossing: { color: '#a855f7', radius: 5,  label: false },
  id_station:          { color: '#ec4899', radius: 5,  label: false },
}

const VEHICLE_COLOR = {
  moving:       '#4ade80',
  waiting:      '#f97316',
  dropping_off: '#a78bfa',
  exiting:      '#60a5fa',
}

// ─── Coordinate transform ─────────────────────────────────────────────────────
function makeTransform(W, H, padding = 44) {
  const xs = Object.values(NODE_POS).map(p => p[0])
  const ys = Object.values(NODE_POS).map(p => p[1])
  const minX = Math.min(...xs), maxX = Math.max(...xs)
  const minY = Math.min(...ys), maxY = Math.max(...ys)
  const scale = Math.min(
    (W - padding * 2) / (maxX - minX),
    (H - padding * 2) / (maxY - minY)
  )
  const usedW = (maxX - minX) * scale
  const usedH = (maxY - minY) * scale
  const offX  = (W - usedW) / 2 - minX * scale
  const offY  = (H - usedH) / 2 + maxY * scale   // flip y anchor
  return (cx, cy) => ({ x: offX + cx * scale, y: offY - cy * scale })
}

// ─── Drawing helpers ──────────────────────────────────────────────────────────
function drawEdges(ctx, toScreen, graph) {
  for (const [key] of graph.edges) {
    const [fromId, toId] = key.split('→')
    const fp = NODE_POS[fromId], tp = NODE_POS[toId]
    if (!fp || !tp) continue
    const from = toScreen(fp[0], fp[1]), to = toScreen(tp[0], tp[1])

    ctx.beginPath()
    ctx.moveTo(from.x, from.y)
    ctx.lineTo(to.x, to.y)
    ctx.strokeStyle = '#1e293b'
    ctx.lineWidth   = 5
    ctx.lineCap     = 'round'
    ctx.stroke()

    ctx.beginPath()
    ctx.moveTo(from.x, from.y)
    ctx.lineTo(to.x, to.y)
    ctx.strokeStyle = '#334155'
    ctx.lineWidth   = 1
    ctx.setLineDash([4, 8])
    ctx.stroke()
    ctx.setLineDash([])
  }
}

function drawArrows(ctx, toScreen, graph) {
  for (const [key] of graph.edges) {
    const [fromId, toId] = key.split('→')
    const fp = NODE_POS[fromId], tp = NODE_POS[toId]
    if (!fp || !tp) continue
    const from = toScreen(fp[0], fp[1]), to = toScreen(tp[0], tp[1])
    const t = 0.65
    const mx = from.x + (to.x - from.x) * t
    const my = from.y + (to.y - from.y) * t
    const angle = Math.atan2(to.y - from.y, to.x - from.x)

    ctx.save()
    ctx.translate(mx, my)
    ctx.rotate(angle)
    ctx.beginPath()
    ctx.moveTo(-5, -3); ctx.lineTo(0, 0); ctx.lineTo(-5, 3)
    ctx.strokeStyle = '#475569'
    ctx.lineWidth   = 1
    ctx.lineCap     = 'round'
    ctx.lineJoin    = 'round'
    ctx.stroke()
    ctx.restore()
  }
}

function drawNodes(ctx, toScreen, graph, crossings, trafficLights, tick) {
  for (const [id, attrs] of graph.nodes) {
    const pos = NODE_POS[id]
    if (!pos) continue
    const { x, y } = toScreen(pos[0], pos[1])
    const style = NODE_STYLE[attrs.type] ?? NODE_STYLE.intersection

    // Active pedestrian crossing — pulsing ring
    if (attrs.type === 'pedestrian_crossing') {
      const crossing = crossings?.get(id)
      if (crossing?.isActive) {
        const pulse = 0.5 + 0.5 * Math.sin(tick * 0.4)
        ctx.beginPath()
        ctx.arc(x, y, style.radius + 4 + pulse * 3, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(168,85,247,${0.4 + pulse * 0.4})`
        ctx.lineWidth   = 1.5
        ctx.stroke()
      }
    }

    // Traffic light ring on entry / exit
    if (attrs.type === 'entry' || attrs.type === 'exit') {
      const tl = trafficLights?.get(id)
      if (tl) {
        ctx.beginPath()
        ctx.arc(x, y, style.radius + 3, 0, Math.PI * 2)
        ctx.strokeStyle = tl.isGreen ? '#22c55e' : '#ef4444'
        ctx.lineWidth   = 2
        ctx.stroke()
      }
    }

    // Node fill
    ctx.beginPath()
    ctx.arc(x, y, style.radius, 0, Math.PI * 2)
    ctx.fillStyle = style.color
    ctx.fill()

    // Label for meaningful node types
    if (style.label) {
      const raw   = attrs.label ?? id
      const short = raw
        .replace(' Drop-off', '').replace(' Entry', ' ▶')
        .replace(' Exit', ' ◀').replace('Intersection ', '')
      ctx.font         = '500 8px Inter,sans-serif'
      ctx.fillStyle    = '#94a3b8'
      ctx.textAlign    = 'center'
      ctx.textBaseline = 'top'
      ctx.fillText(short, x, y + style.radius + 2)
    }
  }
}

function drawVehicles(ctx, toScreen, vehicles) {
  const byColor = new Map()

  for (const v of vehicles) {
    if (v.state === 'done') continue
    const color = VEHICLE_COLOR[v.state] ?? VEHICLE_COLOR.moving
    let sx, sy

    const pair = v.edgePair
    if (pair) {
      const fp = NODE_POS[pair[0]], tp = NODE_POS[pair[1]]
      if (!fp || !tp) continue
      const from = toScreen(fp[0], fp[1]), to = toScreen(tp[0], tp[1])
      sx = from.x + (to.x - from.x) * v.edgeFraction
      sy = from.y + (to.y - from.y) * v.edgeFraction
    } else {
      const np = NODE_POS[v.currentNode]
      if (!np) continue
      const p = toScreen(np[0], np[1])
      sx = p.x; sy = p.y
    }

    if (!byColor.has(color)) byColor.set(color, [])
    byColor.get(color).push([sx, sy])
  }

  for (const [color, positions] of byColor) {
    ctx.fillStyle = color
    for (const [x, y] of positions) {
      ctx.beginPath()
      ctx.arc(x, y, 3.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

function drawLegend(ctx, H) {
  const items = [
    { color: '#22c55e', label: 'Entry gate'    },
    { color: '#ef4444', label: 'Exit gate'     },
    { color: '#3b82f6', label: 'Drop-off zone' },
    { color: '#a855f7', label: 'Ped. crossing' },
    { color: '#4ade80', label: 'Moving'        },
    { color: '#f97316', label: 'Queued'        },
    { color: '#a78bfa', label: 'Dropping off'  },
  ]
  const lx = 10
  const ly = H - 12 - items.length * 16

  ctx.font = '11px Inter,sans-serif'
  items.forEach(({ color, label }, i) => {
    const y = ly + i * 16
    ctx.beginPath()
    ctx.arc(lx + 5, y + 5, 4, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.fillStyle    = '#64748b'
    ctx.textAlign    = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(label, lx + 14, y)
  })
}

function drawHUD(ctx, W, metrics) {
  if (!metrics) return
  ctx.font         = '600 18px JetBrains Mono,monospace'
  ctx.fillStyle    = '#f1f5f9'
  ctx.textAlign    = 'right'
  ctx.textBaseline = 'top'
  ctx.fillText(metrics.timeLabel, W - 10, 10)
  ctx.font      = '400 11px Inter,sans-serif'
  ctx.fillStyle = '#64748b'
  ctx.fillText(`tick ${metrics.tick}`, W - 10, 34)
}

// ─── Component ────────────────────────────────────────────────────────────────
export function SimulationCanvas({ sim, metrics }) {
  const canvasRef    = useRef(null)
  const transformRef = useRef(null)

  const rebuildTransform = useCallback(() => {
    const c = canvasRef.current
    if (c) transformRef.current = makeTransform(c.width, c.height)
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ro = new ResizeObserver(entries => {
      for (const e of entries) {
        canvas.width  = Math.floor(e.contentRect.width)
        canvas.height = Math.floor(e.contentRect.height)
        rebuildTransform()
      }
    })
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [rebuildTransform])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !sim) return
    const ctx = canvas.getContext('2d')
    const W = canvas.width, H = canvas.height
    if (W === 0 || H === 0) return
    if (!transformRef.current) rebuildTransform()
    const toScreen = transformRef.current
    if (!toScreen) return

    const tick = metrics?.tick ?? 0

    ctx.fillStyle = '#030712'
    ctx.fillRect(0, 0, W, H)

    drawEdges(ctx, toScreen, sim.graph)
    drawArrows(ctx, toScreen, sim.graph)
    drawNodes(ctx, toScreen, sim.graph, sim.crossings, sim.trafficLights, tick)
    drawVehicles(ctx, toScreen, sim.vehicles)
    drawLegend(ctx, H)
    drawHUD(ctx, W, metrics)
  }, [metrics, sim, rebuildTransform])

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block"
      aria-label="Ateneo campus traffic simulation — animated road network"
    />
  )
}
