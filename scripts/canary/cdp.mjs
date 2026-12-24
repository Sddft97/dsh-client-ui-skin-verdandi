/**
 * Zero-dependency cross-platform headless Chromium controller over CDP.
 *
 * Uses Node 24's built-in global `WebSocket` and `fetch`, so the canary harness
 * requires no browser-automation packages in `devDependencies`.
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function commandExists(name) {
  const tool = process.platform === 'win32' ? 'where' : 'which'
  const res = spawnSync(tool, [name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  if (res.status !== 0 || !res.stdout) return null
  const first = res.stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean)
  return first && existsSync(first) ? first : null
}

function findPlaywrightChromium() {
  const roots = process.platform === 'win32'
    ? [join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'ms-playwright')]
    : [
        join(homedir(), '.cache', 'ms-playwright'),
        join(homedir(), 'Library', 'Caches', 'ms-playwright'),
      ]

  for (const root of roots) {
    if (!existsSync(root)) continue
    let dirs
    try {
      dirs = readdirSync(root)
        .filter((name) => /^chromium-\d+$/.test(name))
        .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
    } catch {
      continue
    }
    for (const dir of dirs) {
      const candidates = process.platform === 'win32'
        ? [join(root, dir, 'chrome-win64', 'chrome.exe'), join(root, dir, 'chrome-win', 'chrome.exe')]
        : process.platform === 'darwin'
          ? [
              join(root, dir, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'),
              join(root, dir, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
            ]
          : [
              join(root, dir, 'chrome-linux64', 'chrome'),
              join(root, dir, 'chrome-linux', 'chrome'),
            ]
      const found = candidates.find((p) => existsSync(p))
      if (found) return found
    }
  }
  return null
}

/**
 * Locate a Chromium-based browser executable on Windows, Linux, or macOS.
 */
