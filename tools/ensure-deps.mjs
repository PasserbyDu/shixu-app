import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { delimiter, dirname, resolve } from 'node:path'

function readJson(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'))
  } catch {
    return null
  }
}

function matchPlatformConstraint(list, current) {
  if (!Array.isArray(list) || list.length === 0) {
    return true
  }
  const negatives = list.filter((item) => item.startsWith('!')).map((item) => item.slice(1))
  if (current && negatives.includes(current)) {
    return false
  }
  const positives = list.filter((item) => !item.startsWith('!'))
  if (positives.length === 0) {
    return true
  }
  return Boolean(current) && positives.includes(current)
}

function detectLibc() {
  if (process.platform !== 'linux') {
    return null
  }
  try {
    return process.report?.getReport?.()?.header?.glibcVersionRuntime ? 'glibc' : 'musl'
  } catch {
    return null
  }
}

function findMissingOrMismatchedDeps(projectRoot) {
  const nodeModulesDir = resolve(projectRoot, 'node_modules')
  if (!existsSync(nodeModulesDir)) {
    return '缺少 node_modules 目录'
  }

  const pkg = readJson(resolve(projectRoot, 'package.json'))
  if (!pkg) {
    return null
  }

  const lock = readJson(resolve(projectRoot, 'package-lock.json'))
  const lockPackages = lock?.packages ?? null

  const directDeps = Object.keys({
    ...(pkg.dependencies ?? {}),
    ...(pkg.devDependencies ?? {})
  })

  for (const name of directDeps) {
    const installedPkg = readJson(resolve(nodeModulesDir, ...name.split('/'), 'package.json'))
    if (!installedPkg) {
      return `缺少依赖 ${name}`
    }
    const expectedVersion = lockPackages?.[`node_modules/${name}`]?.version
    if (expectedVersion && installedPkg.version !== expectedVersion) {
      return `依赖 ${name} 版本不一致（已装 ${installedPkg.version}，锁定 ${expectedVersion}）`
    }
  }

  if (lockPackages) {
    const libc = detectLibc()
    for (const [relPath, meta] of Object.entries(lockPackages)) {
      if (!relPath || !meta || meta.link) {
        continue
      }
      if (!meta.os && !meta.cpu && !meta.libc) {
        continue
      }
      if (
        !matchPlatformConstraint(meta.os, process.platform) ||
        !matchPlatformConstraint(meta.cpu, process.arch) ||
        !matchPlatformConstraint(meta.libc, libc)
      ) {
        continue
      }

      const pkgDir = resolve(projectRoot, ...relPath.split('/'))
      const installedPkg = readJson(resolve(pkgDir, 'package.json'))
      if (!installedPkg) {
        return `缺少当前架构原生依赖 ${relPath}`
      }
      if (meta.version && installedPkg.version !== meta.version) {
        return `原生依赖 ${relPath} 版本不一致（已装 ${installedPkg.version}，锁定 ${meta.version}）`
      }
      if (typeof installedPkg.main === 'string' && installedPkg.main.length > 0) {
        const entryFile = resolve(pkgDir, installedPkg.main)
        if (!existsSync(entryFile)) {
          return `原生依赖 ${relPath} 缺少二进制文件 ${installedPkg.main}`
        }
      }
    }
  }

  return null
}

function runNpmInstall(projectRoot) {
  const lockExists = existsSync(resolve(projectRoot, 'package-lock.json'))
  const npmArgs = [
    lockExists ? 'ci' : 'install',
    '--include=optional',
    `--cpu=${process.arch}`,
    `--os=${process.platform}`,
    '--no-audit',
    '--no-fund'
  ]

  const nodeDir = dirname(process.execPath)
  const env = { ...process.env }
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path') || 'PATH'
  env[pathKey] = env[pathKey] ? `${nodeDir}${delimiter}${env[pathKey]}` : nodeDir

  // 优先复用 HBuilderX 或当前 Node 同目录自带的 npm-cli.js，避免 GUI 启动时 PATH 缺失或 Node 架构不一致
  const npmCliCandidates = [
    resolve(nodeDir, '../npm/node_modules/npm/bin/npm-cli.js'),
    resolve(nodeDir, '../lib/node_modules/npm/bin/npm-cli.js'),
    resolve(nodeDir, 'node_modules/npm/bin/npm-cli.js')
  ]
  const npmCliPath = npmCliCandidates.find((candidate) => existsSync(candidate))

  const execOptions = {
    cwd: projectRoot,
    stdio: 'inherit',
    env
  }

  if (npmCliPath) {
    execFileSync(process.execPath, [npmCliPath, ...npmArgs], execOptions)
    return
  }

  if (process.platform === 'win32') {
    execFileSync('cmd.exe', ['/d', '/s', '/c', 'npm', ...npmArgs], execOptions)
    return
  }

  execFileSync('npm', npmArgs, execOptions)
}

export function ensureRuntimeDeps(projectRoot) {
  if (process.env.SHIXU_SKIP_AUTO_DEPS === '1') {
    return
  }

  const reason = findMissingOrMismatchedDeps(projectRoot)
  if (!reason) {
    return
  }

  const target = `${process.platform}-${process.arch}`
  console.log(`[shixu-app] ${reason}，正在为 ${target} 自动安装依赖...`)

  try {
    runNpmInstall(projectRoot)
  } catch (error) {
    const manualCmd = `npm ci --include=optional --cpu=${process.arch} --os=${process.platform}`
    const platformHint =
      process.platform === 'win32'
        ? '若提示文件被占用，请关闭占用进程或删除 node_modules 后重新运行。'
        : '若之前使用过 sudo 安装导致权限不足，请先在项目目录执行一次 `sudo rm -rf node_modules` 后再重新运行。'
    throw new Error(
      `[shixu-app] 自动安装 ${target} 依赖失败。${platformHint}也可手动执行：${manualCmd}`,
      { cause: error }
    )
  }

  const remainingIssue = findMissingOrMismatchedDeps(projectRoot)
  if (remainingIssue) {
    throw new Error(`[shixu-app] 自动安装完成后依赖仍不完整：${remainingIssue}`)
  }

  console.log(`[shixu-app] ${target} 依赖已就绪。`)
}
