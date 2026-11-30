const PLACEHOLDER_REGEX =
  /^(?:not\s+specified|none|n\/a|na|unknown|undefined|null|—|-)$/i

/**
 * Sanitizes string and numeric listing fields, stripping null, undefined,
 * non-positive numbers, and placeholder strings such as "Not specified".
 *
 * @param {unknown} value
 * @returns {string | number | null}
 */
export function cleanField(value) {
  if (value === null || value === undefined) return null

  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null
  }

  if (typeof value !== 'string') return null

  const trimmed = value.trim()
  if (!trimmed || PLACEHOLDER_REGEX.test(trimmed)) {
    return null
  }

  return trimmed
}

/**
 * Generates a concise bilingual seller summary line in the seller's language.
 *
 * @param {import('../state').EMPTY_LISTING} listing
 * @param {string} [langOverride]
 * @returns {string}
 */
export function buildSellerSummary(listing, langOverride) {
  const lang = langOverride || listing?.detected_language || 'hi-IN'
  const name = listing?.product_name || 'Product'
  const price =
    listing?.price_inr != null
      ? `₹${Number(listing.price_inr).toLocaleString('en-IN')}`
      : null
  const stock = listing?.stock_qty != null ? listing.stock_qty : null
  const dispatch = listing?.dispatch_days != null ? listing.dispatch_days : null

  switch (lang) {
    case 'ta-IN':
      return [
        name,
        price || 'விலை இல்லை',
        stock != null ? `${stock} பீஸ்` : 'ஸ்டாக் இல்லை',
        dispatch != null ? `${dispatch} நாளில் அனுப்பப்படும்` : 'அனுப்பும் நாள் இல்லை',
      ].join(' · ')
    case 'kn-IN':
      return [
        name,
        price || 'ಬೆಲೆ ಬಾಕಿ',
        stock != null ? `${stock} ಪೀಸ್` : 'ಸ್ಟಾಕ್ ಬಾಕಿ',
        dispatch != null ? `${dispatch} ದಿನದಲ್ಲಿ ಡಿಸ್ಪ್ಯಾಚ್` : 'ಡಿಸ್ಪ್ಯಾಚ್ ದಿನ ಬಾಕಿ',
      ].join(' · ')
    case 'bn-IN':
      return [
        name,
        price || 'দাম বাকি',
        stock != null ? `${stock} পিস` : 'স্টক বাকি',
        dispatch != null ? `${dispatch} দিনে ডিসপ্যাচ` : 'ডিসপ্যাচ দিন বাকি',
      ].join(' · ')
    case 'en-IN':
      return [
        name,
        price || 'Price pending',
        stock != null ? `${stock} pcs ready` : 'Stock pending',
        dispatch != null ? `${dispatch}d dispatch` : 'Dispatch pending',
      ].join(' · ')
    case 'hi-IN':
    default:
      return [
        name,
        price || 'दाम बाकी',
        stock != null ? `${stock} पीस तैयार` : 'स्टॉक बाकी',
        dispatch != null ? `${dispatch} दिन में डिस्पैच` : 'डिस्पैच समय बाकी',
      ].join(' · ')
  }
}

/**
 * Formats a buyer-ready WhatsApp / ONDC product message.
 *
 * @param {import('../state').EMPTY_LISTING} listing
 * @returns {string}
 */
export function formatWhatsAppShareText(listing) {
  const title =
    String(cleanField(listing?.product_name) || 'Handcrafted Artisan Product')
  const category = cleanField(listing?.category)
  const lines = [`*${title}*`]

  if (category) {
    lines.push(`Category: ${category}`)
  }

  lines.push('')

  const priceNum = Number(listing?.price_inr)
  if (listing?.price_inr != null && Number.isFinite(priceNum) && priceNum > 0) {
    lines.push(`Price: ₹${priceNum.toLocaleString('en-IN')}`)
  }
  const stockNum = Number(listing?.stock_qty)
  if (listing?.stock_qty != null && Number.isFinite(stockNum) && stockNum > 0) {
    lines.push(`Availability: ${Math.round(stockNum)} in stock`)
  }
  const dispatchNum = Number(listing?.dispatch_days)
  if (
    listing?.dispatch_days != null &&
    listing?.dispatch_days !== '' &&
    Number.isFinite(dispatchNum) &&
    dispatchNum >= 0
  ) {
    const days = Math.round(dispatchNum)
    const dispatchLabel =
      days === 0
        ? 'Same-day dispatch'
        : `Dispatch in ${days} ${days === 1 ? 'day' : 'days'}`
    lines.push(dispatchLabel)
  }

  const specs = [
    ['Material', cleanField(listing?.material)],
    ['Craft', cleanField(listing?.craft_technique)],
    ['Size / Weight', cleanField(listing?.dimensions)],
    ['Care', cleanField(listing?.care_instructions)],
  ].filter(([, val]) => Boolean(val))

  if (specs.length > 0) {
    lines.push('')
    for (const [label, val] of specs) {
      lines.push(`• ${label}: ${val}`)
    }
  }

  const cleanTags = Array.isArray(listing?.whatsapp_tags)
    ? listing.whatsapp_tags.map((t) => cleanField(t)).filter(Boolean)
    : []

  if (cleanTags.length > 0) {
    lines.push('')
    lines.push(cleanTags.join(' '))
  }

  lines.push('')
  lines.push('— Listed via karegar')

  return lines.join('\n')
}