export function findChromiumExecutable() {
  const explicit = process.env.CANARY_CHROME || process.env.CHROME_PATH
  if (explicit && existsSync(explicit)) return explicit

  const pw = findPlaywrightChromium()
  if (pw) return pw

  if (process.platform === 'win32') {
    const candidates = [
      join(process.env.PROGRAMFILES ?? 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(process.env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(process.env.LOCALAPPDATA ?? '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(process.env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      join(process.env.PROGRAMFILES ?? 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ]
    const hit = candidates.find((p) => p && existsSync(p))
    if (hit) return hit
  } else if (process.platform === 'darwin') {
    const candidates = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ]
    const hit = candidates.find((p) => existsSync(p))
    if (hit) return hit
  } else {
    for (const bin of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
      const hit = commandExists(bin)
      if (hit) return hit
    }
  }

  throw new Error(
    'No Chromium/Chrome executable found. Set CANARY_CHROME or install Playwright Chromium (`npx playwright install chromium`).',
  )
}

async function allocatePort() {
  return await new Promise((resolve, reject) => {
    const srv = createServer()
    srv.unref()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      srv.close(() => resolve(port))
    })
  })
}

async function waitForPageTarget(port, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`)
      if (res.ok) {
        const targets = await res.json()
        const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
        if (page) return page
      }
    } catch {
      // Browser not listening yet.
    }
    await sleep(200)
  }
  throw new Error(`Chromium did not expose a CDP page target on port ${port} within ${timeoutMs}ms`)
}

export async function launchHeadlessBrowser({ width = 1600, height = 1000 } = {}) {
  const executablePath = findChromiumExecutable()
  const port = await allocatePort()
  const profileDir = join(tmpdir(), `verdandi-canary-chrome-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`)
  mkdirSync(profileDir, { recursive: true })

  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    `--window-size=${width},${height}`,
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${port}`,
    ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
    'about:blank',
  ]

  const child = spawn(executablePath, args, { stdio: 'ignore' })
  let ws = null

  const close = async () => {
    try {
      ws?.close()
    } catch {
      // ignore
    }
    try {
      if (child.pid && !child.killed) {
        if (process.platform === 'win32') {
          spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
        } else {
          child.kill('SIGKILL')
        }
      }
    } catch {
      // ignore
    }
    await sleep(150)
    try {
      rmSync(profileDir, { recursive: true, force: true })
    } catch {
      // ignore
    }
  }

  try {
    const page = await waitForPageTarget(port)
    ws = new WebSocket(page.webSocketDebuggerUrl)

    await new Promise((resolve, reject) => {
      const onOpen = () => {
        ws.removeEventListener('error', onError)
        resolve()
      }
      const onError = (err) => {
        ws.removeEventListener('open', onOpen)
        reject(new Error(`CDP WebSocket error: ${err?.message ?? 'connection failed'}`))
      }
      ws.addEventListener('open', onOpen, { once: true })
      ws.addEventListener('error', onError, { once: true })
    })

    let nextId = 1
    const pending = new Map()
    const events = []
    const consoleEntries = []

    ws.addEventListener('message', (event) => {
      const raw = typeof event.data === 'string' ? event.data : Buffer.from(event.data).toString('utf8')
      const msg = JSON.parse(raw)
      if (msg.id !== undefined) {
        const entry = pending.get(msg.id)
        if (entry) {
          pending.delete(msg.id)
          if (msg.error) entry.reject(new Error(`${entry.method}: ${msg.error.message}`))
          else entry.resolve(msg.result)
        }
        return
      }
      events.push(msg.method)
      if (msg.method === 'Runtime.consoleAPICalled') {
        const text = (msg.params?.args ?? []).map((arg) => arg.value ?? arg.description ?? '').join(' ')
        if (
          msg.params.type === 'error'
          || msg.params.type === 'warning'
          || /verdandi|skin|theme/i.test(text)
        ) {
          consoleEntries.push({
            level: msg.params.type,
            text: text.slice(0, 400),
          })
        }
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const details = msg.params?.exceptionDetails
        consoleEntries.push({
          level: 'exception',
          text: String(details?.exception?.description ?? details?.text ?? 'Uncaught exception').slice(0, 500),
        })
      }
    })

    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = nextId++
        pending.set(id, { resolve, reject, method })
        ws.send(JSON.stringify({ id, method, params }))
      })

    const evaluate = async (expression) => {
      const res = await send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
      })
      if (res.exceptionDetails) {
        const msg = res.exceptionDetails.exception?.description ?? res.exceptionDetails.text ?? 'evaluate failed'
        throw new Error(`CDP evaluate failed: ${msg}`)
      }
      return res.result?.value
    }

    const setViewport = async (w, h) => {
      await send('Emulation.setDeviceMetricsOverride', {
        width: w,
        height: h,
        deviceScaleFactor: 1,
        mobile: false,
      })
    }

    const setColorScheme = async (scheme) => {
      await send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: scheme }],
      })
    }

    const navigate = async (url, settleMs = 3500) => {
      events.length = 0
      await send('Page.navigate', { url })
      const deadline = Date.now() + 25000
      while (Date.now() < deadline && !events.includes('Page.loadEventFired')) {
        await sleep(100)
      }
      await sleep(settleMs)
    }

    const clickPoint = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
      await sleep(80)
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
      await sleep(40)
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
    }

    const pressKey = async (key, code = key) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code })
      await sleep(30)
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code })
    }

    const waitFor = async (expression, timeoutMs = 15000, intervalMs = 250) => {
      const deadline = Date.now() + timeoutMs
      while (Date.now() < deadline) {
        const value = await evaluate(expression)
        if (value) return value
        await sleep(intervalMs)
      }
      return null
    }

    const screenshot = async () => {
      const res = await send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: false,
      })
      return Buffer.from(res.data, 'base64')
    }

    await send('Page.enable')
    await send('Runtime.enable')
    await setViewport(width, height)

    return {
      executablePath,
      consoleEntries,
      send,
      evaluate,
      setViewport,
      setColorScheme,
      navigate,
      clickPoint,
      pressKey,
      waitFor,
      screenshot,
      sleep,
      close,
    }
  } catch (error) {
    await close()
    throw error
  }
}
