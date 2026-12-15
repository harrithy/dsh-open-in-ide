/**
 * Host half of the `open-in-ide` bundle.
 *
 * Two routes:
 * - `GET /open-in-ide/editors` scans this host for the supported IDEs and
 *   reports which ones it can launch; the Settings → General row lists only
 *   those.
 * - `POST /open-in-ide/open` receives `{ sessionId, path, line, column,
 *   editor }`, resolves the path in the Session's workspace, then launches the
 *   selected editor at the referenced line. A directory is opened as a workspace
 *   folder instead.
 *
 * Two editor families are supported, each with its own launcher contract:
 * - VS Code family (VS Code, VS Code Insiders, Cursor, Windsurf):
 *   `--goto <path>:<line>:<column>`
 * - JetBrains family (IntelliJ IDEA, PyCharm, WebStorm, GoLand, CLion, PhpStorm,
 *   Rider, RubyMine, DataGrip, RustRover): `--line <line> <path>`
 *
 * Security: both routes are fenced before they run. DSH 0.2.2-rc.2 and older
 * expose `connection.requestRejection` for the Host/Origin and browser
 * authentication check; newer DSH releases removed it and moved admission to
 * `webServer.register({ auth: 'required' })`. Both paths verify this host may
 * launch an editor for the caller, and the open route validates its body at the
 * wire. Launching only ever uses an executable this host resolved: the browser
 * names an editor id from a fixed set, never a command line.
 */
import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Absolute route path; the browser half fetches its document-relative form. */
const ROUTE_PATH = '/open-in-ide/open'
/** GET route path serving the IDEs detected on this host. */
const EDITORS_PATH = '/open-in-ide/editors'
/** GET/POST route path of the self-updater. */
const UPDATE_PATH = '/open-in-ide/update'
/** Directory this plugin was loaded from (a linked checkout or an installed copy). */
const PLUGIN_DIRECTORY = dirname(fileURLToPath(import.meta.url))
/** Repository the self-updater is allowed to pull from. */
const DEFAULT_UPDATE_REPOSITORY = 'https://github.com/harrithy/dsh-open-in-ide.git'
/** Registry queried for the latest published version of a managed install. */
const DEFAULT_UPDATE_REGISTRY = 'https://registry.npmjs.org'
/** How long one registry answer is reused, in milliseconds. */
const REGISTRY_CACHE_MS = 10 * 60 * 1000
/** How long a failed registry lookup is reused before a retry. */
const REGISTRY_FAILURE_CACHE_MS = 60 * 1000
/** Timeout of one registry request, in milliseconds. */
const REGISTRY_TIMEOUT_MS = 5000
/** Editor used when neither the request nor the row config names one. */
const DEFAULT_EDITOR = 'vscode'

/** Launcher contract of one editor family. */
const KIND_VSCODE = 'vscode'
const KIND_JETBRAINS = 'jetbrains'

/** VS Code family ids, in preference order. */
const VSCODE_EDITOR_ORDER = ['vscode', 'vscode-insiders', 'cursor', 'windsurf']

/**
 * JetBrains products this plugin can launch, in preference order.
 * `winFolders` match the versioned install-directory names under
 * `%ProgramFiles%\JetBrains`; `toolbox` prefixes match JetBrains Toolbox app
 * directories and launcher scripts; `macApps` are the `.app` bundle names;
 * `linuxPaths` are guessed launcher scripts (PATH names are always appended).
 */
const JETBRAINS_PRODUCTS = [
  {
    id: 'idea',
    label: 'IntelliJ IDEA',
    cli: 'idea',
    winExe: 'idea64.exe',
    winFolders: ['IntelliJ IDEA'],
    toolbox: ['idea-u', 'idea-c', 'intellij idea'],
    macApps: ['IntelliJ IDEA', 'IntelliJ IDEA CE'],
    linuxPaths: ['/opt/idea/bin/idea.sh', '/usr/bin/idea', '/snap/bin/intellij-idea-ultimate'],
  },
  {
    id: 'pycharm',
    label: 'PyCharm',
    cli: 'pycharm',
    winExe: 'pycharm64.exe',
    winFolders: ['PyCharm'],
    toolbox: ['pycharm', 'py', 'pc'],
    macApps: ['PyCharm', 'PyCharm CE'],
    linuxPaths: ['/opt/pycharm/bin/pycharm.sh', '/usr/bin/pycharm'],
  },
  {
    id: 'webstorm',
    label: 'WebStorm',
    cli: 'webstorm',
    winExe: 'webstorm64.exe',
    winFolders: ['WebStorm'],
    toolbox: ['webstorm', 'ws'],
    macApps: ['WebStorm'],
    linuxPaths: ['/opt/webstorm/bin/webstorm.sh', '/usr/bin/webstorm'],
  },
  {
    id: 'goland',
    label: 'GoLand',
    cli: 'goland',
    winExe: 'goland64.exe',
    winFolders: ['GoLand'],
    toolbox: ['goland', 'go'],
    macApps: ['GoLand'],
    linuxPaths: ['/opt/goland/bin/goland.sh', '/usr/bin/goland'],
  },
  {
    id: 'clion',
    label: 'CLion',
    cli: 'clion',
    winExe: 'clion64.exe',
    winFolders: ['CLion'],
    toolbox: ['clion', 'cl'],
    macApps: ['CLion'],
    linuxPaths: ['/opt/clion/bin/clion.sh', '/usr/bin/clion'],
  },
  {
    id: 'phpstorm',
    label: 'PhpStorm',
    cli: 'phpstorm',
    winExe: 'phpstorm64.exe',
    winFolders: ['PhpStorm'],
    toolbox: ['phpstorm', 'ps'],
    macApps: ['PhpStorm'],
    linuxPaths: ['/opt/phpstorm/bin/phpstorm.sh', '/usr/bin/phpstorm'],
  },
  {
    id: 'rider',
    label: 'Rider',
    cli: 'rider',
    winExe: 'rider64.exe',
    winFolders: ['Rider'],
    toolbox: ['rider', 'rd'],
    macApps: ['Rider'],
    linuxPaths: ['/opt/rider/bin/rider.sh', '/usr/bin/rider'],
  },
  {
    id: 'rubymine',
    label: 'RubyMine',
    cli: 'rubymine',
    winExe: 'rubymine64.exe',
    winFolders: ['RubyMine'],
    toolbox: ['rubymine', 'rm'],
    macApps: ['RubyMine'],
    linuxPaths: ['/opt/rubymine/bin/rubymine.sh', '/usr/bin/rubymine'],
  },
  {
    id: 'datagrip',
    label: 'DataGrip',
    cli: 'datagrip',
    winExe: 'datagrip64.exe',
    winFolders: ['DataGrip'],
    toolbox: ['datagrip', 'dg'],
    macApps: ['DataGrip'],
    linuxPaths: ['/opt/datagrip/bin/datagrip.sh', '/usr/bin/datagrip'],
  },
  {
    id: 'rustrover',
    label: 'RustRover',
    cli: 'rustrover',
    winExe: 'rustrover64.exe',
    winFolders: ['RustRover'],
    toolbox: ['rustrover', 'rr'],
    macApps: ['RustRover'],
    linuxPaths: ['/opt/rustrover/bin/rustrover.sh', '/usr/bin/rustrover'],
  },
]

/** JetBrains ids, in preference order. */
const JETBRAINS_IDS = JETBRAINS_PRODUCTS.map((product) => product.id)
/** Every editors id this plugin can launch, in preference order. */
const EDITOR_ORDER = [...VSCODE_EDITOR_ORDER, ...JETBRAINS_IDS]
const EDITOR_IDS = new Set(EDITOR_ORDER)

/** Windows process names per VS Code-family id, used to raise the IDE window. */
const EDITOR_WINDOW_PROCESSES = {
  vscode: ['Code.exe'],
  'vscode-insiders': ['Code - Insiders.exe'],
  cursor: ['Cursor.exe'],
  windsurf: ['Windsurf.exe'],
}
/** macOS application names used by `osascript … activate`. */
const EDITOR_MAC_APPS = {
  vscode: 'Visual Studio Code',
  'vscode-insiders': 'Visual Studio Code - Insiders',
  cursor: 'Cursor',
  windsurf: 'Windsurf',
}
/** Where the Windows focus helper script lives between clicks. */
const FOCUS_SCRIPT_PATH = join(tmpdir(), 'dsh-open-in-ide-focus.ps1')

/**
 * Files and directories that mark a project root while walking up from a file.
 * `.git`/`.hg` win over the rest, so a repository root is preferred over a
 * nested package manifest.
 */
