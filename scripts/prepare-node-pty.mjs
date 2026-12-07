import fs from 'node:fs'

const files = [
  'node_modules/node-pty/binding.gyp',
  'node_modules/node-pty/deps/winpty/src/winpty.gyp',
]

for (const file of files) {
  if (!fs.existsSync(file)) continue
  const text = fs.readFileSync(file, 'utf8')
  const next = text.replaceAll("'SpectreMitigation': 'Spectre'", "'SpectreMitigation': 'false'")
  if (next !== text) fs.writeFileSync(file, next)
}