/**
 * Builds a wa.me deep link for sharing a formatted listing on WhatsApp.
 *
 * @param {import('../state').EMPTY_LISTING} listing
 * @returns {string}
 */
export function getWhatsAppShareUrl(listing) {
  const text = formatWhatsAppShareText(listing)
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

export const DESKTOP_PHOTO_SHARE_NOTE =
  'Opened WhatsApp text share (attach photo manually on desktop, or share from mobile to auto-attach image)'

function loadImageForFlyer(src) {
  return new Promise((resolve) => {
    if (!src || typeof Image === 'undefined') {
      resolve(null)
      return
    }

    const img = new Image()
    if (/^https?:/i.test(src)) {
      img.crossOrigin = 'anonymous'
    }

    img.onload = () => {
      if ((img.naturalWidth || img.width) > 0) {
        resolve(img)
      } else {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = src
  })
}

export function drawRoundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function wrapTextLines(ctx, text, maxWidth, maxLines = 3) {
  const rawWords = String(text || '').trim().split(/\s+/).filter(Boolean)
  if (rawWords.length === 0) return []

  const lines = []
  let currentLine = ''

  for (const word of rawWords) {
    const candidate = currentLine ? `${currentLine} ${word}` : word
    if (ctx.measureText(candidate).width <= maxWidth) {
      currentLine = candidate
      continue
    }

    if (currentLine) {
      lines.push(currentLine)
      if (lines.length >= maxLines) {
        lines[lines.length - 1] = `${lines[lines.length - 1].replace(/[.,;:\s]+$/, '')}…`
        return lines
      }
      currentLine = word
    } else {
      // Break an overly long single token cleanly
      let sliced = word
      while (sliced.length > 1 && ctx.measureText(`${sliced}…`).width > maxWidth) {
        sliced = sliced.slice(0, -1)
      }
      lines.push(`${sliced}…`)
      if (lines.length >= maxLines) return lines
      currentLine = ''
    }
  }

  if (currentLine && lines.length < maxLines) {
    lines.push(currentLine)
  }

  return lines
}

export function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
  const lines = wrapTextLines(ctx, text, maxWidth, maxLines)
  let cursorY = y
  for (const line of lines) {
    ctx.fillText(line, x, cursorY)
    cursorY += lineHeight
  }
  return cursorY
}

/**
 * Renders a single portrait catalog flyer (photo + product details) onto an
 * 800x1120 canvas and resolves to a JPEG File ("karegar-listing.jpg").
 *
 * @param {import('../state').EMPTY_LISTING} listing
 * @returns {Promise<File>}
 */
export async function createCatalogShareImage(listing) {
  if (typeof document === 'undefined' || typeof File === 'undefined') {
    throw new Error('Catalog flyer rendering requires a browser environment.')
  }

  const WIDTH = 800
  const HEIGHT = 1120
  const PHOTO_HEIGHT = 480
  const PADDING = 44
  const CONTENT_WIDTH = WIDTH - PADDING * 2

  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Could not initialize canvas context.')
  }

  // Background
  ctx.fillStyle = '#FAF6F0'
  ctx.fillRect(0, 0, WIDTH, HEIGHT)

  // Top Photo Area (480px)
  const img = await loadImageForFlyer(cleanField(listing?.photo_url))
  if (img) {
    const imgW = img.naturalWidth || img.width
    const imgH = img.naturalHeight || img.height
    const scale = Math.max(WIDTH / imgW, PHOTO_HEIGHT / imgH)
    const drawW = imgW * scale
    const drawH = imgH * scale
    const offsetX = (WIDTH - drawW) / 2
    const offsetY = (PHOTO_HEIGHT - drawH) / 2

    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, WIDTH, PHOTO_HEIGHT)
    ctx.clip()
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH)
    ctx.restore()
  } else {
    ctx.fillStyle = '#F5E6DF'
    ctx.fillRect(0, 0, WIDTH, PHOTO_HEIGHT)
    ctx.fillStyle = '#C85A32'
    ctx.font = '700 42px "Noto Sans", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('karegar', WIDTH / 2, PHOTO_HEIGHT / 2 - 8)
    ctx.fillStyle = '#6E625A'
    ctx.font = '500 22px "Noto Sans", system-ui, sans-serif'
    ctx.fillText('Handcrafted Indian Artisan Catalog', WIDTH / 2, PHOTO_HEIGHT / 2 + 32)
    ctx.textAlign = 'left'
  }

  // Terracotta accent divider below photo
  ctx.fillStyle = '#C85A32'
  ctx.fillRect(0, PHOTO_HEIGHT - 6, WIDTH, 6)

  // Brand badge at top-left of photo
  drawRoundedRect(ctx, 28, 24, 152, 42, 21)
  ctx.fillStyle = 'rgba(31, 26, 23, 0.78)'
  ctx.fill()
  ctx.fillStyle = '#FAF6F0'
  ctx.font = '700 20px "Noto Sans", system-ui, sans-serif'
  ctx.fillText('karegar', 52, 52)

  let cursorY = PHOTO_HEIGHT + 44

  // Category pill
  const category = cleanField(listing?.category)
  if (category && typeof category === 'string') {
    ctx.font = '600 18px "Noto Sans", system-ui, sans-serif'
    const pillWidth = Math.min(CONTENT_WIDTH, ctx.measureText(category).width + 34)
    drawRoundedRect(ctx, PADDING, cursorY - 24, pillWidth, 34, 17)
    ctx.fillStyle = '#F5E6DF'
    ctx.fill()
    ctx.fillStyle = '#C85A32'
    ctx.fillText(category, PADDING + 17, cursorY - 1)
    cursorY += 38
  }

  // Bold Product Title
  const title =
    String(cleanField(listing?.product_name) || 'Handcrafted Artisan Product')
  ctx.fillStyle = '#1F1A17'
  ctx.font = '700 34px "Noto Sans", system-ui, sans-serif'
  cursorY = drawWrappedText(ctx, title, PADDING, cursorY, CONTENT_WIDTH, 42, 2)
  cursorY += 16

  // 3-Column Metrics Strip (Price, Stock, Dispatch)
  const colGap = 16
  const colW = (CONTENT_WIDTH - colGap * 2) / 3
  const metricH = 88
  const priceNum = Number(listing?.price_inr)
  const priceText =
    listing?.price_inr != null && Number.isFinite(priceNum) && priceNum > 0
      ? `₹${priceNum.toLocaleString('en-IN')}`
      : 'Price TBD'
  const stockNum = Number(listing?.stock_qty)
  const stockText =
    listing?.stock_qty != null && Number.isFinite(stockNum) && stockNum > 0
      ? `${Math.round(stockNum)} in stock`
      : 'Made to order'
  const dispatchNum = Number(listing?.dispatch_days)
  const dispatchText =
    listing?.dispatch_days != null &&
    listing?.dispatch_days !== '' &&
    Number.isFinite(dispatchNum) &&
    dispatchNum >= 0
      ? Math.round(dispatchNum) === 0
        ? 'Same-day ship'
        : `${Math.round(dispatchNum)} ${Math.round(dispatchNum) === 1 ? 'day' : 'days'}`
      : 'Fast dispatch'

  const metrics = [
    { label: 'PRICE', value: priceText, accent: '#C85A32' },
    { label: 'AVAILABILITY', value: stockText, accent: '#065F46' },
    { label: 'DISPATCH', value: dispatchText, accent: '#1F1A17' },
  ]

  metrics.forEach((m, idx) => {
    const mx = PADDING + idx * (colW + colGap)
    drawRoundedRect(ctx, mx, cursorY, colW, metricH, 16)
    ctx.fillStyle = '#FFFFFF'
    ctx.fill()
    ctx.strokeStyle = '#E8DFD5'
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.fillStyle = '#6E625A'
    ctx.font = '600 14px "Noto Sans", system-ui, sans-serif'
    ctx.fillText(m.label, mx + 16, cursorY + 28)

    ctx.fillStyle = m.accent
    ctx.font = '700 24px "Noto Sans", system-ui, sans-serif'
    drawWrappedText(ctx, m.value, mx + 16, cursorY + 62, colW - 32, 26, 1)
  })

  cursorY += metricH + 24

  // Key Specs Box
  const specs = [
    ['Material', cleanField(listing?.material)],
    ['Craft', cleanField(listing?.craft_technique)],
    ['Dimensions', cleanField(listing?.dimensions)],
    ['Care', cleanField(listing?.care_instructions)],
  ].filter(([, val]) => Boolean(val))

  const footerReserve = 128
  const maxSpecsBottom = HEIGHT - footerReserve
  const specsBoxH = Math.max(120, maxSpecsBottom - cursorY)

  drawRoundedRect(ctx, PADDING, cursorY, CONTENT_WIDTH, specsBoxH, 18)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill()
  ctx.strokeStyle = '#E8DFD5'
  ctx.lineWidth = 2
  ctx.stroke()

  let specY = cursorY + 34
  ctx.fillStyle = '#6E625A'
  ctx.font = '700 15px "Noto Sans", system-ui, sans-serif'
  ctx.fillText('PRODUCT DETAILS', PADDING + 22, specY)
  specY += 32

  if (specs.length === 0) {
    ctx.fillStyle = '#6E625A'
    ctx.font = '400 20px "Noto Sans", system-ui, sans-serif'
    ctx.fillText('Authentic handmade craft item', PADDING + 22, specY)
  } else {
    for (const [label, val] of specs) {
      if (specY > cursorY + specsBoxH - 22) break
      ctx.font = '600 20px "Noto Sans", system-ui, sans-serif'
      ctx.fillStyle = '#1F1A17'
      const line = `${label}: ${String(val).trim()}`
      specY = drawWrappedText(
        ctx,
        line,
        PADDING + 22,
        specY,
        CONTENT_WIDTH - 44,
        28,
        2
      )
      specY += 6
    }
  }

  // Bottom Tags & Attribution Footer
  let footerY = HEIGHT - 84
  const cleanTags = Array.isArray(listing?.whatsapp_tags)
    ? listing.whatsapp_tags.map((t) => cleanField(t)).filter(Boolean)
    : []
  if (cleanTags.length > 0) {
    ctx.fillStyle = '#C85A32'
    ctx.font = '600 18px "Noto Sans", system-ui, sans-serif'
    drawWrappedText(
      ctx,
      cleanTags.join('  '),
      PADDING,
      footerY,
      CONTENT_WIDTH,
      24,
      1
    )
    footerY += 34
  } else {
    footerY += 14
  }

  ctx.strokeStyle = '#E8DFD5'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(PADDING, footerY - 18)
  ctx.lineTo(WIDTH - PADDING, footerY - 18)
  ctx.stroke()

  ctx.fillStyle = '#6E625A'
  ctx.font = '500 17px "Noto Sans", system-ui, sans-serif'
  ctx.fillText('Shared via karegar · Artisan Voice Catalog', PADDING, footerY + 10)

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to generate catalog flyer image.'))
          return
        }
        resolve(new File([blob], 'karegar-listing.jpg', { type: 'image/jpeg' }))
      },
      'image/jpeg',
      0.88
    )
  })
}

/**
 * Shares a combined catalog flyer image via Web Share API when supported and a photo
 * is attached, falling back cleanly to `https://wa.me/?text=...` otherwise.
 *
 * @param {import('../state').EMPTY_LISTING} listing
 * @returns {Promise<{ method: 'web_share_flyer' | 'wa_me_text' | 'cancelled' }>}
 */
export async function shareListingToWhatsApp(listing) {
  if (
    listing?.photo_url &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  ) {
    try {
      const flyerFile = await createCatalogShareImage(listing)
      if (navigator.canShare({ files: [flyerFile] })) {
        await navigator.share({
          files: [flyerFile],
          title: listing?.product_name || 'karegar',
        })
        return { method: 'web_share_flyer' }
      }
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { method: 'cancelled' }
      }
      // Fall through to wa.me text share if canvas/Web Share fails or is unsupported.
    }
  }

  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(getWhatsAppShareUrl(listing), '_blank', 'noopener,noreferrer')
  }
  return { method: 'wa_me_text' }
}