const DEFAULT_PROJECT_MARKERS = [
  '.git',
  '.hg',
  'package.json',
  'pyproject.toml',
  'Cargo.toml',
  'go.mod',
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
  'composer.json',
  'Gemfile',
  'mix.exs',
  'pubspec.yaml',
  'CMakeLists.txt',
]

/** Request bodies are tiny JSON objects; anything larger is hostile. */
const MAX_BODY_BYTES = 64 * 1024
/** Longest path accepted from the browser. */
const MAX_PATH_LENGTH = 4096
/** Largest line/column number accepted; the editor rejects absurd targets too. */
const MAX_POSITION = 10_000_000
/** Environment names never handed to a launched editor. */
const SENSITIVE_ENV = /(?:KEY|SECRET|TOKEN|PASSWORD|PASSWD|CREDENTIAL|AUTH|SESSION_ID)/i

/** Services this plugin needs; activating without one would leave it half-wired. */
export const inject = ['webServer', 'connection', 'subprocess', 'fs', 'sessions']

/** One explicit failure carrying the HTTP status the route should answer. */
class RouteError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** Read the raw row config defensively: the plugin ships no Config schema. */
function normalizeConfig(input) {
  const value = typeof input === 'object' && input !== null ? input : {}
  const extraArgs = Array.isArray(value.extraArgs)
    ? value.extraArgs.filter((entry) => typeof entry === 'string')
    : []
  const watch = Number(value.launchWatchMs)
  const focusDelay = Number(value.focusDelayMs)
  const editor = typeof value.editor === 'string' ? value.editor.trim() : ''
  const markers = Array.isArray(value.projectMarkers)
    ? value.projectMarkers.filter((entry) => typeof entry === 'string' && entry !== '' && !/[\\/]/u.test(entry))
    : []
  const updateDirectory = typeof value.updateDirectory === 'string' ? value.updateDirectory.trim() : ''
  const updateRepository = typeof value.updateRepository === 'string' ? value.updateRepository.trim() : ''
  const updateRegistry = typeof value.updateRegistry === 'string' ? value.updateRegistry.trim() : ''
  return {
    command: typeof value.command === 'string' ? value.command.trim() : '',
    commandKind: value.commandKind === KIND_JETBRAINS ? KIND_JETBRAINS : KIND_VSCODE,
    editor: EDITOR_IDS.has(editor) ? editor : DEFAULT_EDITOR,
    extraArgs,
    focusDelayMs: Number.isFinite(focusDelay) ? Math.max(0, Math.min(5000, Math.trunc(focusDelay))) : 0,
    focusWindow: value.focusWindow !== false,
    openProjectFolder: value.openProjectFolder !== false,
    projectMarkers: markers.length > 0 ? markers : DEFAULT_PROJECT_MARKERS,
    reuseWindow: value.reuseWindow === true,
    updateCheck: value.updateCheck !== false,
    updateDirectory,
    updateRegistry: updateRegistry !== '' ? updateRegistry : DEFAULT_UPDATE_REGISTRY,
    updateRepository: updateRepository !== '' ? updateRepository : DEFAULT_UPDATE_REPOSITORY,
    launchWatchMs: Number.isFinite(watch) ? Math.max(250, Math.min(60_000, Math.trunc(watch))) : 2000,
  }
}

/** POSIX absolute path or Windows drive/UNC path. */
function isAbsolutePath(value) {
  return value.startsWith('/') || /^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\')
}

/**
 * Models often write Windows file links as URL-style absolute paths, for
 * example `/D:/repo/src/app.ts#L42`. The leading slash belongs to the URL, not
 * to the filesystem path: dropping it keeps `D:/...` a drive path instead of a
 * POSIX-root path that happens to contain a colon.
 */
function normalizeRequestPath(value) {
  return /^\/[A-Za-z]:[\\/]/.test(value) ? value.slice(1) : value
}

/** JSON response helper (live facts; never cached). */
function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

/** Collect a bounded request body as UTF-8 text; null past the ceiling. */
async function readBoundedBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.byteLength
    if (size > MAX_BODY_BYTES) {
      req.resume()
      return null
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size).toString('utf8')
}

/** Validate one open request body at the wire. */
function parseBody(text) {
  let body
  try {
    body = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof body !== 'object' || body === null) return null
  const { sessionId, path, cwd, line, column, editor } = body
  if (typeof path !== 'string') return null
  const trimmed = normalizeRequestPath(path.trim())
  if (trimmed === '' || trimmed.length > MAX_PATH_LENGTH) return null
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null
  const normalizedCwd = typeof cwd === 'string' ? normalizeRequestPath(cwd) : ''
  const position = (value) => {
    if (value === undefined || value === null) return undefined
    if (!Number.isInteger(value) || value < 1 || value > MAX_POSITION) return null
    return value
  }
  const parsedLine = position(line)
  const parsedColumn = position(column)
  if (parsedLine === null || parsedColumn === null) return null
  return {
    sessionId: typeof sessionId === 'string' && sessionId !== '' ? sessionId : null,
    path: trimmed,
    cwd: normalizedCwd !== '' && normalizedCwd.length <= MAX_PATH_LENGTH ? normalizedCwd : null,
    line: parsedLine,
    column: parsedColumn,
    editor: typeof editor === 'string' && EDITOR_IDS.has(editor) ? editor : null,
  }
}

/** 为批处理转发参数保留引号，以及引号前和参数末尾的反斜杠。 */
function quoteCmdArg(value) {
  return '"' + String(value).replace(/(\\*)"/g, '$1$1""').replace(/\\+$/g, '$&$&') + '"'
}

/**
 * 通过子进程环境传入已引用的参数，避免路径中的 %变量名% 被 CMD 再次展开。
 * 关闭延迟展开以保留感叹号；外层引号供 /s 剥离，内层引号保留参数边界。
 */
function buildCmdLaunch(command, args, environment) {
  const env = { ...environment }
  const references = [command, ...args].map((value, index) => {
    const name = `DSH_OPEN_IDE_ARG_${index}`
    env[name] = quoteCmdArg(value)
    return `%${name}%`
  })
  return {
    args: ['/d', '/v:off', '/s', '/c', '"' + references.join(' ') + '"'],
    env,
  }
}

/** Child environment: inherit the caller's, minus credential-looking names. */
function childEnvironment() {
  const env = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue
    if (key === 'ELECTRON_RUN_AS_NODE') continue
    if (SENSITIVE_ENV.test(key)) continue
    env[key] = value
  }
  return env
}

/**
 * Launch the editor detached from this process: no stdio pipe, outliving dsh.
 * Launch success is decoupled from process lifetime — a launcher still running
 * when the watch window closes counts as launched; a spawn error or a nonzero
 * exit inside the window is a failure.
 * @returns a promise resolving once the launch is counted successful.
 */
function launchEditor(command, args, options) {
  return new Promise((resolvePromise, reject) => {
    const windowsScript = process.platform === 'win32' && /\.(?:cmd|bat)$/i.test(command)
    const spawnOptions = {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: childEnvironment(),
      ...options.cwd === undefined ? {} : { cwd: options.cwd },
    }
    let child
    try {
      const cmdLaunch = windowsScript ? buildCmdLaunch(command, args, spawnOptions.env) : undefined
      child = windowsScript
        ? spawn(process.env.ComSpec ?? 'cmd.exe', cmdLaunch.args, {
          ...spawnOptions,
          env: cmdLaunch.env,
          windowsVerbatimArguments: true,
        })
        : spawn(command, args, spawnOptions)
    } catch (error) {
      reject(error)
      return
    }
    let settled = false
    const settle = (finish, value) => {
      if (settled) return
      settled = true
      clearTimeout(watch)
      child.unref()
      finish(value)
    }
    const watch = setTimeout(() => settle(resolvePromise), options.watchMs)
    child.on('error', (error) => settle(reject, error))
    child.on('exit', (code, signal) => {
      if (code === 0) settle(resolvePromise)
      else settle(reject, new Error(`editor launcher exited with code ${String(code)}, signal ${String(signal)}`))
    })
  })
}

/**
 * Windows helper that raises the editor window. Windows denies foreground
 * changes to processes without foreground rights (a background host launching
 * the editor CLI), so the script restores a minimized window, retries with a
 * synthetic ALT press to unlock the foreground lock, and finally falls back to
 * `SwitchToThisWindow`. It prints one JSON line.
 */
