const fs = require('fs')
const os = require('os')
const path = require('path')

function expandUser(input) {
  const home = os.homedir()
  let value = String(input || '').trim()
  if (!value) return ''
  if (value === '~') value = home
  else if (value.startsWith('~/') || value.startsWith('~\\')) value = path.join(home, value.slice(2))
  return path.resolve(value)
}

function realPath(target) {
  try {
    return fs.realpathSync.native(target)
  } catch {
    return path.resolve(target)
  }
}

function comparable(target) {
  let value = path.resolve(target)
  if (process.platform === 'win32') {
    if (value.startsWith('\\\\?\\UNC\\')) value = `\\\\${value.slice(8)}`
    else if (value.startsWith('\\\\?\\')) value = value.slice(4)
    return value.toLowerCase()
  }
  return value
}

function isInside(root, target) {
  const base = comparable(realPath(root))
  const place = comparable(realPath(target))
  if (place === base) return true
  const prefix = base.endsWith(path.sep) ? base : `${base}${path.sep}`
  return place.startsWith(prefix)
}

function underHomeOrTemp(target) {
  const place = comparable(realPath(target))
  const bases = [os.homedir(), os.tmpdir()]
  if (process.platform !== 'win32') bases.push('/tmp', '/private/tmp')
  return bases.some((item) => {
    const base = comparable(realPath(item))
    if (place === base) return true
    const prefix = base.endsWith(path.sep) ? base : `${base}${path.sep}`
    return place.startsWith(prefix)
  })
}

module.exports = { expandUser, realPath, isInside, underHomeOrTemp }
