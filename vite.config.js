import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'
import { ensureRuntimeDeps } from './tools/ensure-deps.mjs'

const projectRoot = dirname(fileURLToPath(import.meta.url))
ensureRuntimeDeps(projectRoot)

const requireFromProject = createRequire(resolve(projectRoot, 'package.json'))
const { WeappTailwindcss } = requireFromProject('weapp-tailwindcss/vite')
const { uniAppX } = requireFromProject('weapp-tailwindcss/presets')

export default defineConfig({
  plugins: [
    uni(),
    WeappTailwindcss(
      uniAppX({
        base: projectRoot,
        cssEntries: [resolve(projectRoot, 'main.css')],
        rem2rpx: true
      })
    )
  ]
})