const FOCUS_SCRIPT = String.raw`param(
  [string]$ProcessNameList = '',
  [string]$TitleHintList = ''
)

$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class DshWindowFocus
{
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowTextLength(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

    [DllImport("user32.dll")]
    public static extern bool SwitchToThisWindow(IntPtr hWnd, bool fAltTab);

    public static List<IntPtr> Handles(IntPtr ignored)
    {
        var list = new List<IntPtr>();
        EnumWindows((hWnd, lParam) => { list.Add(hWnd); return true; }, IntPtr.Zero);
        return list;
    }

    public static string TitleOf(IntPtr hWnd)
    {
        int length = GetWindowTextLength(hWnd);
        if (length <= 0) return string.Empty;
        var buffer = new StringBuilder(length + 1);
        GetWindowText(hWnd, buffer, buffer.Capacity);
        return buffer.ToString();
    }

    public static uint ProcessOf(IntPtr hWnd)
    {
        uint pid;
        GetWindowThreadProcessId(hWnd, out pid);
        return pid;
    }

    public static bool Focus(IntPtr hWnd)
    {
        if (IsIconic(hWnd)) ShowWindow(hWnd, 9);
        SetForegroundWindow(hWnd);
        if (GetForegroundWindow() == hWnd) return true;
        keybd_event(0x12, 0, 0, UIntPtr.Zero);
        keybd_event(0x12, 0, 2, UIntPtr.Zero);
        SetForegroundWindow(hWnd);
        if (GetForegroundWindow() == hWnd) return true;
        SwitchToThisWindow(hWnd, true);
        return GetForegroundWindow() == hWnd;
    }
}
'@

$names = @{}
foreach ($name in ($ProcessNameList -split ';')) {
  $trimmed = $name.Trim()
  if ($trimmed -eq '') { continue }
  $base = [System.IO.Path]::GetFileNameWithoutExtension($trimmed)
  Get-Process -Name $base -ErrorAction SilentlyContinue | ForEach-Object { $names[[int]$_.Id] = $true }
}

$candidates = New-Object System.Collections.ArrayList
foreach ($handle in [DshWindowFocus]::Handles([IntPtr]::Zero)) {
  if (-not [DshWindowFocus]::IsWindowVisible($handle)) { continue }
  $processId = [DshWindowFocus]::ProcessOf($handle)
  if (-not $names.ContainsKey([int]$processId)) { continue }
  $title = [DshWindowFocus]::TitleOf($handle)
  if ([string]::IsNullOrWhiteSpace($title)) { continue }
  [void]$candidates.Add([pscustomobject]@{ Handle = $handle; Title = $title; ProcessId = [int]$processId })
}

if ($candidates.Count -eq 0) {
  Write-Output '{"found":false,"focused":false,"reason":"no-window"}'
  exit 0
}

$hints = @()
foreach ($hint in ($TitleHintList -split '\|')) {
  $trimmed = $hint.Trim()
  if ($trimmed -ne '') { $hints += $trimmed.ToLowerInvariant() }
}

$target = $null
$bestScore = 0
foreach ($candidate in $candidates) {
  $title = $candidate.Title.ToLowerInvariant()
  $score = 0
  foreach ($hint in $hints) { if ($title.Contains($hint)) { $score += 1 } }
  if ($score -gt $bestScore) { $bestScore = $score; $target = $candidate }
}
if ($null -eq $target) { $target = $candidates | Select-Object -First 1 }

$focused = [DshWindowFocus]::Focus($target.Handle)
[pscustomobject]@{
  found = $true
  focused = [bool]$focused
  candidates = $candidates.Count
  score = $bestScore
} | ConvertTo-Json -Compress
`

/** Resolve after `ms` milliseconds. */
function delay(ms) {
  return new Promise((resolvePromise) => {
    setTimeout(resolvePromise, ms)
  })
}

/** Run one short helper command, capturing stdout; resolves with exit status. */
function runHelper(command, args, timeoutMs) {
  return new Promise((resolvePromise) => {
    let child
    try {
      child = spawn(command, args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
        env: childEnvironment(),
      })
    } catch {
      resolvePromise({ status: null, stdout: '' })
      return
    }
    let stdout = ''
    let settled = false
    const finish = (status) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolvePromise({ status, stdout })
    }
    const timer = setTimeout(() => {
      try {
        child.kill()
      } catch {
        /* already gone */
      }
      finish(null)
    }, timeoutMs)
    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (chunk) => {
      stdout += chunk
    })
    child.on('error', () => finish(null))
    child.on('exit', (code) => finish(code))
  })
}

/** Write the focus helper script once and keep it current. */
function ensureFocusScript() {
  try {
    let current
    try {
      current = readFileSync(FOCUS_SCRIPT_PATH, 'utf8')
    } catch {
      current = undefined
    }
    if (current !== FOCUS_SCRIPT) writeFileSync(FOCUS_SCRIPT_PATH, FOCUS_SCRIPT, 'utf8')
    return true
  } catch {
    return false
  }
}

/**
 * Windows focus helper source. Starting `powershell.exe` and compiling this
 * class through `Add-Type` on every click costs several hundred milliseconds,
 * so the same code is compiled once (by the .NET Framework compiler Windows
 * ships) into a console exe that polls for the editor window and raises it as
 * soon as it appears. The PowerShell script above stays the fallback when no
 * compiler is available. This source is ASCII-only so csc reads it under any
 * console code page.
 */
const FOCUS_HELPER_SOURCE = String.raw`using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class DshWindowFocus
{
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]
    public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
    [DllImport("user32.dll")]
    public static extern bool SwitchToThisWindow(IntPtr hWnd, bool fAltTab);

    public static List<IntPtr> Handles()
    {
        List<IntPtr> list = new List<IntPtr>();
        EnumWindows(delegate(IntPtr hWnd, IntPtr lParam) { list.Add(hWnd); return true; }, IntPtr.Zero);
        return list;
    }

    public static string TitleOf(IntPtr hWnd)
    {
        int length = GetWindowTextLength(hWnd);
        if (length <= 0) return string.Empty;
        StringBuilder buffer = new StringBuilder(length + 1);
        GetWindowText(hWnd, buffer, buffer.Capacity);
        return buffer.ToString();
    }

    public static uint ProcessOf(IntPtr hWnd)
    {
        uint pid;
        GetWindowThreadProcessId(hWnd, out pid);
        return pid;
    }

    public static bool Focus(IntPtr hWnd)
    {
        if (IsIconic(hWnd)) ShowWindow(hWnd, 9);
        SetForegroundWindow(hWnd);
        if (GetForegroundWindow() == hWnd) return true;
        keybd_event(0x12, 0, 0, UIntPtr.Zero);
        keybd_event(0x12, 0, 2, UIntPtr.Zero);
        SetForegroundWindow(hWnd);
        if (GetForegroundWindow() == hWnd) return true;
        SwitchToThisWindow(hWnd, true);
        return GetForegroundWindow() == hWnd;
    }

    static string Arg(string[] args, string name, string fallback)
    {
        for (int index = 0; index < args.Length - 1; index++)
            if (args[index] == name) return args[index + 1];
        return fallback;
    }

    static string StripExtension(string value)
    {
        int index = value.LastIndexOf('.');
        return index <= 0 ? value : value.Substring(0, index);
    }

    public static int Main(string[] args)
    {
        string[] processNames = Arg(args, "-ProcessNameList", "").Split(';');
        List<string> hints = new List<string>();
        foreach (string hint in Arg(args, "-TitleHintList", "").Split('|'))
            if (hint.Trim().Length > 0) hints.Add(hint.Trim().ToLowerInvariant());
        int delayMs = 0;
        int pollMs = 80;
        int timeoutMs = 3000;
        Int32.TryParse(Arg(args, "-DelayMs", "0"), out delayMs);
        Int32.TryParse(Arg(args, "-PollMs", "80"), out pollMs);
        Int32.TryParse(Arg(args, "-TimeoutMs", "3000"), out timeoutMs);
        if (pollMs < 20) pollMs = 20;

        if (delayMs > 0) Thread.Sleep(delayMs);

        bool sawProcess = false;
        Stopwatch clock = Stopwatch.StartNew();
        while (true)
        {
            // Refresh process IDs on every poll, including a cold editor start.
            HashSet<int> known = new HashSet<int>();
            for (int index = 0; index < processNames.Length; index++)
            {
                string name = StripExtension(processNames[index].Trim());
                if (name.Length == 0) continue;
                try
                {
                    foreach (Process process in Process.GetProcessesByName(name))
                        using (process) known.Add(process.Id);
                }
                catch
                {
                }
            }
            if (known.Count > 0) sawProcess = true;
            bool found = false;
            int score = 0;
            int candidates = 0;
            IntPtr first = IntPtr.Zero;
            IntPtr best = IntPtr.Zero;
            foreach (IntPtr handle in Handles())
            {
                if (!IsWindowVisible(handle)) continue;
                uint pid = ProcessOf(handle);
                if (!known.Contains((int)pid)) continue;
                string title = TitleOf(handle);
                if (title == null || title.Trim().Length == 0) continue;
                candidates++;
                found = true;
                if (first == IntPtr.Zero) first = handle;
                string lower = title.ToLowerInvariant();
                int current = 0;
                for (int hint = 0; hint < hints.Count; hint++)
                    if (lower.Contains(hints[hint])) current++;
                if (current > score)
                {
                    score = current;
                    best = handle;
                }
            }
            if (found && (score > 0 || clock.ElapsedMilliseconds >= timeoutMs))
            {
                if (best == IntPtr.Zero) best = first;
                bool focused = Focus(best);
                Console.WriteLine("{\"found\":true,\"focused\":" + (focused ? "true" : "false") + ",\"candidates\":" + candidates + ",\"score\":" + score + "}");
                return 0;
            }
            if (clock.ElapsedMilliseconds >= timeoutMs) break;
            Thread.Sleep(pollMs);
        }
        Console.WriteLine("{\"found\":false,\"focused\":false,\"reason\":\"" + (sawProcess ? "no-window" : "no-process") + "\"}");
        return 0;
    }
}
`

