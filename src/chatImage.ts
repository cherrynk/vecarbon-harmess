export const MAX_SHOTS = 4

export function imageNote(count: number) {
  return count > 1 ? `（贴了 ${count} 张图）` : '（贴了一张图）'
}

export function isImageNote(text: string) {
  return /^（贴了(?:一|\d+)张图）$/.test(text.trim())
}

export function imageFiles(data: DataTransfer | null) {
  if (!data) return []
  const found: File[] = []
  const items = data.items
  if (items) {
    for (const item of items) {
      if (item.kind !== 'file' || !item.type.startsWith('image/')) continue
      const file = item.getAsFile()
      if (file) found.push(file)
    }
  }
  if (found.length) return found
  return [...data.files].filter((file) => file.type.startsWith('image/'))
}

export function shrinkShot(file: File) {
  return new Promise<string>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const max = 1680
      const edge = Math.max(img.width, img.height) || 1
      const scale = Math.min(1, max / edge)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * scale))
      canvas.height = Math.max(1, Math.round(img.height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('canvas'))
        return
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/jpeg', 0.86))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('image'))
    }
    img.src = url
  })
}
