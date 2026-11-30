/**
 * Compresses and scales an image File onto an off-screen HTML canvas so its
 * longest side is at most `maxDimension` px and resolves to an `image/jpeg` data URL.
 *
 * @param {File} file
 * @param {number} [maxDimension=600]
 * @param {number} [quality=0.75]
 * @returns {Promise<string>}
 */
export function compressProductImage(
  file,
  maxDimension = 600,
  quality = 0.75
) {
  return new Promise((resolve, reject) => {
    if (!file || typeof file.type !== 'string' || !file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file.'))
      return
    }

    if (typeof document === 'undefined' || typeof URL === 'undefined') {
      reject(new Error('Image processing is only available in a browser.'))
      return
    }

    const objectUrl = URL.createObjectURL(file)
    const img = new Image()

    img.onload = () => {
      try {
        const srcWidth = img.naturalWidth || img.width
        const srcHeight = img.naturalHeight || img.height
        if (!srcWidth || !srcHeight) {
          reject(new Error('The selected image could not be read.'))
          return
        }

        const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight))
        const targetWidth = Math.max(1, Math.round(srcWidth * scale))
        const targetHeight = Math.max(1, Math.round(srcHeight * scale))

        const canvas = document.createElement('canvas')
        canvas.width = targetWidth
        canvas.height = targetHeight

        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('Unable to initialize image compressor.'))
          return
        }

        ctx.fillStyle = '#FFFFFF'
        ctx.fillRect(0, 0, targetWidth, targetHeight)
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight)

        const dataUrl = canvas.toDataURL('image/jpeg', quality)
        if (!dataUrl || !dataUrl.startsWith('data:image/')) {
          reject(new Error('Failed to compress the selected image.'))
          return
        }

        resolve(dataUrl)
      } catch {
        reject(new Error('Failed to process the selected image.'))
      } finally {
        URL.revokeObjectURL(objectUrl)
      }
    }

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('Invalid or corrupted image file. Please try another photo.'))
    }

    img.src = objectUrl
  })
}