/** Compiled helper, its source file, and the source stamp that versions it. */
const FOCUS_HELPER_PATH = join(tmpdir(), 'dsh-open-in-ide-focus.exe')
const FOCUS_HELPER_SOURCE_PATH = join(tmpdir(), 'dsh-open-in-ide-focus.cs')
const FOCUS_HELPER_STAMP_PATH = join(tmpdir(), 'dsh-open-in-ide-focus.stamp')
/** How long the compiled helper keeps looking for the editor window. */
const FOCUS_WINDOW_TIMEOUT_MS = 3000
/** How often the compiled helper re-enumerates windows while it waits. */
const FOCUS_WINDOW_POLL_MS = 80

/**
 * Stable stamp of the helper source (djb2 over UTF-16 units): a plugin update
 * that changes the source rebuilds the exe instead of reusing a stale one.
 */
function focusHelperStamp() {
  let hash = 5381
  for (let index = 0; index < FOCUS_HELPER_SOURCE.length; index += 1) {
    hash = ((hash * 33) ^ FOCUS_HELPER_SOURCE.charCodeAt(index)) >>> 0
  }
  return hash.toString(16)
}
const FOCUS_HELPER_STAMP = focusHelperStamp()

/** Path of the current compiled helper, or undefined when it must be rebuilt. */
function ensureFocusHelper() {
  try {
    if (!existsSync(FOCUS_HELPER_PATH)) return undefined
    return readFileSync(FOCUS_HELPER_STAMP_PATH, 'utf8').trim() === FOCUS_HELPER_STAMP
      ? FOCUS_HELPER_PATH
      : undefined
  } catch {
    return undefined
  }
}

/** The .NET Framework C# compiler that ships with Windows, when present. */
function findCSharpCompiler() {
  const root = process.env.WINDIR ?? process.env.SystemRoot
  if (typeof root !== 'string' || root === '') return undefined
  for (const framework of ['Framework64', 'Framework']) {
    const candidate = join(root, 'Microsoft.NET', framework, 'v4.0.30319', 'csc.exe')
    if (existsSync(candidate)) return candidate
  }
  return undefined
}

let focusHelperBuild

/**
 * Compile the helper once per source version. This runs in the background after
 * the plugin loads; a click that arrives before it finishes still uses the
 * PowerShell fallback, and the next click uses the exe.
 */
function warmFocusHelper() {
  if (focusHelperBuild !== undefined) return focusHelperBuild
  focusHelperBuild = (async () => {
    if (ensureFocusHelper() !== undefined) return true
    const compiler = findCSharpCompiler()
    if (compiler === undefined) return false
    try {
      writeFileSync(FOCUS_HELPER_SOURCE_PATH, FOCUS_HELPER_SOURCE, 'utf8')
      // Compile beside the target and swap it in, so a click never runs a
      // half-written exe while this build is in progress.
      const staged = `${FOCUS_HELPER_PATH}.${process.pid}.staged.exe`
      const compiled = await runHelper(compiler, [
        '/nologo',
        '/target:exe',
        `/out:${staged}`,
        FOCUS_HELPER_SOURCE_PATH,
      ], 20_000)
      if (compiled.status !== 0 || !existsSync(staged)) {
        try {
          unlinkSync(staged)
        } catch {
          /* nothing was written */
        }
        return false
      }
      try {
        renameSync(staged, FOCUS_HELPER_PATH)
      } catch {
        try {
          unlinkSync(staged)
        } catch {
          /* already gone */
        }
        return false
      }
      writeFileSync(FOCUS_HELPER_STAMP_PATH, FOCUS_HELPER_STAMP, 'utf8')
      return true
    } catch {
      return false
    }
  })()
  return focusHelperBuild
}

/** Parse the helper's last JSON line. */
function parseFocusResult(stdout) {
  const lines = String(stdout ?? '').trim().split(/\r?\n/u)
  const line = lines.filter((entry) => entry.trim().startsWith('{')).pop()
  if (line === undefined) return undefined
  try {
    const parsed = JSON.parse(line)
    return parsed !== null && typeof parsed === 'object' ? parsed : undefined
  } catch {
    return undefined
  }
}

/** Process names whose windows belong to the selected editor. */
function windowProcessNames(editor, command) {
  const known = EDITOR_WINDOW_PROCESSES[editor]
  if (known !== undefined) return known
  const product = JETBRAINS_PRODUCTS.find((entry) => entry.id === editor)
  if (product !== undefined) return [product.winExe]
  const base = basename(command).toLowerCase()
  if (base === 'code.cmd' || base === 'code' || base === 'code.exe') return ['Code.exe']
  if (base === 'code-insiders.cmd' || base === 'code-insiders' || base === 'code-insiders.exe') return ['Code - Insiders.exe']
  if (base === 'cursor.cmd' || base === 'cursor' || base === 'cursor.exe') return ['Cursor.exe']
  if (base === 'windsurf.cmd' || base === 'windsurf' || base === 'windsurf.exe') return ['Windsurf.exe']
  return base.endsWith('.exe') ? [basename(command)] : []
}

/** macOS application names for one editor id. */
function editorAppNames(editor) {
  const known = EDITOR_MAC_APPS[editor]
  if (known !== undefined) return [known]
  const product = JETBRAINS_PRODUCTS.find((entry) => entry.id === editor)
  return product === undefined ? [] : product.macApps
}

/** Windows: restore and raise the editor window, matching by title hints. */
async function focusWindowsEditor(editor, command, hints, config) {
  const names = windowProcessNames(editor, command)
  if (names.length === 0) return undefined
  const titleHints = hints.filter((hint) => typeof hint === 'string' && hint !== '').join('|')

  // Fast path: one exe start that polls for the window instead of a
  // PowerShell start plus Add-Type compilation per attempt.
  const helper = ensureFocusHelper()
  if (helper !== undefined) {
    const result = await runHelper(helper, [
      '-ProcessNameList',
      names.join(';'),
      '-TitleHintList',
      titleHints,
      '-DelayMs',
      String(config.focusDelayMs),
      '-PollMs',
      String(FOCUS_WINDOW_POLL_MS),
      '-TimeoutMs',
      String(FOCUS_WINDOW_TIMEOUT_MS),
    ], config.focusDelayMs + FOCUS_WINDOW_TIMEOUT_MS + 3000)
    const seen = parseFocusResult(result.stdout)
    if (seen !== undefined) return seen.focused === true
    // The compiled helper failed at runtime; keep the script path for this click.
  } else {
    void warmFocusHelper()
  }

  if (!ensureFocusScript()) return undefined
  let seen
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await delay(attempt === 0 ? config.focusDelayMs : 700)
    const result = await runHelper('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-WindowStyle',
      'Hidden',
      '-File',
      FOCUS_SCRIPT_PATH,
      '-ProcessNameList',
      names.join(';'),
      '-TitleHintList',
      titleHints,
    ], 6000)
    seen = parseFocusResult(result.stdout)
    if (seen?.focused === true) return true
    if (seen?.found === true && attempt >= 1) break
  }
  return seen?.focused === true
}

/** macOS: ask the application to activate. */
async function focusMacEditor(editor) {
  for (const app of editorAppNames(editor)) {
    const result = await runHelper('osascript', ['-e', `tell application "${app.replace(/"/g, '\\"')}" to activate`], 3000)
    if (result.status === 0) return true
  }
  return undefined
}

