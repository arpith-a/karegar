import { cleanField } from './shareFormatter.js'

/**
 * Builds a lightweight ONDC-structured retail item JSON object from a karegar listing.
 *
 * @param {import('../state').EMPTY_LISTING} listing
 */
export function buildOndcCatalogPayload(listing) {
  const productName =
    String(cleanField(listing?.product_name) || 'Handcrafted Artisan Product')
  const category = String(cleanField(listing?.category) || 'General')
  const material = String(cleanField(listing?.material) || '')
  const craftTechnique = String(cleanField(listing?.craft_technique) || '')
  const dimensions = String(cleanField(listing?.dimensions) || '')
  const careInstructions = String(cleanField(listing?.care_instructions) || '')
  const photoUrl = cleanField(listing?.photo_url)

  const rawPrice = Number(listing?.price_inr)
  const priceValue =
    listing?.price_inr != null && Number.isFinite(rawPrice) && rawPrice > 0
      ? String(rawPrice)
      : '0'

  const rawStock = Number(listing?.stock_qty)
  const stockCount =
    listing?.stock_qty != null && Number.isFinite(rawStock) && rawStock > 0
      ? Math.round(rawStock)
      : 0

  const rawDispatch = Number(listing?.dispatch_days)
  const dispatchDays =
    listing?.dispatch_days != null &&
    listing?.dispatch_days !== '' &&
    Number.isFinite(rawDispatch) &&
    rawDispatch >= 0
      ? Math.round(rawDispatch)
      : null

  const cleanTags = Array.isArray(listing?.whatsapp_tags)
    ? listing.whatsapp_tags.map((tag) => cleanField(tag)).filter(Boolean)
    : []

  const shortDescParts = [material, craftTechnique, dimensions].filter(Boolean)
  const shortDesc =
    shortDescParts.length > 0 ? shortDescParts.join(' · ') : productName
  const longDesc = [
    productName,
    material ? `Material: ${material}` : '',
    craftTechnique ? `Craft: ${craftTechnique}` : '',
    dimensions ? `Dimensions: ${dimensions}` : '',
    careInstructions ? `Care: ${careInstructions}` : '',
  ]
    .filter(Boolean)
    .join('. ')

  const attributeList = [
    material && { code: 'material', value: material },
    craftTechnique && { code: 'craft_technique', value: craftTechnique },
    dimensions && { code: 'dimensions', value: dimensions },
    careInstructions && { code: 'care_instructions', value: careInstructions },
    cleanTags.length > 0
      ? { code: 'hashtags', value: cleanTags.join(' ') }
      : null,
  ].filter(Boolean)

  const timeToShipIso = dispatchDays != null ? `P${dispatchDays}D` : null

  return {
    id: cleanField(listing?.id) || 'karegar-draft-item',
    descriptor: {
      name: productName,
      short_desc: shortDesc,
      long_desc: longDesc,
      images: typeof photoUrl === 'string' ? [photoUrl] : [],
    },
    category_id: category,
    price: {
      currency: 'INR',
      value: priceValue,
    },
    quantity: {
      available: {
        count: stockCount,
      },
    },
    fulfillment: {
      type: 'Delivery',
      time_to_ship: timeToShipIso,
      dispatch_days: dispatchDays,
    },
    '@ondc/org/time_to_ship': timeToShipIso,
    '@ondc/org/returnable': false,
    '@ondc/org/cancellable': true,
    '@ondc/org/available_on_cod': false,
    tags: [
      {
        code: 'craft_attributes',
        list: attributeList,
      },
    ],
  }
}

/**
 * Triggers a client-side .json file download for the ONDC-structured item payload.
 *
 * @param {import('../state').EMPTY_LISTING} listing
 */
export function downloadOndcJson(listing) {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return false
  }

  const payload = buildOndcCatalogPayload(listing)
  const jsonString = JSON.stringify(payload, null, 2)
  const slug = (listing?.product_name || 'karegar-item')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)

  const blob = new Blob([jsonString], { type: 'application/json' })
  const url = URL.createObjectURL(blob)

  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${slug || 'karegar-item'}-ondc.json`
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    return true
  } finally {
    URL.revokeObjectURL(url)
  }
}
