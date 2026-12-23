export const LARGE_FILE_BYTES = 100 * 1024 * 1024 // 100 MB warning threshold

export async function generateFileHash(file) {
  if (!(file instanceof File)) {
    throw new Error('Please choose a valid file.')
  }

  // Web Crypto requires a secure context (localhost or HTTPS)
  if (!window.crypto || !window.crypto.subtle) {
    throw new Error('SHA-256 is unavailable here. Open this app over localhost or HTTPS.')
  }

  try {
    // Note: arrayBuffer() loads the whole file into memory, since
    // crypto.subtle.digest() does not support streaming chunks.
    const buffer = await file.arrayBuffer()
    const digest = await window.crypto.subtle.digest('SHA-256', buffer)
    const bytes = new Uint8Array(digest)

    let hex = ''
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0')
    }

    return hex
  } catch (err) {
    if (err instanceof RangeError || err?.name === 'NotReadableError') {
      throw new Error(`Could not read "${file.name}". It may be too large or locked by another app.`)
    }
    throw new Error(`Could not hash "${file.name}".`)
  }
}