/** Linux: best-effort raise through the usual window tools. */
async function focusLinuxEditor(hints) {
  const hint = hints.find((entry) => typeof entry === 'string' && entry !== '')
  if (hint === undefined) return undefined
  const attempts = [
    ['wmctrl', ['-a', hint]],
    ['xdotool', ['search', '--name', hint, 'windowactivate']],
  ]
  for (const [command, args] of attempts) {
    const result = await runHelper(command, args, 2500)
    if (result.status === 0) return true
  }
  return undefined
}

/** Bring the selected editor's window to the foreground after a launch. */
async function focusEditorWindow(editor, command, hints, config) {
  try {
    if (process.platform === 'win32') return await focusWindowsEditor(editor, command, hints, config)
    if (process.platform === 'darwin') return await focusMacEditor(editor)
    return await focusLinuxEditor(hints)
  } catch {
    return undefined
  }
}

/** Compare repository remotes regardless of URL spelling. */
function normalizeRepository(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\\/gu, '/')
    .replace(/\.git$/u, '')
    .replace(/\/+$/u, '')
}

/**
 * Run one git command in `directory`, capturing stdout and stderr.
 * Credential prompts are disabled so an unauthenticated private remote fails
 * fast instead of hanging the request.
 */
function gitCommand(directory, args, timeoutMs) {
  return new Promise((resolvePromise) => {
    let child
    try {
      child = spawn('git', ['-C', directory, ...args], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...childEnvironment(), GIT_TERMINAL_PROMPT: '0' },
      })
    } catch {
      resolvePromise({ code: null, stdout: '', stderr: 'git is not available' })
      return
    }
    let stdout = ''
    let stderr = ''
    let settled = false
    const finish = (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolvePromise({ code, stdout, stderr })
    }
    const timer = setTimeout(() => {
      try {
        child.kill()
      } catch {
        /* already gone */
      }
      finish(null)
    }, timeoutMs)
    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk) => {
      stdout += chunk
    })
    child.stderr?.on('data', (chunk) => {
      stderr += chunk
    })
    child.on('error', () => finish(null))
    child.on('exit', (code) => finish(code))
  })
}

/** Parsed package.json of one directory, or undefined when it is unreadable. */
function readPackageManifest(directory) {
  try {
    const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))
    return typeof manifest === 'object' && manifest !== null ? manifest : undefined
  } catch {
    return undefined
  }
}

/** Version declared by one directory's package.json. */
function readPackageVersion(directory) {
  const manifest = readPackageManifest(directory)
  return typeof manifest?.version === 'string' ? manifest.version : undefined
}

/** Trim a diagnostic for the wire. */
function shortDiagnostic(text) {
  return String(text ?? '').trim().slice(0, 600)
}

/**
 * Split a semantic version into its numeric core and prerelease identifiers;
 * undefined for anything that is not a dotted numeric version.
 */
function parseVersion(value) {
  if (typeof value !== 'string') return undefined
  const cleaned = value.trim().replace(/^v/iu, '').split('+', 1)[0]
  if (cleaned === '') return undefined
  const dash = cleaned.indexOf('-')
  const core = dash === -1 ? cleaned : cleaned.slice(0, dash)
  const prerelease = dash === -1 ? [] : cleaned.slice(dash + 1).split('.')
  const numbers = core.split('.').map((part) => (/^\d+$/u.test(part) ? Number.parseInt(part, 10) : Number.NaN))
  if (numbers.length === 0 || numbers.some((part) => !Number.isSafeInteger(part) || part < 0)) return undefined
  return { numbers, prerelease }
}

/**
 * Compare two semantic versions: a positive number when `left` is newer, a
 * negative one when older, 0 when equal (or when either side is unparseable,
 * so a surprising registry value never claims an update).
 */
function compareVersions(left, right) {
  const a = parseVersion(left)
  const b = parseVersion(right)
  if (a === undefined || b === undefined) return 0
  const length = Math.max(a.numbers.length, b.numbers.length)
  for (let index = 0; index < length; index += 1) {
    const difference = (a.numbers[index] ?? 0) - (b.numbers[index] ?? 0)
    if (difference !== 0) return difference
  }
  const leftPre = a.prerelease
  const rightPre = b.prerelease
  if (leftPre.length === 0 && rightPre.length === 0) return 0
  if (leftPre.length === 0) return 1
  if (rightPre.length === 0) return -1
  const count = Math.max(leftPre.length, rightPre.length)
  for (let index = 0; index < count; index += 1) {
    const leftPart = leftPre[index]
    const rightPart = rightPre[index]
    if (leftPart === undefined) return -1
    if (rightPart === undefined) return 1
    const leftNumber = /^\d+$/u.test(leftPart) ? Number.parseInt(leftPart, 10) : undefined
    const rightNumber = /^\d+$/u.test(rightPart) ? Number.parseInt(rightPart, 10) : undefined
    if (leftNumber !== undefined && rightNumber !== undefined) {
      if (leftNumber !== rightNumber) return leftNumber - rightNumber
      continue
    }
    if (leftNumber !== undefined) return -1
    if (rightNumber !== undefined) return 1
    if (leftPart !== rightPart) return leftPart < rightPart ? -1 : 1
  }
  return 0
}

/** Registry answers by `registry\nname`, so a page-load check costs one request. */
const registryCache = new Map()

/**
 * Latest published version of `name` from the configured npm registry. A
 * failed lookup is cached briefly so a re-rendering row does not hammer the
 * registry; a manual check (`fresh`) bypasses the cache.
 */
async function registryLatest(config, name, fresh) {
  const registry = String(config.updateRegistry).replace(/\/+$/u, '')
  const key = `${registry}\n${name}`
  const cached = registryCache.get(key)
  if (fresh !== true && cached !== undefined) {
    const ttl = cached.ok === true ? REGISTRY_CACHE_MS : REGISTRY_FAILURE_CACHE_MS
    if (Date.now() - cached.at < ttl) return cached
  }
  const encoded = name.split('/').map((part) => encodeURIComponent(part)).join('/')
  const url = `${registry}/${encoded}/latest`
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), REGISTRY_TIMEOUT_MS)
  let result
  try {
    const response = await fetch(url, { headers: { accept: 'application/json' }, signal: abort.signal })
    if (!response.ok) throw new Error(`registry answered HTTP ${response.status}`)
    const payload = await response.json()
    if (typeof payload?.version !== 'string' || payload.version === '') {
      throw new Error('registry response has no version')
    }
    result = { ok: true, at: Date.now(), latest: payload.version, registry }
  } catch (error) {
    result = {
      ok: false,
      at: Date.now(),
      registry,
      detail: shortDiagnostic(error instanceof Error ? error.message : error),
    }
  } finally {
    clearTimeout(timer)
  }
  registryCache.set(key, result)
  return result
}

/**
 * Update status of this plugin. A git checkout is compared with its remote:
 * version, commits behind, and whether a fast-forward update is safe; only the
 * configured repository is trusted, a foreign origin is reported, never pulled.
 * A package-manager install is compared with the configured npm registry, so
 * the row can still announce a newer published version (the Plugin Manager
 * performs that update).
 */
