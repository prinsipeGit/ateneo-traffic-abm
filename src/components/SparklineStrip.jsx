/**
 * SparklineStrip.jsx
 *
 * Two side-by-side scrolling sparklines:
 *   Left  — Average speed  (green)
 *   Right — Queue length   (orange)
 *
 * Keeps a rolling buffer of the last WINDOW ticks in a ref so the
 * buffer persists across renders without triggering re-renders itself.
 * Draws onto a Canvas element every time `metrics` changes.
 */
import { useRef, useEffect, useCallback } from 'react'

const WINDOW    = 360        // ticks of history (~60 real seconds at 6tpm × 1× speed)
const BG        = '#030712'
const GRID      = '#0f172a'
const AXIS_TEXT = '#475569'

const SERIES = [
  {
    key:     'avgSpeed',
    label:   'Avg speed',
    unit:    'cells/tick',
    color:   '#4ade80',
    fill:    'rgba(74,222,128,0.12)',
  },
  {
    key:     'roadQueueLength',
    label:   'Queue length',
    unit:    'vehicles',
    color:   '#f97316',
    fill:    'rgba(249,115,22,0.12)',
  },
]

// Draw a single sparkline panel into a canvas region
function drawPanel(ctx, x, y, W, H, data, series, currentValue) {
  const { label, unit, color, fill } = series
  const pad = { top: 20, right: 10, bottom: 18, left: 36 }
  const iW  = W - pad.left - pad.right
  const iH  = H - pad.top  - pad.bottom

  // Background
  ctx.fillStyle = BG
  ctx.fillRect(x, y, W, H)

  // Grid lines
  const gridLines = 4
  ctx.strokeStyle = GRID
  ctx.lineWidth   = 0.5
  for (let i = 0; i <= gridLines; i++) {
    const gy = y + pad.top + (iH / gridLines) * i
    ctx.beginPath()
    ctx.moveTo(x + pad.left, gy)
    ctx.lineTo(x + pad.left + iW, gy)
    ctx.stroke()
  }

  // Data range
  const min = data.length ? Math.min(0, ...data) : 0
  const max = data.length ? Math.max(...data, 0.01) : 1
  const range = max - min || 1

  const toY = v => y + pad.top + iH - ((v - min) / range) * iH
  const toX = i => x + pad.left + (i / (WINDOW - 1)) * iW

  // Y-axis labels
  ctx.font         = '10px Inter,sans-serif'
  ctx.fillStyle    = AXIS_TEXT
  ctx.textAlign    = 'right'
  ctx.textBaseline = 'middle'
  for (let i = 0; i <= gridLines; i++) {
    const v  = min + (range / gridLines) * (gridLines - i)
    const gy = y + pad.top + (iH / gridLines) * i
    ctx.fillText(v.toFixed(1), x + pad.left - 3, gy)
  }

  if (data.length < 2) return

  // Build path offset: pad left side if buffer not full yet
  const startI = WINDOW - data.length

  // Filled area
  ctx.beginPath()
  data.forEach((v, i) => {
    const px = toX(startI + i), py = toY(v)
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)
  })
  ctx.lineTo(toX(startI + data.length - 1), y + pad.top + iH)
  ctx.lineTo(toX(startI), y + pad.top + iH)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()

  // Line
  ctx.beginPath()
  data.forEach((v, i) => {
    const px = toX(startI + i), py = toY(v)
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)
  })
  ctx.strokeStyle = color
  ctx.lineWidth   = 1.5
  ctx.lineJoin    = 'round'
  ctx.lineCap     = 'round'
  ctx.stroke()

  // Current value dot
  const lastX = toX(startI + data.length - 1)
  const lastY = toY(data[data.length - 1])
  ctx.beginPath()
  ctx.arc(lastX, lastY, 3, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()

  // Header: label + live value
  ctx.textAlign    = 'left'
  ctx.textBaseline = 'top'
  ctx.font         = '500 11px Inter,sans-serif'
  ctx.fillStyle    = AXIS_TEXT
  ctx.fillText(label, x + pad.left, y + 4)

  ctx.font      = '600 13px JetBrains Mono,monospace'
  ctx.fillStyle = color
  ctx.fillText(
    currentValue != null ? currentValue.toFixed(2) : '—',
    x + pad.left + 70, y + 4
  )

  ctx.font      = '400 10px Inter,sans-serif'
  ctx.fillStyle = AXIS_TEXT
  ctx.fillText(unit, x + pad.left + 120, y + 6)
}

export function SparklineStrip({ metrics }) {
  const canvasRef  = useRef(null)
  const bufferRef  = useRef({ avgSpeed: [], roadQueueLength: [] })

  // Append to rolling buffers on every new tick
  useEffect(() => {
    if (!metrics) return
    const buf = bufferRef.current
    for (const { key } of SERIES) {
      buf[key].push(metrics[key] ?? 0)
      if (buf[key].length > WINDOW) buf[key].shift()
    }
  }, [metrics])

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const W = canvas.width, H = canvas.height
    if (W === 0 || H === 0) return

    ctx.clearRect(0, 0, W, H)
    ctx.fillStyle = BG
    ctx.fillRect(0, 0, W, H)

    // Thin separator line between panels
    ctx.strokeStyle = '#1e293b'
    ctx.lineWidth   = 0.5
    ctx.beginPath()
    ctx.moveTo(W / 2, 0)
    ctx.lineTo(W / 2, H)
    ctx.stroke()

    const buf = bufferRef.current
    SERIES.forEach(({ key }, i) => {
      drawPanel(
        ctx,
        i === 0 ? 0 : W / 2,
        0,
        W / 2,
        H,
        buf[key],
        SERIES[i],
        metrics?.[key]
      )
    })
  }, [metrics])

  // Resize observer
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ro = new ResizeObserver(entries => {
      for (const e of entries) {
        canvas.width  = Math.floor(e.contentRect.width)
        canvas.height = Math.floor(e.contentRect.height)
        draw()
      }
    })
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [draw])

  // Redraw every tick
  useEffect(() => { draw() }, [draw])

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block"
      aria-label="Scrolling sparklines: average speed and queue length"
    />
  )
}
