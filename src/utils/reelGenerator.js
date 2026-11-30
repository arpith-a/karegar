import { cleanField, drawRoundedRect, drawWrappedText } from './shareFormatter.js'

export { cleanField }

const MIME_CANDIDATES = [
  { mimeType: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4' },
  { mimeType: 'video/mp4', extension: 'mp4' },
  { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
  { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
  { mimeType: 'video/webm', extension: 'webm' },
]

const REEL_WIDTH = 720
const REEL_HEIGHT = 1280
const DURATION_MS = 6000
const FPS = 30

// Reels & YouTube Shorts safe zone boundaries
const SAFE_X = 44
const SAFE_MAX_X = 590 // leaves 130px (~18%) clear on right for action icons
const SAFE_TOP = 190 // clears top header / camera controls
const SAFE_BOTTOM = 920 // leaves 360px (~28%) clear at bottom for captions/audio bar
const SAFE_WIDTH = SAFE_MAX_X - SAFE_X // 546px

function createAbortError() {
  const err = new Error('Aborted')
  err.name = 'AbortError'
  return err
}

function cleanPositiveNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null
  }
  if (typeof value === 'string') {
    const cleaned = cleanField(value)
    if (!cleaned) return null
    const parsed = Number(String(cleaned).replace(/,/g, ''))
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null
  }
  return null
}

/**
 * Builds an organic marketing caption and deduplicated hashtags for Reels/Shorts,
 * omitting any null or placeholder fields.
 *
 * @param {import('../state').EMPTY_LISTING} listing
 * @returns {string}
 */
export function buildReelCaption(listing) {
  const title = String(cleanField(listing?.product_name) || 'Handcrafted Product')
  const material = cleanField(listing?.material)
  const craft = cleanField(listing?.craft_technique)
  const dimensions = cleanField(listing?.dimensions)
  const price = cleanPositiveNumber(listing?.price_inr)
  const stock = cleanPositiveNumber(listing?.stock_qty)
  const dispatch = cleanPositiveNumber(listing?.dispatch_days)

  const lines = [title, '']

  if (price !== null) {
    lines.push(`• Price: ₹${price.toLocaleString('en-IN')}`)
  }
  if (material) {
    lines.push(`• Material: ${material}`)
  }
  if (craft) {
    lines.push(`• Craft: ${craft}`)
  }
  if (dimensions) {
    lines.push(`• Size / Weight: ${dimensions}`)
  }
  if (stock !== null) {
    lines.push(`• Available: ${stock} in stock`)
  }
  if (dispatch !== null) {
    lines.push(`• Dispatch: ${dispatch} ${dispatch === 1 ? 'day' : 'days'}`)
  }

  lines.push('')
  lines.push('DM or WhatsApp to order')

  const tagSet = new Set(['#HandmadeInIndia', '#VocalForLocal', '#SupportArtisans'])
  if (Array.isArray(listing?.whatsapp_tags)) {
    for (const rawTag of listing.whatsapp_tags) {
      const cleaned = cleanField(rawTag)
      if (!cleaned) continue
      const formatted = String(cleaned).startsWith('#')
        ? String(cleaned)
        : `#${String(cleaned).replace(/\s+/g, '')}`
      if (formatted.length > 1) {
        tagSet.add(formatted)
      }
    }
  }

  lines.push('')
  lines.push([...tagSet].join(' '))

  return lines.join('\n')
}

/**
 * Detects the best supported MediaRecorder video MIME type and file extension.
 *
 * @returns {{ mimeType: string, extension: 'mp4' | 'webm' } | null}
 */
export function getSupportedVideoMimeType() {
  if (
    typeof MediaRecorder === 'undefined' ||
    typeof MediaRecorder.isTypeSupported !== 'function'
  ) {
    return null
  }

  for (const candidate of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
        return candidate
      }
    } catch {
      // Ignore probe errors for unsupported codecs.
    }
  }

  return null
}

