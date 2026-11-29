import { BINGO_CELL_COUNT, type CardTheme } from './bingo'

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['']

  const lines: string[] = []
  let current = ''

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate
    } else {
      if (current) lines.push(current)
      // Se una singola parola supera maxWidth, la spezza per carattere
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = ''
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width <= maxWidth) {
            chunk += ch
          } else {
            if (chunk) lines.push(chunk)
            chunk = ch
          }
        }
        current = chunk
      } else {
        current = word
      }
    }
  }

  if (current) lines.push(current)
  return lines
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

/**
 * Genera e scarica la scheda Bingo in formato PNG ad alta risoluzione.
 */
export function downloadCardAsPng(
  title: string,
  gridItems: readonly string[],
  theme: CardTheme,
  marked?: readonly boolean[],
) {
  if (gridItems.length !== BINGO_CELL_COUNT) return

  const size = 1200
  const padding = 56
  const headerHeight = 110
  const gap = 16
  const gridSize = size - padding * 2
  const cellSize = (gridSize - gap * 4) / 5
  const totalHeight = padding + headerHeight + gridSize + padding

  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = totalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  // Sfondo esterno
  ctx.fillStyle = theme.canvas.bg
  ctx.fillRect(0, 0, size, totalHeight)

  // Cornice scheda
  drawRoundedRect(
    ctx,
    padding / 2,
    padding / 2,
    size - padding,
    totalHeight - padding,
    28,
  )
  ctx.fillStyle = theme.canvas.cardBg
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = theme.canvas.border
  ctx.stroke()

  // Titolo
  const displayTitle = (title.trim() || 'BINGO').toUpperCase()
  ctx.fillStyle = theme.canvas.title
  ctx.font = '700 48px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(displayTitle, size / 2, padding + headerHeight / 2 - 10, gridSize)

  // Griglia 5x5
  const startY = padding + headerHeight
  for (let idx = 0; idx < BINGO_CELL_COUNT; idx += 1) {
    const row = Math.floor(idx / 5)
    const col = idx % 5
    const x = padding + col * (cellSize + gap)
    const y = startY + row * (cellSize + gap)
    const isMarked = Boolean(marked?.[idx])

    drawRoundedRect(ctx, x, y, cellSize, cellSize, 16)
    ctx.fillStyle = theme.canvas.cellBg
    ctx.fill()
    ctx.lineWidth = isMarked ? 4 : 2
    ctx.strokeStyle = isMarked ? theme.canvas.accent : theme.canvas.cellBorder
    ctx.stroke()

    // Testo adattivo nella cella
    const maxTextWidth = cellSize - 24
    const maxTextHeight = cellSize - 24
    let fontSize = 26
    let lines: string[] = []

    while (fontSize >= 14) {
      ctx.font = `600 ${fontSize}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`
      lines = wrapText(ctx, gridItems[idx], maxTextWidth)
      const lineHeight = fontSize * 1.2
      if (lines.length * lineHeight <= maxTextHeight) {
        break
      }
      fontSize -= 2
    }

    const lineHeight = fontSize * 1.2
    const blockHeight = lines.length * lineHeight
    let textY = y + (cellSize - blockHeight) / 2 + lineHeight / 2

    ctx.save()
    ctx.globalAlpha = isMarked ? 0.35 : 1
    ctx.fillStyle = theme.canvas.cellText
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const line of lines) {
      ctx.fillText(line, x + cellSize / 2, textY, maxTextWidth)
      textY += lineHeight
    }
    ctx.restore()

    // Eventuale X se esportata durante la partita
    if (isMarked) {
      ctx.save()
      ctx.strokeStyle = theme.canvas.accent
      ctx.lineWidth = 10
      ctx.lineCap = 'round'
      const inset = 34
      ctx.beginPath()
      ctx.moveTo(x + inset, y + inset)
      ctx.lineTo(x + cellSize - inset, y + cellSize - inset)
      ctx.moveTo(x + cellSize - inset, y + inset)
      ctx.lineTo(x + inset, y + cellSize - inset)
      ctx.stroke()
      ctx.restore()
    }
  }

  const safeSlug = (title.trim() || 'bingo-card')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')

  const link = document.createElement('a')
  link.download = `${safeSlug || 'bingo-card'}.png`
  link.href = canvas.toDataURL('image/png')
  link.click()
}