async function updateState(config, options = {}) {
  const directory = config.updateDirectory !== '' ? config.updateDirectory : PLUGIN_DIRECTORY
  const manifest = readPackageManifest(directory)
  const current = typeof manifest?.version === 'string' ? manifest.version : null
  const base = { directory, current }
  if (!existsSync(join(directory, '.git'))) {
    const name = typeof manifest?.name === 'string' ? manifest.name : ''
    if (name === '') return { ...base, mode: 'managed', updateAvailable: false, reason: 'not-a-git-checkout' }
    const found = await registryLatest(config, name, options.fresh === true)
    if (found.ok !== true) {
      return {
        ...base,
        mode: 'managed',
        updateAvailable: false,
        reason: 'registry-failed',
        registry: found.registry,
        detail: found.detail,
      }
    }
    const updateAvailable = current !== null && compareVersions(found.latest, current) > 0
    return {
      ...base,
      mode: 'managed',
      latest: found.latest,
      registry: found.registry,
      updateAvailable,
      reason: updateAvailable ? undefined : 'up-to-date',
    }
  }
  const origin = await gitCommand(directory, ['remote', 'get-url', 'origin'], 5000)
  if (origin.code !== 0) {
    return { ...base, mode: 'git', updateAvailable: false, reason: 'no-origin' }
  }
  const remote = origin.stdout.trim()
  if (normalizeRepository(remote) !== normalizeRepository(config.updateRepository)) {
    return {
      ...base,
      mode: 'git',
      updateAvailable: false,
      trusted: false,
      origin: remote,
      expected: config.updateRepository,
      reason: 'origin-mismatch',
    }
  }
  const branchResult = await gitCommand(directory, ['rev-parse', '--abbrev-ref', 'HEAD'], 5000)
  if (branchResult.code !== 0) {
    return { ...base, mode: 'git', trusted: true, updateAvailable: false, reason: 'git-failed', detail: shortDiagnostic(branchResult.stderr) }
  }
  const branch = branchResult.stdout.trim()
  if (branch === 'HEAD') {
    return { ...base, mode: 'git', trusted: true, updateAvailable: false, reason: 'detached-head' }
  }
  const fetched = await gitCommand(directory, ['fetch', '--quiet', 'origin'], 20_000)
  if (fetched.code !== 0) {
    return {
      ...base,
      mode: 'git',
      trusted: true,
      branch,
      updateAvailable: false,
      reason: 'fetch-failed',
      detail: shortDiagnostic(fetched.stderr || fetched.stdout),
    }
  }
  const remoteRef = `origin/${branch}`
  const remoteHeadResult = await gitCommand(directory, ['rev-parse', '--verify', '--quiet', remoteRef], 5000)
  if (remoteHeadResult.code !== 0) {
    return { ...base, mode: 'git', trusted: true, branch, updateAvailable: false, reason: 'remote-branch-missing' }
  }
  const behindResult = await gitCommand(directory, ['rev-list', '--count', `HEAD..${remoteRef}`], 5000)
  const aheadResult = await gitCommand(directory, ['rev-list', '--count', `${remoteRef}..HEAD`], 5000)
  const behind = Number.parseInt(behindResult.stdout.trim(), 10)
  const ahead = Number.parseInt(aheadResult.stdout.trim(), 10)
  const statusResult = await gitCommand(directory, ['status', '--porcelain', '--untracked-files=no'], 5000)
  // 检查命令失败时不把仓库误判为干净或最新，也不允许自动更新。
  const failed = [behindResult, aheadResult, statusResult].find((result) => result.code !== 0)
  if (failed !== undefined || !Number.isSafeInteger(behind) || behind < 0 || !Number.isSafeInteger(ahead) || ahead < 0) {
    return { ...base, mode: 'git', trusted: true, branch, updateAvailable: false, reason: 'git-failed', detail: shortDiagnostic(failed?.stderr) }
  }
  const dirty = statusResult.stdout.trim() !== ''
  const remoteManifest = await gitCommand(directory, ['show', `${remoteRef}:package.json`], 5000)
  let latest = null
  if (remoteManifest.code === 0) {
    try {
      const parsed = JSON.parse(remoteManifest.stdout)
      latest = typeof parsed.version === 'string' ? parsed.version : null
    } catch {
      latest = null
    }
  }
  return {
    ...base,
    mode: 'git',
    trusted: true,
    branch,
    latest,
    behind,
    ahead,
    dirty,
    updateAvailable: behind > 0,
    reason: behind > 0 && ahead > 0 ? 'diverged' : behind > 0 ? undefined : 'up-to-date',
  }
}

/**
 * Fast-forward the checkout and ask HMR to reload this plugin in place.
 * Refuses to touch a dirty working tree; the reload is scheduled after the
 * response so the browser hears the outcome first.
 */
async function applyUpdate(config, ctx) {
  // A managed install is updated by the Plugin Manager; skip the git work (and
  // the registry lookup) entirely.
  const directory = config.updateDirectory !== '' ? config.updateDirectory : PLUGIN_DIRECTORY
  if (!existsSync(join(directory, '.git'))) {
    return {
      ok: false,
      applied: false,
      reason: 'not-a-git-checkout',
      mode: 'managed',
      current: readPackageVersion(directory) ?? null,
    }
  }
  const state = await updateState(config)
  if (state.mode !== 'git') {
    return { ok: false, applied: false, reason: 'not-a-git-checkout', mode: state.mode, current: state.current }
  }
  if (state.trusted === false) {
    return { ok: false, applied: false, reason: state.reason ?? 'origin-mismatch', current: state.current }
  }
  if (state.reason !== undefined && state.reason !== 'up-to-date') {
    return { ok: false, applied: false, reason: state.reason, detail: state.detail, current: state.current }
  }
  if (state.dirty === true) {
    return { ok: false, applied: false, reason: 'dirty-working-tree', current: state.current, latest: state.latest, behind: state.behind }
  }
  if (state.updateAvailable !== true) {
    return { ok: true, applied: false, reason: 'up-to-date', current: state.current, latest: state.latest }
  }
  const pull = await gitCommand(state.directory, ['pull', '--ff-only', 'origin', state.branch], 30_000)
  if (pull.code !== 0) {
    return {
      ok: false,
      applied: false,
      reason: 'pull-failed',
      detail: shortDiagnostic(pull.stderr || pull.stdout),
      current: state.current,
      latest: state.latest,
    }
  }
  const installed = readPackageVersion(state.directory) ?? state.latest ?? null
  const hmr = ctx.get?.('hmr')
  const reloading = typeof hmr?.reconcileProfile === 'function'
  if (reloading) {
    setTimeout(() => {
      try {
        const run = typeof hmr.runExclusive === 'function'
          ? hmr.runExclusive.bind(hmr)
          : (operation) => operation()
        Promise.resolve(run(() => hmr.reconcileProfile([]))).catch((error) => {
          ctx.logger?.warn?.('open-in-ide: reload after update failed: ' + String(error))
        })
      } catch (error) {
        ctx.logger?.warn?.('open-in-ide: reload after update failed: ' + String(error))
      }
    }, 600)
  }
  return {
    ok: true,
    applied: true,
    current: state.current,
    latest: installed,
    behind: state.behind,
    reloading,
  }
}

/** Direct child directory names, or [] when the path is not a readable directory. */
function readDirectories(path) {
  try {
    return readdirSync(path, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
  } catch {
    return []
  }
}

/**
 * Windows standalone installs: `%ProgramFiles%\JetBrains\<Product 2024.3>\bin\<exe>`.
 * The product directory is versioned, so the root is scanned by prefix.
 */
function windowsInstallCandidates(root, folders, exe) {
  const candidates = []
  for (const name of readDirectories(root)) {
    const lower = name.toLowerCase()
    if (!folders.some((prefix) => lower.startsWith(prefix.toLowerCase()))) continue
    const launch = join(root, name, 'bin', exe)
    if (existsSync(launch)) candidates.push(launch)
  }
  return candidates
}

/**
 * JetBrains Toolbox installs:
 * `%LOCALAPPDATA%\JetBrains\Toolbox\apps\<app>\ch-<n>\<version>\bin\<exe>`.
 * App directory names vary across Toolbox versions, so prefix matching is used.
 */
function toolboxAppCandidates(appsRoot, tokens, exe) {
  const candidates = []
  for (const appName of readDirectories(appsRoot)) {
    const lower = appName.toLowerCase()
    if (!tokens.some((token) => lower.startsWith(token))) continue
    for (const channel of readDirectories(join(appsRoot, appName))) {
      if (!/^ch-\d+$/iu.test(channel)) continue
      for (const version of readDirectories(join(appsRoot, appName, channel))) {
        const launch = join(appsRoot, appName, channel, version, 'bin', exe)
        if (existsSync(launch)) candidates.push(launch)
      }
    }
  }
  return candidates
}

/** Candidate launchers for one JetBrains product on this platform. */
function jetBrainsCandidates(product) {
  const candidates = []
  const home = homedir()
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA
    if (typeof localAppData === 'string' && localAppData !== '') {
      const toolboxRoot = join(localAppData, 'JetBrains', 'Toolbox')
      for (const extension of ['cmd', 'bat']) {
        candidates.push(join(toolboxRoot, 'scripts', `${product.cli}.${extension}`))
      }
      candidates.push(
        ...toolboxAppCandidates(join(toolboxRoot, 'apps'), product.toolbox, product.winExe),
      )
    }
    for (const root of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']]) {
      if (typeof root !== 'string' || root === '') continue
      candidates.push(...windowsInstallCandidates(join(root, 'JetBrains'), product.winFolders, product.winExe))
    }
    // PATH names last: Toolbox script directories are commonly added to PATH.
    candidates.push(product.cli, product.winExe.replace(/\.exe$/u, ''))
    return candidates
  }
  if (process.platform === 'darwin') {
    for (const app of product.macApps) {
      candidates.push(`/Applications/${app}.app/Contents/MacOS/${product.cli}`)
      candidates.push(join(home, 'Applications', `${app}.app`, 'Contents', 'MacOS', product.cli))
    }
    candidates.push(product.cli)
    return candidates
  }
  // Linux: Toolbox launcher scripts, guessed install paths, then PATH.
  candidates.push(
    join(home, '.local', 'share', 'JetBrains', 'Toolbox', 'scripts', product.cli),
    ...product.linuxPaths,
    product.cli,
  )
  return candidates
}

