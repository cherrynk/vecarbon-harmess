export function desktopPlatform() {
  if (window.vecarbon?.platform) return window.vecarbon.platform
  if (typeof navigator !== 'undefined' && /Win/.test(navigator.platform)) return 'win32'
  return 'darwin'
}

export function commandLabel() {
  return desktopPlatform() === 'win32' ? 'Ctrl' : '⌘'
}

export function shortcutPlatformFromHost(): 'macOS' | 'Windows' {
  return desktopPlatform() === 'win32' ? 'Windows' : 'macOS'
}

export function runtimeLabel() {
  if (!window.vecarbon) return '浏览器'
  if (window.vecarbon.platform === 'win32') return 'Windows'
  if (window.vecarbon.platform === 'linux') return 'Linux'
  return 'macOS'
}