/**
 * Loads an image safely and verifies via a 1x1 scratch canvas that it does not
 * taint canvas exports (prevents silent SecurityError failures on captureStream).
 *
 * @param {string | null} photoUrl
 * @param {AbortSignal} [signal]
 * @returns {Promise<HTMLImageElement | null>}
 */
export function loadSafeCanvasImage(photoUrl, signal) {
  const safeUrl = cleanField(photoUrl)
  if (!safeUrl || typeof safeUrl !== 'string' || signal?.aborted) {
    return Promise.resolve(null)
  }

  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null)
  }

  return new Promise((resolve) => {
    let settled = false
    const img = new Image()
    if (!safeUrl.startsWith('data:') && !safeUrl.startsWith('blob:')) {
      img.crossOrigin = 'anonymous'
    }

    const cleanup = () => {
      img.onload = null
      img.onerror = null
      signal?.removeEventListener('abort', handleAbort)
    }

    const finish = (value) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(value)
    }

    const handleAbort = () => finish(null)
    signal?.addEventListener('abort', handleAbort, { once: true })

    img.onload = () => {
      if (signal?.aborted) {
        finish(null)
        return
      }
      const w = img.naturalWidth || img.width
      const h = img.naturalHeight || img.height
      if (!w || !h) {
        finish(null)
        return
      }

      try {
        const scratch = document.createElement('canvas')
        scratch.width = 1
        scratch.height = 1
        const sCtx = scratch.getContext('2d')
        if (!sCtx) {
          finish(null)
          return
        }
        sCtx.drawImage(img, 0, 0, 1, 1)
        sCtx.getImageData(0, 0, 1, 1)
        finish(img)
      } catch {
        // SecurityError (tainted canvas) or read error -> fall back cleanly
        finish(null)
      }
    }

    img.onerror = () => finish(null)
    img.src = safeUrl
  })
}