/** VS Code family macOS launcher candidates for one bundle spelling. */
function macVscodeCandidates(appName, cli) {
  const home = homedir()
  return [
    `/Applications/${appName}.app/Contents/Resources/app/bin/${cli}`,
    join(home, 'Applications', `${appName}.app`, 'Contents', 'Resources', 'app', 'bin', cli),
  ]
}

/**
 * Candidate CLIs for one editor id on this platform, in preference order.
 * A bare name at the end of each list is resolved through the composition's
 * PATH, which is the last-resort locator.
 */
function editorCandidates(editor) {
  const product = JETBRAINS_PRODUCTS.find((entry) => entry.id === editor)
  if (product !== undefined) return jetBrainsCandidates(product)

  const candidates = []
  if (process.platform === 'win32') {
    const roots = [process.env.LOCALAPPDATA, process.env.ProgramFiles, process.env['ProgramFiles(x86)']]
      .filter((root) => typeof root === 'string' && root !== '')
    switch (editor) {
      case 'vscode':
        for (const root of roots) candidates.push(join(root, 'Microsoft VS Code', 'bin', 'code.cmd'))
        for (const root of roots) candidates.push(join(root, 'Programs', 'Microsoft VS Code', 'bin', 'code.cmd'))
        candidates.push('code')
        break
      case 'vscode-insiders':
        for (const root of roots) candidates.push(join(root, 'Microsoft VS Code Insiders', 'bin', 'code-insiders.cmd'))
        for (const root of roots) candidates.push(join(root, 'Programs', 'Microsoft VS Code Insiders', 'bin', 'code-insiders.cmd'))
        candidates.push('code-insiders')
        break
      case 'cursor':
        for (const root of roots) {
          candidates.push(join(root, 'Programs', 'cursor', 'resources', 'app', 'bin', 'cursor.cmd'))
          candidates.push(join(root, 'Programs', 'Cursor', 'resources', 'app', 'bin', 'cursor.cmd'))
          candidates.push(join(root, 'Cursor', 'resources', 'app', 'bin', 'cursor.cmd'))
        }
        candidates.push('cursor')
        break
      case 'windsurf':
        for (const root of roots) {
          candidates.push(join(root, 'Programs', 'Windsurf', 'bin', 'windsurf.cmd'))
          candidates.push(join(root, 'Windsurf', 'bin', 'windsurf.cmd'))
        }
        candidates.push('windsurf')
        break
      default:
        break
    }
    return candidates
  }
  if (process.platform === 'darwin') {
    switch (editor) {
      case 'vscode':
        candidates.push(...macVscodeCandidates('Visual Studio Code', 'code'), 'code')
        break
      case 'vscode-insiders':
        candidates.push(...macVscodeCandidates('Visual Studio Code - Insiders', 'code-insiders'), 'code-insiders')
        break
      case 'cursor':
        candidates.push(...macVscodeCandidates('Cursor', 'cursor'), 'cursor')
        break
      case 'windsurf':
        candidates.push(...macVscodeCandidates('Windsurf', 'windsurf'), 'windsurf')
        break
      default:
        break
    }
    return candidates
  }
  switch (editor) {
    case 'vscode':
      candidates.push('/usr/bin/code', '/usr/share/code/bin/code', '/snap/bin/code', '/opt/visual-studio-code/bin/code', 'code')
      break
    case 'vscode-insiders':
      candidates.push('/usr/bin/code-insiders', '/usr/share/code-insiders/bin/code-insiders', '/snap/bin/code-insiders', 'code-insiders')
      break
    case 'cursor':
      candidates.push('/usr/share/cursor/bin/cursor', '/opt/cursor/bin/cursor', 'cursor')
      break
    case 'windsurf':
      candidates.push('/usr/share/windsurf/bin/windsurf', '/opt/windsurf/bin/windsurf', 'windsurf')
      break
    default:
      break
  }
  return candidates
}

/**
 * Resolve one candidate into a launchable executable path, or undefined.
 * An explicit path is accepted only when it exists; a bare name goes through
 * the composition's PATH resolver.
 */
async function resolveCandidate(ctx, candidate) {
  if (isAbsolutePath(candidate)) return existsSync(candidate) ? candidate : undefined
  try {
    return await ctx.subprocess.resolveExecutable(candidate)
  } catch {
    return undefined
  }
}

/** Launcher contract of one editor id. */
function editorKind(editor) {
  return JETBRAINS_IDS.includes(editor) ? KIND_JETBRAINS : KIND_VSCODE
}

function editorLabelOf(editor) {
  const product = JETBRAINS_PRODUCTS.find((entry) => entry.id === editor)
  if (product !== undefined) return product.label
  switch (editor) {
    case 'vscode':
      return 'Visual Studio Code'
    case 'vscode-insiders':
      return 'VS Code Insiders'
    case 'cursor':
      return 'Cursor'
    case 'windsurf':
      return 'Windsurf'
    default:
      return editor
  }
}

/** Resolve one editor id to its launcher on this host, or undefined. */
async function resolveEditorCommand(ctx, editor) {
  for (const candidate of editorCandidates(editor)) {
    const resolved = await resolveCandidate(ctx, candidate)
    if (resolved !== undefined) return resolved
  }
  return undefined
}

/** Resolve one editor id on this host, or throw the route's failure. */
async function resolveEditor(ctx, editor) {
  const command = await resolveEditorCommand(ctx, editor)
  if (command !== undefined) return command
  throw new RouteError(
    502,
    'editor-not-found',
    `no ${editorLabelOf(editor)} launcher was found on this host; pick another IDE in Settings → General or set config.command`,
  )
}

/**
 * The editor this click launches, with provenance for errors and the response.
 * Precedence: an explicit `command` in the row config (with its `commandKind`),
 * then the IDE chosen in the browser (Settings → General), then the row config
 * `editor`, then VS Code.
 */
async function resolveLauncher(ctx, config, requestedEditor) {
  if (config.command !== '') {
    const resolved = await resolveCandidate(ctx, config.command)
    if (resolved === undefined) {
      throw new RouteError(502, 'editor-not-found', `configured editor command was not found: ${config.command}`)
    }
    return { command: resolved, configured: true, editor: 'custom', kind: config.commandKind }
  }
  const editor = requestedEditor ?? config.editor
  const command = await resolveEditor(ctx, editor)
  return { command, configured: false, editor, kind: editorKind(editor) }
}

/**
 * Find the project root a file belongs to: the nearest VCS root, or else the
 * nearest project manifest, walking up from the file's directory. Returns
 * undefined when no marker is found, in which case the editor opens the file
 * without a folder argument.
 */
function projectRootOf(filePath, markers) {
  const manifestMarkers = markers.filter((marker) => marker !== '.git' && marker !== '.hg')
  const vcsMarkers = markers.filter((marker) => marker === '.git' || marker === '.hg')
  let directory = dirname(filePath)
  let nearestManifest
  for (let depth = 0; depth < 24; depth += 1) {
    for (const marker of vcsMarkers) {
      if (existsSync(join(directory, marker))) return directory
    }
    if (nearestManifest === undefined) {
      for (const marker of manifestMarkers) {
        if (existsSync(join(directory, marker))) {
          nearestManifest = directory
          break
        }
      }
    }
    const parent = dirname(directory)
    if (parent === directory) break
    directory = parent
  }
  return nearestManifest
}

/**
 * Build the launcher arguments for one editor family.
 * VS Code family: `--goto <path>:<line>[:<column>]`, plus the project folder so
 * a window without that folder opens the project instead of dropping a loose
 * file into the most recent window.
 * JetBrains family: `--line <line> <path>` (no column support); the IDE manages
 * projects itself, so no folder argument is added.
 * A configured `command` follows the same families through `commandKind`.
 */
function launchArgs(kind, target, line, column, config, projectRoot) {
  const args = [...config.extraArgs]
  if (kind === KIND_JETBRAINS) {
    if (target.type === 'file' && line !== undefined) args.push('--line', String(line))
    args.push(target.processPath)
    return args
  }
  if (config.reuseWindow) args.push('--reuse-window')
  if (target.type === 'file' && line !== undefined) {
    args.push('--goto', column === undefined ? `${target.processPath}:${line}` : `${target.processPath}:${line}:${column}`)
  } else {
    args.push(target.processPath)
  }
  if (projectRoot !== undefined && target.type === 'file') args.push(projectRoot)
  return args
}

