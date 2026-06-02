import { cp, rm } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourceRoot = resolve(root, 'node_modules/@pdftron/webviewer/public')
const destRoot = resolve(root, 'public/lib/webviewer')

await rm(destRoot, { recursive: true, force: true })
await cp(resolve(sourceRoot, 'core'), resolve(destRoot, 'core'), {
  recursive: true,
})
await cp(resolve(sourceRoot, 'ui'), resolve(destRoot, 'ui'), {
  recursive: true,
})

console.log('Copied Apryse WebViewer assets to public/lib/webviewer')