function drawSafeBackdrop(ctx, safeImg, progress) {
  if (safeImg) {
    const imgW = safeImg.naturalWidth || safeImg.width
    const imgH = safeImg.naturalHeight || safeImg.height
    const baseScale = Math.max(REEL_WIDTH / imgW, REEL_HEIGHT / imgH)
    const zoomScale = baseScale * (1 + 0.08 * progress)
    const drawW = imgW * zoomScale
    const drawH = imgH * zoomScale
    const offsetX = (REEL_WIDTH - drawW) / 2
    const offsetY = (REEL_HEIGHT - drawH) / 2

    ctx.drawImage(safeImg, offsetX, offsetY, drawW, drawH)

    // Scrim behind safe-zone content for strong contrast
    const grad = ctx.createLinearGradient(0, SAFE_TOP - 60, 0, SAFE_BOTTOM + 80)
    grad.addColorStop(0, 'rgba(23, 19, 17, 0.55)')
    grad.addColorStop(0.45, 'rgba(23, 19, 17, 0.62)')
    grad.addColorStop(1, 'rgba(23, 19, 17, 0.85)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT)
    return
  }

  // Warm terracotta-and-cream editorial backdrop when no safe image exists
  ctx.fillStyle = '#FAF6F0'
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT)

  ctx.fillStyle = '#F5E6DF'
  ctx.beginPath()
  ctx.arc(REEL_WIDTH * 0.82, 220 + progress * 40, 260, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = 'rgba(200, 90, 50, 0.12)'
  ctx.beginPath()
  ctx.arc(140, 880 - progress * 40, 240, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#C85A32'
  ctx.fillRect(0, 0, REEL_WIDTH, 14)
}

function drawSafePill(ctx, text, x, y, bgColor, textColor) {
  ctx.font = '700 22px "Noto Sans", system-ui, sans-serif'
  const textWidth = ctx.measureText(text).width
  const pillWidth = Math.min(SAFE_WIDTH, textWidth + 36)
  drawRoundedRect(ctx, x, y, pillWidth, 44, 22)
  ctx.fillStyle = bgColor
  ctx.fill()
  ctx.fillStyle = textColor
  ctx.fillText(text, x + 18, y + 30)
}

function drawReelFrame(ctx, data, safeImg, elapsedMs) {
  const progress = Math.min(1, Math.max(0, elapsedMs / DURATION_MS))
  const hasPhoto = Boolean(safeImg)
  const primaryText = hasPhoto ? '#FAF6F0' : '#1F1A17'
  const mutedText = hasPhoto ? '#E8DFD5' : '#6E625A'
  const cardBg = hasPhoto ? 'rgba(35, 29, 26, 0.86)' : '#FFFFFF'
  const cardBorder = hasPhoto ? 'rgba(245, 239, 234, 0.22)' : '#E8DFD5'

  drawSafeBackdrop(ctx, safeImg, progress)

  // Beat 1: 0.0s - 2.0s
  if (elapsedMs < 2000) {
    drawSafePill(
      ctx,
      'karegar • Handmade in India',
      SAFE_X,
      SAFE_TOP + 20,
      '#C85A32',
      '#FFFFFF'
    )

    let titleY = SAFE_TOP + 132
    ctx.fillStyle = primaryText
    ctx.font = '700 50px "Noto Sans", system-ui, sans-serif'
    titleY = drawWrappedText(ctx, data.title, SAFE_X, titleY, SAFE_WIDTH, 62, 4)

    if (data.category && titleY + 64 <= SAFE_BOTTOM) {
      drawSafePill(
        ctx,
        data.category,
        SAFE_X,
        titleY + 18,
        hasPhoto ? 'rgba(245, 230, 223, 0.92)' : '#F5E6DF',
        '#C85A32'
      )
    }
    return
  }

  // Beat 2: 2.0s - 4.2s
  if (elapsedMs < 4200) {
    ctx.fillStyle = primaryText
    ctx.font = '700 34px "Noto Sans", system-ui, sans-serif'
    let cursorY = drawWrappedText(
      ctx,
      data.title,
      SAFE_X,
      SAFE_TOP + 34,
      SAFE_WIDTH,
      44,
      2
    )
    cursorY += 26

    const cards = []
    if (data.price !== null) {
      cards.push({
        label: 'PRICE',
        value: `₹${data.price.toLocaleString('en-IN')}`,
        accent: '#E06D44',
      })
    }
    const craftLine = [data.material, data.craft].filter(Boolean).join(' · ')
    if (craftLine) {
      cards.push({ label: 'CRAFT & MATERIAL', value: craftLine, accent: primaryText })
    }
    if (data.dimensions) {
      cards.push({ label: 'SIZE / WEIGHT', value: data.dimensions, accent: primaryText })
    }
    if (data.dispatch !== null) {
      cards.push({
        label: 'DISPATCH',
        value: `Ships in ${data.dispatch} ${data.dispatch === 1 ? 'day' : 'days'}`,
        accent: '#10B981',
      })
    }

    if (cards.length === 0) {
      cards.push({
        label: 'ARTISAN DIRECT',
        value: 'Handcrafted small-batch product',
        accent: primaryText,
      })
    }

    for (const card of cards) {
      const cardH = 112
      if (cursorY + cardH > SAFE_BOTTOM) break

      drawRoundedRect(ctx, SAFE_X, cursorY, SAFE_WIDTH, cardH, 20)
      ctx.fillStyle = cardBg
      ctx.fill()
      ctx.strokeStyle = cardBorder
      ctx.lineWidth = 2
      ctx.stroke()

      ctx.fillStyle = mutedText
      ctx.font = '700 16px "Noto Sans", system-ui, sans-serif'
      ctx.fillText(card.label, SAFE_X + 24, cursorY + 34)

      ctx.fillStyle = card.accent
      ctx.font = '700 30px "Noto Sans", system-ui, sans-serif'
      drawWrappedText(
        ctx,
        card.value,
        SAFE_X + 24,
        cursorY + 76,
        SAFE_WIDTH - 48,
        34,
        1
      )

      cursorY += cardH + 18
    }
    return
  }

  // Beat 3: 4.2s - 6.0s
  const ctaCardY = SAFE_TOP + 90
  const ctaCardH = 380
  drawRoundedRect(ctx, SAFE_X, ctaCardY, SAFE_WIDTH, ctaCardH, 28)
  ctx.fillStyle = cardBg
  ctx.fill()
  ctx.strokeStyle = '#C85A32'
  ctx.lineWidth = 3
  ctx.stroke()

  ctx.fillStyle = '#E06D44'
  ctx.font = '700 20px "Noto Sans", system-ui, sans-serif'
  ctx.fillText('DIRECT FROM ARTISAN', SAFE_X + 28, ctaCardY + 54)

  ctx.fillStyle = primaryText
  ctx.font = '700 40px "Noto Sans", system-ui, sans-serif'
  let nextY = drawWrappedText(
    ctx,
    'Order via WhatsApp / DM',
    SAFE_X + 28,
    ctaCardY + 114,
    SAFE_WIDTH - 56,
    50,
    2
  )

  if (data.price !== null) {
    ctx.fillStyle = '#E06D44'
    ctx.font = '700 44px "Noto Sans", system-ui, sans-serif'
    ctx.fillText(`₹${data.price.toLocaleString('en-IN')}`, SAFE_X + 28, nextY + 32)
    nextY += 68
  }

  if (data.stock !== null && nextY + 52 <= ctaCardY + ctaCardH - 20) {
    drawSafePill(
      ctx,
      `${data.stock} in stock`,
      SAFE_X + 28,
      nextY + 6,
      '#D1FAE5',
      '#065F46'
    )
  }

  const brandY = Math.min(SAFE_BOTTOM - 54, ctaCardY + ctaCardH + 34)
  drawSafePill(ctx, 'karegar', SAFE_X, brandY, '#C85A32', '#FFFFFF')
}

/**
 * Generates a 6-second 720x1280 9:16 vertical Reel video for a listing.
 * Hardened against canvas tainting, hidden tabs, unloaded fonts, and aborts.
 *
 * @param {import('../state').EMPTY_LISTING} listing
 * @param {{ onProgress?: (pct: number) => void, signal?: AbortSignal }} [options]
 * @returns {Promise<{ blob: Blob, url: string, file: File, mimeType: string, extension: string }>}
 */
export async function generateProductReel(listing, { onProgress, signal } = {}) {
  if (signal?.aborted) {
    throw createAbortError()
  }

  const format = getSupportedVideoMimeType()
  if (!format) {
    throw new Error('UNSUPPORTED_RECORDER')
  }

  if (typeof document === 'undefined' || typeof File === 'undefined') {
    throw new Error('UNSUPPORTED_RECORDER')
  }

  // Ensure custom/system fonts are ready before rendering frame 1
  const fontsReady = document.fonts?.ready ?? Promise.resolve()
  await Promise.race([fontsReady, new Promise((r) => setTimeout(r, 1500))])
  if (signal?.aborted) {
    throw createAbortError()
  }

  const safeImg = await loadSafeCanvasImage(listing?.photo_url, signal)
  if (signal?.aborted) {
    throw createAbortError()
  }

  if (document.hidden) {
    throw new Error('TAB_HIDDEN')
  }

  const cleanData = {
    title: String(cleanField(listing?.product_name) || 'Handcrafted Product'),
    category: cleanField(listing?.category),
    material: cleanField(listing?.material),
    craft: cleanField(listing?.craft_technique),
    dimensions: cleanField(listing?.dimensions),
    price: cleanPositiveNumber(listing?.price_inr),
    stock: cleanPositiveNumber(listing?.stock_qty),
    dispatch: cleanPositiveNumber(listing?.dispatch_days),
  }

  const canvas = document.createElement('canvas')
  canvas.width = REEL_WIDTH
  canvas.height = REEL_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('CANVAS_UNAVAILABLE')
  }

  if (typeof canvas.captureStream !== 'function') {
    throw new Error('UNSUPPORTED_RECORDER')
  }

  const stream = canvas.captureStream(FPS)
  let recorder
  try {
    recorder = new MediaRecorder(stream, {
      mimeType: format.mimeType,
      videoBitsPerSecond: 2_500_000,
    })
  } catch {
    recorder = new MediaRecorder(stream, { mimeType: format.mimeType })
  }

  return new Promise((resolve, reject) => {
    const chunks = []
    let rafId = null
    let cleanedUp = false
    let abortReason = null
    let settled = false

    const cleanup = () => {
      if (cleanedUp) return
      cleanedUp = true

      if (rafId !== null) {
        cancelAnimationFrame(rafId)
        rafId = null
      }

      document.removeEventListener('visibilitychange', handleVisibilityChange)
      signal?.removeEventListener('abort', handleAbort)

      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop()
        } catch {
          // Ignore recorder stop errors during cleanup.
        }
      }

      try {
        for (const track of stream.getTracks()) {
          track.stop()
        }
      } catch {
        // Ignore stream track stop errors.
      }
    }

    const rejectOnce = (err) => {
      if (settled) return
      settled = true
      cleanup()
      reject(err)
    }

    const handleVisibilityChange = () => {
      if (document.hidden && !settled) {
        abortReason = new Error('TAB_HIDDEN')
        cleanup()
      }
    }

    const handleAbort = () => {
      if (!settled) {
        abortReason = createAbortError()
        cleanup()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    signal?.addEventListener('abort', handleAbort, { once: true })

    recorder.ondataavailable = (event) => {
      if (event?.data && event.data.size > 0) {
        chunks.push(event.data)
      }
    }

    recorder.onerror = () => {
      rejectOnce(new Error('VIDEO_RECORD_FAILED'))
    }

    recorder.onstop = () => {
      cleanup()
      if (settled) return

      if (signal?.aborted) {
        settled = true
        reject(createAbortError())
        return
      }

      if (abortReason) {
        settled = true
        reject(abortReason)
        return
      }

      const blob = new Blob(chunks, { type: format.mimeType })
      if (blob.size === 0) {
        settled = true
        reject(new Error('EMPTY_VIDEO_BLOB'))
        return
      }

      const slug = cleanData.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40)

      const url = URL.createObjectURL(blob)
      const file = new File(
        [blob],
        `${slug || 'karegar'}-reel.${format.extension}`,
        { type: format.mimeType }
      )

      settled = true
      resolve({
        blob,
        url,
        file,
        mimeType: format.mimeType,
        extension: format.extension,
      })
    }

    const startTime = performance.now()
    onProgress?.(0)
    drawReelFrame(ctx, cleanData, safeImg, 0)
    recorder.start(250)

    const tick = (now) => {
      if (settled || cleanedUp) return

      if (signal?.aborted) {
        abortReason = createAbortError()
        cleanup()
        return
      }

      if (document.hidden) {
        abortReason = new Error('TAB_HIDDEN')
        cleanup()
        return
      }

      const elapsed = now - startTime
      drawReelFrame(ctx, cleanData, safeImg, elapsed)
      onProgress?.(Math.min(99, Math.round((elapsed / DURATION_MS) * 100)))

      if (elapsed >= DURATION_MS) {
        onProgress?.(100)
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop()
          } catch {
            rejectOnce(new Error('VIDEO_RECORD_FAILED'))
          }
        }
        return
      }

      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
  })
}

/**
 * Triggers a client-side download for a generated Reel video File.
 */
export function downloadReelFile(file) {
  if (!file || typeof document === 'undefined' || typeof URL === 'undefined') {
    return false
  }
  const url = URL.createObjectURL(file)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = file.name || 'karegar-reel.webm'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    return true
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Copies the Reel caption to clipboard, then shares the video file via Web Share API
 * when supported, falling back cleanly to downloading the video file.
 */
export async function shareReelVideo(file, caption, title = 'karegar') {
  try {
    if (caption && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(caption)
    }
  } catch {
    // Ignore clipboard write errors so sharing still proceeds.
  }

  const safeTitle = String(cleanField(title) || 'karegar')

  if (
    file &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  ) {
    try {
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: safeTitle,
        })
        return { method: 'web_share' }
      }
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { method: 'cancelled' }
      }
      // Fall through to file download on unsupported/failed share.
    }
  }

  downloadReelFile(file)
  return { method: 'download' }
}