/** Resolve the workspace directory a click belongs to. */
function workspaceDirectoryOf(ctx, sessionId, bodyCwd) {
  if (sessionId !== null) {
    const session = ctx.sessions?.get?.(sessionId)
    if (session !== undefined) {
      const working = ctx.get?.('workingDirectory')
      if (working !== undefined) {
        try {
          return working.get(session)
        } catch {
          /* fall through to the header value */
        }
      }
      if (typeof session.header?.cwd === 'string') return session.header.cwd
    }
  }
  if (bodyCwd !== null && isAbsolutePath(bodyCwd)) return bodyCwd
  return undefined
}

/**
 * Inspect the clicked target through the composition filesystem first (it maps
 * paths for the session's execution world), falling back to this process's own
 * filesystem when the provider cannot resolve the path.
 */
async function inspectTarget(ctx, absolutePath) {
  try {
    const fs = ctx.fs
    const target = await fs.resolve(absolutePath)
    const info = await fs.stat(target)
    if (info === undefined) return { exists: false }
    return { exists: true, type: info.type, processPath: fs.processPath(target) }
  } catch {
    try {
      const stats = statSync(absolutePath)
      return {
        exists: true,
        type: stats.isDirectory() ? 'directory' : stats.isFile() ? 'file' : 'other',
        processPath: absolutePath,
      }
    } catch {
      return { exists: false }
    }
  }
}

/** Register the POST route that opens a path, and the GET route listing detected IDEs. */
export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig)

  // Compile the fast Windows focus helper in the background; a click that
  // arrives before it finishes still uses the PowerShell fallback.
  if (process.platform === 'win32' && config.focusWindow) void warmFocusHelper()

  /**
   * DSH 0.3 removed `connection.requestRejection`; admission moved to
   * `webServer.register({ auth })` with `required` as the default. Keep the
   * manual fence on releases that still expose the helper, and declare route
   * authentication on releases that do not.
   */
  const requestRejection = typeof ctx.connection?.requestRejection === 'function'
    ? ctx.connection.requestRejection.bind(ctx.connection)
    : undefined
  const routeAuth = requestRejection === undefined ? { auth: 'required' } : {}

  /** Answer an untrusted/unauthenticated request; true when it was rejected. */
  const rejected = (req, res) => {
    if (requestRejection === undefined) return false
    const rejection = requestRejection({ headers: req.headers })
    if (rejection === undefined) return false
    res.statusCode = rejection
    res.end()
    return true
  }

  /**
   * Which supported IDEs this host can launch. Probing is cheap (existence
   * checks plus in-process PATH lookups), so every request reflects installs and
   * removals without a restart.
   */
  const editorsSnapshot = async () => {
    const editors = []
    for (const id of EDITOR_ORDER) {
      const command = await resolveEditorCommand(ctx, id)
      editors.push({ id, available: command !== undefined })
    }
    return editors
  }

  /** GET: the IDEs detected on this host so the settings row can list them. */
  const listEditors = async (req, res) => {
    if (rejected(req, res)) return
    if (req.method !== 'GET') {
      res.statusCode = 405
      res.setHeader('allow', 'GET')
      res.end()
      return
    }
    sendJson(res, 200, { ok: true, editors: await editorsSnapshot() })
  }

  /** GET: update status (fetch included). POST: fast-forward and hot reload. */
  const updateRoute = async (req, res) => {
    if (rejected(req, res)) return
    try {
      if (req.method === 'GET') {
        const auto = new URL(req.url ?? '/', 'http://localhost').searchParams.get('auto') === '1'
        if (auto && !config.updateCheck) {
          const directory = config.updateDirectory !== '' ? config.updateDirectory : PLUGIN_DIRECTORY
          sendJson(res, 200, {
            ok: true,
            mode: 'disabled',
            reason: 'disabled',
            updateAvailable: false,
            current: readPackageVersion(directory) ?? null,
          })
          return
        }
        sendJson(res, 200, {
          ok: true,
          autoCheck: config.updateCheck,
          ...(await updateState(config, { fresh: auto !== true })),
        })
        return
      }
      if (req.method !== 'POST') {
        res.statusCode = 405
        res.setHeader('allow', 'GET, POST')
        res.end()
        return
      }
      sendJson(res, 200, await applyUpdate(config, ctx))
    } catch (error) {
      sendJson(res, 500, { ok: false, reason: 'error', detail: shortDiagnostic(error instanceof Error ? error.message : error) })
    }
  }

  const open = async (req, res) => {
    if (rejected(req, res)) return
    if (req.method !== 'POST') {
      res.statusCode = 405
      res.setHeader('allow', 'POST')
      res.end()
      return
    }
    if (String(req.headers['content-type']).split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') {
      sendJson(res, 415, { ok: false, code: 'unsupported-media-type', message: 'content-type must be application/json' })
      return
    }
    let text
    try {
      text = await readBoundedBody(req)
    } catch {
      sendJson(res, 400, { ok: false, code: 'bad-request', message: 'request body unreadable' })
      return
    }
    if (text === null) {
      sendJson(res, 413, { ok: false, code: 'payload-too-large', message: 'request body is too large' })
      return
    }
    const body = parseBody(text)
    if (body === null) {
      sendJson(res, 400, { ok: false, code: 'bad-request', message: 'body must be JSON with string "path" and optional line/column' })
      return
    }

    const workspace = workspaceDirectoryOf(ctx, body.sessionId, body.cwd)
    let absolutePath
    if (isAbsolutePath(body.path)) {
      absolutePath = body.path
    } else if (workspace !== undefined) {
      absolutePath = resolve(workspace, body.path)
    } else {
      sendJson(res, 400, {
        ok: false,
        code: 'path-not-resolvable',
        message: `cannot resolve the relative path "${body.path}" without a known workspace root`,
      })
      return
    }

    const target = await inspectTarget(ctx, absolutePath)
    if (!target.exists) {
      sendJson(res, 404, { ok: false, code: 'not-found', message: `no such file or folder: ${absolutePath}` })
      return
    }

    let launcher
    try {
      launcher = await resolveLauncher(ctx, config, body.editor)
    } catch (error) {
      if (error instanceof RouteError) {
        sendJson(res, error.status, { ok: false, code: error.code, message: error.message })
        return
      }
      throw error
    }

    // Open the file together with its project folder so VS Code opens (or
    // reuses) the project window instead of dropping a loose file into the last
    // active window. JetBrains manages projects itself, so it gets no folder.
    const projectRoot = config.openProjectFolder && target.type === 'file' && launcher.kind === KIND_VSCODE
      ? projectRootOf(target.processPath, config.projectMarkers)
      : undefined
    const args = launchArgs(launcher.kind, target, body.line, body.column, config, projectRoot)
    const startDirectory = target.type === 'directory' ? target.processPath : dirname(target.processPath)
    const cwd = existsSync(startDirectory) ? startDirectory : undefined
    try {
      await launchEditor(launcher.command, args, { watchMs: config.launchWatchMs, cwd })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      ctx.logger?.warn?.('open-in-ide: launch failed: ' + reason)
      sendJson(res, 502, { ok: false, code: 'launch-failed', message: `failed to launch the editor: ${reason}` })
      return
    }

    // A detached launch from a background host has no foreground rights, so the
    // editor can open behind the current window. Raise it explicitly, but do not
    // hold the response for it: on a cold-started editor the helper may poll for
    // a few seconds while the file is already opening, and the browser should
    // hear about the successful launch as soon as it happened.
    if (config.focusWindow) {
      const hints = [basename(target.processPath)]
      if (projectRoot !== undefined) {
        const projectName = basename(projectRoot)
        if (projectName !== '' && !hints.includes(projectName)) hints.push(projectName)
      }
      if (workspace !== undefined) {
        const workspaceName = basename(workspace)
        if (workspaceName !== '' && !hints.includes(workspaceName)) hints.push(workspaceName)
      }
      void focusEditorWindow(launcher.editor, launcher.command, hints, config).catch(() => {})
    }

    sendJson(res, 200, {
      ok: true,
      path: target.processPath,
      type: target.type,
      line: body.line ?? null,
      column: body.column ?? null,
      project: projectRoot ?? null,
      editor: launcher.editor,
      kind: launcher.kind,
      launcher: launcher.command,
      focused: null,
    })
  }

  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: ROUTE_PATH, handler: open, ...routeAuth }), `open-in-ide: POST ${ROUTE_PATH}`)
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: EDITORS_PATH, handler: listEditors, ...routeAuth }), `open-in-ide: GET ${EDITORS_PATH}`)
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: UPDATE_PATH, handler: updateRoute, ...routeAuth }), `open-in-ide: GET/POST ${UPDATE_PATH}`)
}
