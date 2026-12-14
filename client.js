window.__ModuleLoader__.load({
  id: 'dsh-open-in-ide',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement

    /** Dictionary namespace owned by this package. */
    const NS = 'open-in-ide'
    /** Document-relative routes the host half registers. */
    const ROUTE = 'open-in-ide/open'
    const EDITORS_ROUTE = 'open-in-ide/editors'
    const UPDATE_ROUTE = 'open-in-ide/update'
    /** The shipped file-reference chip's CSS-module class (`_fileMention_<hash>`). */
    const MENTION_CLASS = /(?:^|[\s_-])fileMention(?:[\s_-]|$)/
    /** Labels longer than this are not file references. */
    const MAX_LABEL_LENGTH = 512
    /** 请求超时覆盖宿主的启动观察窗口和 Git 检查/更新窗口。 */
    const REQUEST_TIMEOUT_MS = 15_000
    const OPEN_TIMEOUT_MS = 65_000
    const UPDATE_CHECK_TIMEOUT_MS = 65_000
    const UPDATE_APPLY_TIMEOUT_MS = 120_000
    /** How long after page load the background update check runs. */
    const UPDATE_NOTICE_DELAY_MS = 5000
    /** Key holding the version signature a person chose not to be reminded about. */
    const IGNORED_UPDATE_KEY = 'dsh.open-in-ide.updateIgnored'
    /** Browser-side preference: which editor opens file links. */
    const EDITOR_STORAGE_KEY = 'dsh.open-in-ide.editor'
    /** Key used by the plugin before its rename; read once for migration. */
    const LEGACY_EDITOR_STORAGE_KEY = 'dsh.open-in-vscode.editor'
    /** The default: Visual Studio Code, as the shipped preference. */
    const DEFAULT_EDITOR = 'vscode'
    /** Editors this plugin can launch; ids are validated again on the Host. */
    const EDITORS = [
      { id: 'vscode', labelKey: 'editor.vscode', fallback: 'Visual Studio Code' },
      { id: 'vscode-insiders', labelKey: 'editor.vscodeInsiders', fallback: 'VS Code Insiders' },
      { id: 'cursor', labelKey: 'editor.cursor', fallback: 'Cursor' },
      { id: 'windsurf', labelKey: 'editor.windsurf', fallback: 'Windsurf' },
      { id: 'idea', labelKey: 'editor.idea', fallback: 'IntelliJ IDEA' },
      { id: 'pycharm', labelKey: 'editor.pycharm', fallback: 'PyCharm' },
      { id: 'webstorm', labelKey: 'editor.webstorm', fallback: 'WebStorm' },
      { id: 'goland', labelKey: 'editor.goland', fallback: 'GoLand' },
      { id: 'clion', labelKey: 'editor.clion', fallback: 'CLion' },
      { id: 'phpstorm', labelKey: 'editor.phpstorm', fallback: 'PhpStorm' },
      { id: 'rider', labelKey: 'editor.rider', fallback: 'Rider' },
      { id: 'rubymine', labelKey: 'editor.rubymine', fallback: 'RubyMine' },
      { id: 'datagrip', labelKey: 'editor.datagrip', fallback: 'DataGrip' },
      { id: 'rustrover', labelKey: 'editor.rustrover', fallback: 'RustRover' },
    ]

    /** Message catalogue for this package's own namespace. */
    const EN = {
      'toast.opening': 'Opening {target} in {editor}…',
      'toast.opened': 'Opened {target} in {editor}',
      'toast.failed': 'Could not open in {editor}: {message}',
      'request.timeout': 'The request timed out. Check the host and try again.',
      'request.invalid': 'The host returned an invalid response. Refresh the page and try again.',
      'settings.title': 'IDE for file links',
      'settings.description': 'Which installed IDE opens file references in the conversation. Visual Studio Code by default, otherwise the first detected IDE.',
      'settings.noneShort': 'No IDE detected',
      'settings.none': 'No supported IDE was found on this machine. Install VS Code, Cursor, Windsurf, or a JetBrains IDE.',
      'settings.retry': 'Scan again',
      'settings.detectionFailed': 'Could not detect installed IDEs. Scan again or choose an editor below.',
      'editor.custom': 'Custom (config.command)',
      'editor.vscode': 'Visual Studio Code',
      'editor.vscodeInsiders': 'VS Code Insiders',
      'editor.cursor': 'Cursor',
      'editor.windsurf': 'Windsurf',
      'editor.idea': 'IntelliJ IDEA',
      'editor.pycharm': 'PyCharm',
      'editor.webstorm': 'WebStorm',
      'editor.goland': 'GoLand',
      'editor.clion': 'CLion',
      'editor.phpstorm': 'PhpStorm',
      'editor.rider': 'Rider',
      'editor.rubymine': 'RubyMine',
      'editor.datagrip': 'DataGrip',
      'editor.rustrover': 'RustRover',
      'update.title': 'Plugin updates',
      'update.checking': 'Checking for a newer version…',
      'update.upToDate': 'Up to date ({current}).',
      'update.available': 'New version {latest} is available (current {current}).',
      'update.availableCommits': 'The remote has new commits (version {current}, {behind} behind).',
      'update.dirty': 'Update {latest} is available, but the checkout has local changes; commit or stash them first.',
      'update.managed': 'Installed as a package, not a git checkout; update it from the Plugin Manager. Current {current}.',
      'update.managedAvailable': 'New version {latest} is available on npm (current {current}). Update it from the Plugins page.',
      'update.managedUpToDate': 'Installed by the Plugin Manager; {current} is the latest npm version.',
      'update.managedFailed': 'Installed by the Plugin Manager; could not check the npm registry ({message}). Current {current}.',
      'update.notice.git': 'Plugin update {latest} is available.',
      'update.notice.managed': 'Plugin update {latest} is available (current {current}). Update it from Plugins → Installed.',
      'update.notice.incompatible': 'The plugin could not reach its host routes; it may be incompatible with this DSH version. Update it from the Plugins page.',
      'update.buttonLater': 'Later',
      'update.buttonDismiss': "Don't remind me",
      'update.buttonUpdateNow': 'Update now',
      'update.notice.dismiss': 'Got it',
      'update.untrusted': 'The checkout does not point at the expected repository ({expected}); the updater will not pull.',
      'update.error': 'Could not check for updates: {message}',
      'update.disabled': 'Automatic update checks are disabled by config. Current {current}.',
      'update.updating': 'Updating and reloading the plugin…',
      'update.buttonCheck': 'Check again',
      'update.buttonChecking': 'Checking…',
      'update.buttonUpdate': 'Update to {latest}',
      'update.buttonUpdateCommits': 'Update ({behind} commits)',
      'update.buttonUpdating': 'Updating…',
      'update.applied': 'Updated to {latest}; reloading the plugin…',
      'update.appliedRestart': 'Updated to {latest}; restart Harness to load it.',
      'update.applyFailed': 'Update failed: {reason}',
      'update.reason.dirty-working-tree': 'the checkout has local changes',
      'update.reason.fetch-failed': 'could not reach the repository',
      'update.reason.no-origin': 'the checkout has no origin remote',
      'update.reason.remote-branch-missing': 'the current branch does not exist on origin',
      'update.reason.diverged': 'local and remote histories have diverged; reconcile the branch before updating',
      'update.reason.detached-head': 'the checkout is not on a branch; switch to a branch before updating',
      'update.reason.git-failed': 'could not inspect the checkout state',
      'update.reason.pull-failed': 'git pull failed',
      'update.reason.registry-failed': 'could not reach the npm registry',
      'update.reason.not-a-git-checkout': 'not a git checkout',
      'update.reason.origin-mismatch': 'repository origin mismatch',
      'update.reason.up-to-date': 'already up to date',
      'update.reason.error': 'unexpected error',
    }
    const ZH = {
      'toast.opening': '正在 {editor} 中打开 {target}…',
      'toast.opened': '已在 {editor} 中打开 {target}',
      'toast.failed': '无法在 {editor} 中打开：{message}',
      'request.timeout': '请求超时，请检查宿主连接后重试。',
      'request.invalid': '宿主返回了无效响应，请刷新页面后重试。',
      'settings.title': '打开文件的 IDE',
      'settings.description': '点击对话中的文件引用时用哪个 IDE 打开；默认 Visual Studio Code，没有则用扫描到的第一个。',
      'settings.noneShort': '未检测到 IDE',
      'settings.none': '本机未扫描到受支持的 IDE，请安装 VS Code、Cursor、Windsurf 或 JetBrains 系列 IDE。',
      'settings.retry': '重新检测',
      'settings.detectionFailed': '未能检测本机 IDE，可重新检测或先选择编辑器。',
      'editor.custom': '自定义（config.command）',
      'editor.vscode': 'Visual Studio Code',
      'editor.vscodeInsiders': 'VS Code Insiders',
      'editor.cursor': 'Cursor',
      'editor.windsurf': 'Windsurf',
      'editor.idea': 'IntelliJ IDEA',
      'editor.pycharm': 'PyCharm',
      'editor.webstorm': 'WebStorm',
      'editor.goland': 'GoLand',
      'editor.clion': 'CLion',
      'editor.phpstorm': 'PhpStorm',
      'editor.rider': 'Rider',
      'editor.rubymine': 'RubyMine',
      'editor.datagrip': 'DataGrip',
      'editor.rustrover': 'RustRover',
      'update.title': '插件更新',
      'update.checking': '正在检查新版本…',
      'update.upToDate': '已是最新版本（{current}）。',
      'update.available': '发现新版本 {latest}（当前 {current}）。',
      'update.availableCommits': '远端有新提交（当前版本 {current}，落后 {behind} 个）。',
      'update.dirty': '新版本 {latest} 可用，但本地 checkout 有未提交改动；请先提交或暂存。',
      'update.managed': '当前是包管理器安装（不是 git checkout），请通过插件管理器更新。当前 {current}。',
      'update.managedAvailable': 'npm 上有新版本 {latest}（当前 {current}），请在插件页中更新。',
      'update.managedUpToDate': '当前是插件管理器安装的包，{current} 已是 npm 上的最新版本。',
      'update.managedFailed': '当前是插件管理器安装的包，检查 npm 失败（{message}）。当前 {current}。',
      'update.notice.git': '插件有新版本 {latest}。',
      'update.notice.managed': '插件有新版本 {latest}（当前 {current}），请到「插件」页 →「已安装」中更新。',
      'update.notice.incompatible': '插件无法连接宿主路由，可能与当前 DSH 版本不兼容；请到「插件」页更新插件。',
      'update.buttonLater': '稍后',
      'update.buttonDismiss': '不再提醒',
      'update.buttonUpdateNow': '立即更新',
      'update.notice.dismiss': '知道了',
      'update.untrusted': '本地 checkout 的 origin 不是预期仓库（{expected}），更新器不会 pull。',
      'update.error': '检查更新失败：{message}',
      'update.disabled': '配置里关闭了自动检查更新。当前 {current}。',
      'update.updating': '正在更新并重载插件…',
      'update.buttonCheck': '重新检查',
      'update.buttonChecking': '检查中…',
      'update.buttonUpdate': '更新到 {latest}',
      'update.buttonUpdateCommits': '更新（{behind} 个提交）',
      'update.buttonUpdating': '更新中…',
      'update.applied': '已更新到 {latest}，正在重载插件…',
      'update.appliedRestart': '已更新到 {latest}，请重启 Harness 使其生效。',
      'update.applyFailed': '更新失败：{reason}',
      'update.reason.dirty-working-tree': '本地有未提交改动',
      'update.reason.fetch-failed': '无法访问仓库',
      'update.reason.no-origin': '本地仓库未配置 origin 远程地址',
      'update.reason.remote-branch-missing': 'origin 上不存在当前分支',
      'update.reason.diverged': '本地和远程分支已分叉，请先处理分支差异再更新',
      'update.reason.detached-head': '当前未处于分支上，请先切换到分支再更新',
      'update.reason.git-failed': '无法检查本地仓库状态',
      'update.reason.pull-failed': 'git pull 失败',
      'update.reason.registry-failed': '无法访问 npm registry',
      'update.reason.not-a-git-checkout': '不是 git checkout',
      'update.reason.origin-mismatch': '仓库 origin 不匹配',
      'update.reason.up-to-date': '已是最新',
      'update.reason.error': '未知错误',
    }

    /** Package styling; only theme tokens are used so light/dark follow the host. */
    const CSS = [
      // Toast (frame-wide status line)
      '.dsh-oii-toast{',
      'position:fixed;top:40px;left:50%;z-index:1100;transform:translateX(-50%);',
      'display:flex;align-items:center;gap:10px;width:max-content;',
      'max-width:min(640px,calc(100vw - 48px));padding:10px 14px;',
      'border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-toast-bg);',
      'color:var(--dsw-alias-toast-label);font-size:13px;line-height:20px;',
      'box-shadow:var(--dsw-shadow-lv3);pointer-events:none;',
      'animation:dsh-oii-toast-in 160ms ease-out}',
      '.dsh-oii-toast[data-kind=error]{box-shadow:0 0 0 1px var(--dsw-alias-state-error-primary),var(--dsw-shadow-lv3)}',
      '.dsh-oii-toast-icon{flex:none;display:grid;place-items:center;color:var(--dsw-alias-state-success-primary)}',
      '.dsh-oii-toast[data-kind=info] .dsh-oii-toast-icon{color:var(--dsw-alias-label-secondary)}',
      '.dsh-oii-toast[data-kind=error] .dsh-oii-toast-icon{color:var(--dsw-alias-state-error-primary)}',
      '.dsh-oii-toast-text{min-width:0}',
      '.dsh-oii-toast[data-interactive=true]{pointer-events:auto}',
      '.dsh-oii-toast-actions{display:flex;flex:none;gap:6px;margin-left:6px}',
      '.dsh-oii-toast-action{border:none;border-radius:6px;padding:4px 10px;',
      'font:inherit;font-size:12px;line-height:18px;cursor:pointer;',
      'background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.dsh-oii-toast-action:hover{filter:brightness(1.08)}',
      '.dsh-oii-toast-action[data-primary=true]{background:var(--dsw-alias-brand-primary);color:#fff}',
      '@keyframes dsh-oii-toast-in{from{opacity:0;transform:translate(-50%,-6px)}to{opacity:1;transform:translate(-50%)}}',
      '@media (prefers-reduced-motion:reduce){.dsh-oii-toast{animation:none}}',
      // General-settings preference row (copied from the shipped PreferenceRow)
      '.dsh-oii-row{border-bottom:.5px solid var(--dsw-alias-border-l2);align-items:center;gap:8px;padding:16px 0;display:flex}',
      '.dsh-oii-rowText{flex-direction:column;flex:1;gap:4px;min-width:0;padding-right:48px;display:flex}',
      '.dsh-oii-title{color:var(--dsw-alias-label-primary);font-size:14px;font-weight:400;line-height:22px}',
      '.dsh-oii-desc{color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:400;line-height:18px}',
      '.dsh-oii-selector{border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-2);',
      'height:36px;font:inherit;color:var(--dsw-alias-label-primary);cursor:pointer;border:none;',
      'align-items:center;gap:12px;padding:0 14px;font-size:14px;line-height:22px;display:inline-flex}',
      '.dsh-oii-selector:hover,.dsh-oii-selector[aria-expanded=true]{',
      'background:color-mix(in srgb, var(--dsw-alias-label-primary) 7%, var(--dsw-alias-bg-layer-2))}',
      '.dsh-oii-selector:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:2px}',
      '.dsh-oii-chevron{flex:none;color:var(--dsw-alias-label-secondary)}',
      // Anchored menu
      '.dsh-oii-menu{position:fixed;z-index:1200;display:flex;flex-direction:column;gap:2px;',
      'min-width:180px;max-height:min(420px,calc(100vh - 96px));overflow-y:auto;padding:4px;',
      'border:.5px solid var(--dsw-alias-border-l1);',
      'border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-overlay);',
      'box-shadow:0 8px 24px color-mix(in srgb, var(--dsw-alias-label-primary) 18%, transparent)}',
      '.dsh-oii-menuItem{display:flex;align-items:center;justify-content:space-between;gap:10px;',
      'padding:7px 10px;border:none;border-radius:var(--dsw-radius-md);background:transparent;',
      'color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px;text-align:start;cursor:pointer}',
      '.dsh-oii-menuItem:hover,.dsh-oii-menuItem:focus-visible{background:color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);outline:none}',
      '.dsh-oii-check{flex:none;color:var(--dsw-alias-brand-primary)}',
      '.dsh-oii-selector:disabled{opacity:.6;cursor:default}',
    ].join('')

    /** Insert this package's stylesheet once; returns its remover. */
    function insertStyles() {
      const id = 'dsh-open-in-ide/client.css'
      const selector = 'style[data-plugin-css=' + JSON.stringify(id) + ']'
      if (document.querySelector(selector) !== null) return () => {}
      const tag = document.createElement('style')
      tag.dataset.plugin = 'dsh-open-in-ide'
      tag.dataset.pluginCss = id
      tag.textContent = CSS
      document.head.appendChild(tag)
      return () => {
        tag.remove()
      }
    }

    /** Translate with whichever bound translator the caller has; fall back to the key. */
    function translate(t, key, params) {
      if (typeof t !== 'function') return key
      try {
        return params === undefined ? t(key) : t(key, params)
      } catch {
        return key
      }
    }

    /** 将可识别的网络错误翻译成当前界面语言。 */
    function requestErrorMessage(t, error) {
      if (error?.code === 'request-timeout') return translate(t, 'request.timeout')
      if (error?.code === 'invalid-response') return translate(t, 'request.invalid')
      return typeof error?.message === 'string' ? error.message : String(error)
    }

    /** 无效响应不能作为成功结果；HTTP 200 也必须携带 JSON 对象。 */
    function invalidResponse() {
      return Object.assign(new Error('invalid host response'), { code: 'invalid-response' })
    }

    /** 超时覆盖响应头与 JSON 响应体读取，不自动重试有副作用的请求。 */
    async function requestJson(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
      const controller = new AbortController()
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, timeoutMs)
      try {
        const response = await fetch(url, { ...options, signal: controller.signal })
        let payload
        try {
          payload = await response.json()
        } catch {
          throw invalidResponse()
        }
        if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) throw invalidResponse()
        if (!response.ok) throw new Error(payload.message ?? payload.detail ?? `HTTP ${String(response.status)}`)
        return payload
      } catch (error) {
        if (timedOut) throw Object.assign(new Error('request timed out'), { code: 'request-timeout' })
        throw error
      } finally {
        clearTimeout(timer)
      }
    }

    // ── editor preference store ──────────────────────────────────────────

    /**
     * Read the persisted editor id, falling back to VS Code. The legacy key of
     * the plugin's former name is read once so an existing choice survives the
     * rename; the next change persists under the current key.
     */
    function readStoredEditor() {
      for (const key of [EDITOR_STORAGE_KEY, LEGACY_EDITOR_STORAGE_KEY]) {
        try {
          const stored = localStorage.getItem(key)
          if (typeof stored === 'string' && EDITORS.some((entry) => entry.id === stored)) return stored
        } catch {
          /* private mode or storage disabled: keep the default */
        }
      }
      return DEFAULT_EDITOR
    }

    let currentEditor = readStoredEditor()
    const editorListeners = new Set()

    function subscribeEditor(listener) {
      editorListeners.add(listener)
      return () => {
        editorListeners.delete(listener)
      }
    }

    function readEditor() {
      return currentEditor
    }

    function writeEditor(next) {
      if (!EDITORS.some((entry) => entry.id === next) || next === currentEditor) return
      currentEditor = next
      try {
        localStorage.setItem(EDITOR_STORAGE_KEY, next)
      } catch {
        /* keep the in-memory choice when storage is unavailable */
      }
      for (const listener of editorListeners) listener()
    }

    /** Display name of one editor id, translated when a translator is present. */
    function editorLabel(t, id) {
      if (id === 'custom') {
        const custom = translate(t, 'editor.custom')
        return custom === 'editor.custom' ? 'Custom (config.command)' : custom
      }
      const entry = EDITORS.find((candidate) => candidate.id === id) ?? EDITORS[0]
      const translated = translate(t, entry.labelKey)
      return translated === entry.labelKey ? entry.fallback : translated
    }

    // ── installed-IDE discovery store ────────────────────────────────────

    /** Detection state: idle while nothing asked, then loading → ready/error. */
    const discovery = { listeners: new Set(), state: { status: 'idle', available: [] } }
    let discoveryRequest = null

    function subscribeDiscovery(listener) {
      discovery.listeners.add(listener)
      return () => {
        discovery.listeners.delete(listener)
      }
    }

    function readDiscovery() {
      return discovery.state
    }

    function publishDiscovery(state) {
      discovery.state = state
      for (const listener of discovery.listeners) listener()
    }

    /**
     * Adopt the detected set: keep a choice that is installed, otherwise fall
     * back to VS Code and then to the first detected IDE.
     */
    function reconcileEditor(available) {
      if (available.length === 0) return
      if (available.includes(currentEditor)) return
      writeEditor(available.includes(DEFAULT_EDITOR) ? DEFAULT_EDITOR : available[0])
    }

    /** 合并进行中的探测；失败后可重试，设置页也能强制重新扫描。 */
    function ensureDiscovery(options) {
      if (discoveryRequest !== null) return discoveryRequest
      if (options?.force !== true && discovery.state.status === 'ready') return Promise.resolve(discovery.state)
      publishDiscovery({ status: 'loading', available: [] })
      discoveryRequest = requestJson(EDITORS_ROUTE, { headers: { accept: 'application/json' } })
        .then((payload) => {
          if (payload.ok !== true || !Array.isArray(payload.editors)) throw invalidResponse()
          const available = payload.editors
            .filter((entry) => entry !== null && typeof entry === 'object' && entry.available === true)
            .map((entry) => entry.id)
            .filter((id) => EDITORS.some((candidate) => candidate.id === id))
          publishDiscovery({ status: 'ready', available })
          reconcileEditor(available)
        })
        .catch(() => {
          // Detection is an enhancement: the full list stays selectable.
          publishDiscovery({ status: 'error', available: [] })
        })
        .finally(() => {
          discoveryRequest = null
        })
      return discoveryRequest
    }

    // ── plugin update store ──────────────────────────────────────────────

    /** Self-update state: idle → checking → ready/error, applying during a pull. */
    const updates = { listeners: new Set(), state: { status: 'idle' } }
    let updateRequest = null

    function subscribeUpdate(listener) {
      updates.listeners.add(listener)
      return () => {
        updates.listeners.delete(listener)
      }
    }

    function readUpdate() {
      return updates.state
    }

    function publishUpdate(state) {
      updates.state = state
      for (const listener of updates.listeners) listener()
    }

    /**
     * Signature of the update prompt the person chose not to be reminded about.
     * A newer version (or new commits for a checkout) produces a new signature,
     * so the prompt returns for it.
     */
    function readIgnoredUpdate() {
      try {
        return localStorage.getItem(IGNORED_UPDATE_KEY)
      } catch {
        return null
      }
    }

    function writeIgnoredUpdate(signature) {
      try {
        if (typeof signature === 'string' && signature !== '') localStorage.setItem(IGNORED_UPDATE_KEY, signature)
        else localStorage.removeItem(IGNORED_UPDATE_KEY)
      } catch {
        /* private mode or storage disabled: the prompt simply returns next load */
      }
    }

    /** Ask the host for the update state; `auto` lets the host skip disabled checks. */
    function fetchUpdateCheck(auto) {
      const url = auto ? UPDATE_ROUTE + '?auto=1' : UPDATE_ROUTE
      return requestJson(url, { headers: { accept: 'application/json' } }, UPDATE_CHECK_TIMEOUT_MS).then((payload) => {
        if (payload.ok !== true) throw invalidResponse()
        return payload
      })
    }

    /** Check once (deduplicated); returns the settled state. */
    function requestUpdateCheck(options) {
      const force = options !== undefined && options.force === true
      const auto = options !== undefined && options.auto === true
      if (updateRequest !== null) return updateRequest
      if (!force && updates.state.status === 'ready') return Promise.resolve(updates.state)
      publishUpdate({ status: 'checking', data: updates.state.data })
      updateRequest = fetchUpdateCheck(auto)
        .then((payload) => {
          publishUpdate({ status: 'ready', data: payload })
          return updates.state
        })
        .catch((error) => {
          publishUpdate({
            status: 'error',
            error,
            message: error instanceof Error ? error.message : String(error),
            data: updates.state.data,
          })
          return updates.state
        })
        .finally(() => {
          updateRequest = null
        })
      return updateRequest
    }

    /** Fast-forward the checkout on the host; the host reloads the plugin itself. */
    function requestUpdateApply() {
      if (updates.state.status === 'applying') return Promise.resolve(null)
      publishUpdate({ status: 'applying', data: updates.state.data })
      return requestJson(UPDATE_ROUTE, { method: 'POST', headers: { accept: 'application/json' } }, UPDATE_APPLY_TIMEOUT_MS)
        .then((payload) => {
          if (typeof payload.ok !== 'boolean' || typeof payload.applied !== 'boolean') throw invalidResponse()
          return payload
        })
        .catch((error) => {
          publishUpdate({
            status: 'ready',
            data: updates.state.data,
            applyError: error,
          })
          return null
        })
    }

    /** Apply a checkout update from the settings row or the load-time prompt. */
    function applyUpdateWithFeedback(t) {
      showToast('info', translate(t, 'update.updating'))
      return requestUpdateApply().then((payload) => {
        if (payload === null) {
          showToast('error', translate(t, 'update.applyFailed', {
            reason: requestErrorMessage(t, readUpdate().applyError ?? ''),
          }))
          requestUpdateCheck({ force: true })
          return null
        }
        if (payload.ok === true && payload.applied === true) {
          showToast('info', translate(t, payload.reloading === true ? 'update.applied' : 'update.appliedRestart', {
            latest: typeof payload.latest === 'string' && payload.latest !== '' ? payload.latest : '',
          }))
          if (payload.reloading !== true) requestUpdateCheck({ force: true })
          return payload
        }
        const reasonKey = 'update.reason.' + String(payload.reason ?? 'error')
        const translated = translate(t, reasonKey)
        const reason = translated === reasonKey
          ? String(payload.detail ?? payload.reason ?? 'error')
          : translated
        showToast('error', translate(t, 'update.applyFailed', { reason }))
        requestUpdateCheck({ force: true })
        return payload
      })
    }

    // ── toast store ──────────────────────────────────────────────────────

    const toastListeners = new Set()
    /** 同一会话、文件、位置和编辑器的打开请求只允许一个同时执行。 */
    const openRequests = new Set()
    let toastValue = null
    let toastTimer = null

    function publishToast(next) {
      toastValue = next
      for (const listener of toastListeners) listener()
    }

    function subscribeToast(listener) {
      toastListeners.add(listener)
      return () => {
        toastListeners.delete(listener)
      }
    }

    function readToast() {
      return toastValue
    }

    function dismissToast() {
      if (toastTimer !== null) {
        clearTimeout(toastTimer)
        toastTimer = null
      }
      if (toastValue !== null) publishToast(null)
    }

    /**
     * Show one frame-wide status line. `options.actions` adds buttons;
     * `options.persistent` keeps the line until a button dismisses it, and
     * `options.duration` overrides the automatic hide delay.
     */
    function showToast(kind, text, options = {}) {
      if (toastTimer !== null) {
        clearTimeout(toastTimer)
        toastTimer = null
      }
      const actions = Array.isArray(options.actions) ? options.actions : []
      const toast = { kind, text, actions: actions.length === 0 ? null : actions, icon: options.icon ?? null }
      publishToast(toast)
      if (options.persistent === true) return
      const duration = typeof options.duration === 'number' ? options.duration : kind === 'error' ? 7000 : 3200
      toastTimer = setTimeout(() => {
        toastTimer = null
        if (toastValue === toast) publishToast(null)
      }, duration)
    }

    /** Dispose the stores' timers and listeners. */
    function disposeStores() {
      if (toastTimer !== null) clearTimeout(toastTimer)
      toastTimer = null
      toastValue = null
      toastListeners.clear()
      editorListeners.clear()
      discovery.listeners.clear()
      discovery.state = { status: 'idle', available: [] }
      discoveryRequest = null
      openRequests.clear()
      updates.listeners.clear()
      updates.state = { status: 'idle' }
      updateRequest = null
    }

    // ── click target reading ─────────────────────────────────────────────

    /** Walk up from the event target to the shipped file-reference chip. */
    function mentionButtonOf(node) {
      let element = node !== null && typeof node === 'object' && node.nodeType === 1 ? node : null
      while (element !== null && element !== document.body) {
        if (element.tagName === 'BUTTON' && isMentionButton(element)) return element
        element = element.parentElement
      }
      return null
    }

    function isMentionButton(element) {
      const className = typeof element.className === 'string' ? element.className : ''
      return MENTION_CLASS.test(className) && element.disabled !== true
    }

    /**
     * Read the path and optional position a chip stands for.
     * The shipped chip keeps the authored path in `title` (its click closure
     * holds the destination's `#L<n>` line, which React does not expose to the
     * DOM), so the visible label is the position channel.
     */
    function targetOf(button) {
      const title = (button.getAttribute('title') ?? '').trim()
      const label = (button.textContent ?? '').trim()
      let path = title
      if (path === '') {
        if (label.length === 0 || label.length > MAX_LABEL_LENGTH) return null
        if (!/[\\/]/.test(label) || /[\r\n]/.test(label)) return null
        path = label
      }
      return { path, ...positionOf(label) }
    }

    /**
     * Parse a line (and optional column) out of a chip's visible label.
     *
     * The Harness exposes only the path as a DOM attribute; the destination's
     * `#L<n>` fragment lives in the click closure, which React keeps out of the
     * DOM, so the label text is the only position channel. Models write that
     * position in several shapes: `file.ts:12`, `file.ts:12:4`, `#L12`, a
     * `:12-20` / `:12–20` / `:12-L20` range, or a prose label such as `第 12 行` or
     * `line 12`. A range keeps its first line, the line an editor's goto takes.
     */
    function positionOf(label) {
      if (label.length === 0 || label.length > MAX_LABEL_LENGTH) return {}
      /** A positive safe integer, or undefined for any other spelling. */
      const lineOf = (value) => {
        const line = Number(value)
        return Number.isSafeInteger(line) && line > 0 ? line : undefined
      }
      // Markdown destination fragment: `#L12`, `#L12-L20`.
      const fragment = /#L(\d+)(?:-L?\d+)?$/u.exec(label)
      if (fragment !== null) {
        const line = lineOf(fragment[1])
        return line === undefined ? {} : { line }
      }
      // Prose label in Chinese: `第 12 行`, `第 12–20 行`, `第 12 行起`.
      const chinese = /第\s*(\d+)\s*(?:[-–—~～至到]\s*\d+\s*)?行(?:起)?\s*[)）]?$/u.exec(label)
      if (chinese !== null) {
        const line = lineOf(chinese[1])
        return line === undefined ? {} : { line }
      }
      // Prose label in English: `line 12`, `lines 12–20`.
      const english = /(?:^|[\s(（])lines?\s*(\d+)(?:\s*[-–—~～至到]\s*\d+)?\s*[)）]?$/iu.exec(label)
      if (english !== null) {
        const line = lineOf(english[1])
        return line === undefined ? {} : { line }
      }
      // DSH 可能将 #L12-L20 显示为 :12-L20；兼容两端的 L，并取范围起始行。
      const suffix = /[:：]L?(\d+)(?:\s*[-–—~～]\s*L?\d+)?(?::(\d+))?$/u.exec(label)
      if (suffix !== null) {
        const line = lineOf(suffix[1])
        if (line === undefined) return {}
        const column = lineOf(suffix[2] ?? '')
        return column === undefined ? { line } : { line, column }
      }
      return {}
    }

    /**
     * Read the changed-files card button behind a click. A finished turn's
     * edited-files card keeps each file's resolved path in the hidden node its
     * button points at with `aria-describedby`; the fold toggle and the
     * multi-file header point at no such node and keep their review behavior.
     */
    function changedFileOf(node) {
      const element = node !== null && typeof node === 'object' && node.nodeType === 1 ? node : null
      const button = element?.closest?.('button') ?? null
      if (button === null) return null
      if (button.closest('[data-changed-files]') === null) return null
      const describedBy = button.getAttribute('aria-describedby')
      if (describedBy === null) return null
      const path = (document.getElementById(describedBy)?.textContent ?? '').trim()
      return path === '' ? null : { path }
    }

    /** Short human label for a toast: base name plus the requested line. */
    function displayTarget(target) {
      const name = target.path.split(/[\\/]/).pop() || target.path
      return target.line === undefined ? name : `${name}:${target.line}`
    }

    // ── icons ────────────────────────────────────────────────────────────

    function CheckIcon() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'M3 8.5 6.2 11.5 13 4.5',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }))
    }

    function AlertIcon() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M8 2.2 14.4 13.4H1.6L8 2.2Z', stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round' }),
        h('path', { d: 'M8 6.2v3.4', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }))
    }

    function UpdateIcon() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'M8 2.5v7M5.2 6.7 8 9.5l2.8-2.8',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
        h('path', { d: 'M3 13h10', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }))
    }

    function ChevronIcon() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', className: 'dsh-oii-chevron', 'aria-hidden': 'true' },
        h('path', {
          d: 'M4 6l4 4 4-4',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }))
    }

    function SelectedIcon() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', className: 'dsh-oii-check', 'aria-hidden': 'true' },
        h('path', {
          d: 'M3 8.5 6.2 11.5 13 4.5',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }))
    }

    // ── views ────────────────────────────────────────────────────────────

    /** Frame-wide status line for a click that is being carried out. */
    function ToastView() {
      const toast = React.useSyncExternalStore(subscribeToast, readToast, readToast)
      if (toast === null) return null
      const actions = Array.isArray(toast.actions) ? toast.actions : []
      return h('div', {
        className: 'dsh-oii-toast',
        'data-kind': toast.kind,
        'data-interactive': actions.length === 0 ? undefined : 'true',
        role: toast.kind === 'error' ? 'alert' : 'status',
      },
      h('span', { className: 'dsh-oii-toast-icon' },
        toast.icon === 'update' ? h(UpdateIcon) : toast.kind === 'error' ? h(AlertIcon) : h(CheckIcon)),
      h('span', { className: 'dsh-oii-toast-text' }, toast.text),
      actions.length === 0
        ? null
        : h('span', { className: 'dsh-oii-toast-actions' },
          ...actions.map((action) => h('button', {
            type: 'button',
            className: 'dsh-oii-toast-action',
            'data-primary': action.primary === true ? 'true' : undefined,
            onClick: () => {
              dismissToast()
              if (typeof action.onClick === 'function') action.onClick()
            },
          }, action.label))))
    }

    /**
     * General-settings row: pick the IDE that opens file references.
     * Mirrors the shipped two-column preference row and its anchored menu.
     */
    function EditorRow(props) {
      const t = props.t ?? props.translate
      const editor = React.useSyncExternalStore(subscribeEditor, readEditor, readEditor)
      const detected = React.useSyncExternalStore(subscribeDiscovery, readDiscovery, readDiscovery)
      const [open, setOpen] = React.useState(false)
      const [anchor, setAnchor] = React.useState(null)
      const selectorRef = React.useRef(null)
      const menuRef = React.useRef(null)

      React.useEffect(() => {
        ensureDiscovery({ force: true })
      }, [])

      // Ready detection narrows the list to installed IDEs; loading and failure
      // keep every supported IDE selectable.
      const options = detected.status === 'ready'
        ? EDITORS.filter((entry) => detected.available.includes(entry.id))
        : EDITORS
      const noEditors = detected.status === 'ready' && options.length === 0

      const closeMenu = React.useCallback((restoreFocus) => {
        setOpen(false)
        if (restoreFocus === true) selectorRef.current?.focus({ preventScroll: true })
      }, [])

      const openMenu = React.useCallback(() => {
        ensureDiscovery()
        const element = selectorRef.current
        if (element === null) return
        const rect = element.getBoundingClientRect()
        setAnchor({
          top: Math.round(rect.bottom + 6),
          right: Math.max(12, Math.round(window.innerWidth - rect.right)),
          minWidth: Math.max(180, Math.round(rect.width)),
        })
        setOpen(true)
      }, [])

      React.useEffect(() => {
        if (!open) return undefined
        const onPointerDown = (event) => {
          const menu = menuRef.current
          const selector = selectorRef.current
          if (menu !== null && event.target instanceof Node && menu.contains(event.target)) return
          if (selector !== null && event.target instanceof Node && selector.contains(event.target)) return
          closeMenu(false)
        }
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          closeMenu(true)
        }
        const onViewportChange = () => closeMenu(false)
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown, true)
        window.addEventListener('resize', onViewportChange)
        window.addEventListener('scroll', onViewportChange, true)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown, true)
          window.removeEventListener('resize', onViewportChange)
          window.removeEventListener('scroll', onViewportChange, true)
        }
      }, [open, closeMenu])

      const selectedLabel = noEditors ? translate(t, 'settings.noneShort') : editorLabel(t, editor)
      const description = noEditors
        ? translate(t, 'settings.description') + ' ' + translate(t, 'settings.none')
        : detected.status === 'error'
          ? translate(t, 'settings.detectionFailed')
          : translate(t, 'settings.description')
      const selector = h('button', {
        ref: selectorRef,
        type: 'button',
        className: 'dsh-oii-selector',
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        'aria-label': translate(t, 'settings.title'),
        disabled: noEditors,
        onClick: () => {
          if (noEditors) return
          if (open) closeMenu(false)
          else openMenu()
        },
      }, selectedLabel, h(ChevronIcon))

      const menu = open && anchor !== null
        ? ReactDOM.createPortal(
          h('div', {
            ref: menuRef,
            className: 'dsh-oii-menu',
            role: 'menu',
            style: { top: anchor.top + 'px', right: anchor.right + 'px', minWidth: anchor.minWidth + 'px' },
            onKeyDown: (event) => {
              const items = [...(menuRef.current?.querySelectorAll('[role="menuitemradio"]') ?? [])]
              const index = items.indexOf(document.activeElement)
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                const step = event.key === 'ArrowDown' ? 1 : -1
                const next = items[(index + step + items.length) % items.length]
                next?.focus()
              } else if (event.key === 'Home' || event.key === 'End') {
                event.preventDefault()
                items[event.key === 'Home' ? 0 : items.length - 1]?.focus()
              }
            },
          },
          options.map((entry) => h('button', {
            key: entry.id,
            type: 'button',
            role: 'menuitemradio',
            'aria-checked': entry.id === editor,
            className: 'dsh-oii-menuItem',
            onClick: () => {
              writeEditor(entry.id)
              closeMenu(true)
            },
          }, h('span', null, editorLabel(t, entry.id)), entry.id === editor ? h(SelectedIcon) : null))),
          document.body,
        )
        : null

      return [
        h('div', { key: 'row', className: 'dsh-oii-row' },
          h('div', { className: 'dsh-oii-rowText' },
            h('div', { className: 'dsh-oii-title' }, translate(t, 'settings.title')),
            h('div', { className: 'dsh-oii-desc' }, description)),
          detected.status === 'error' || noEditors ? h('button', {
            type: 'button',
            className: 'dsh-oii-selector',
            onClick: () => ensureDiscovery({ force: true }),
          }, translate(t, 'settings.retry')) : null,
          selector),
        menu,
      ]
    }

    /**
     * General-settings row: check for a newer version. A linked git checkout is
     * compared with its repository and can be hot-updated here; a package
     * install is compared with the npm registry and updated from the Plugin
     * Manager.
     */
    function UpdateRow(props) {
      const t = props.t ?? props.translate
      const state = React.useSyncExternalStore(subscribeUpdate, readUpdate, readUpdate)
      React.useEffect(() => {
        requestUpdateCheck({ auto: true })
      }, [])

      const data = state.data
      const checking = state.status === 'checking'
      const applying = state.status === 'applying'
      // Only a git checkout can be fast-forwarded from this row.
      const updateReady = data !== undefined
        && data.mode === 'git'
        && data.updateAvailable === true
        && data.dirty !== true
        && data.trusted !== false
        && data.ahead === 0
        && data.reason === undefined
      const current = data !== undefined && typeof data.current === 'string' ? data.current : '—'
      const latest = data !== undefined && typeof data.latest === 'string' ? data.latest : ''
      // A docs-only or otherwise unbumped commit still counts as an update.
      const sameVersion = latest === '' || latest === current
      const behind = data !== undefined && typeof data.behind === 'number' ? String(data.behind) : ''

      let description
      if (state.status === 'error') {
        description = translate(t, 'update.error', { message: requestErrorMessage(t, state.error ?? state.message ?? '') })
      } else if (checking || data === undefined) {
        description = translate(t, 'update.checking')
      } else if (applying) {
        description = translate(t, 'update.updating')
      } else if (data.reason === 'disabled') {
        description = translate(t, 'update.disabled', { current })
      } else if (data.mode === 'managed' || data.reason === 'not-a-git-checkout') {
        if (data.updateAvailable === true) {
          description = translate(t, 'update.managedAvailable', {
            latest: sameVersion ? current : latest,
            current,
          })
        } else if (data.reason === 'registry-failed') {
          description = translate(t, 'update.managedFailed', {
            message: typeof data.detail === 'string' && data.detail !== ''
              ? data.detail
              : translate(t, 'update.reason.registry-failed'),
            current,
          })
        } else if (latest !== '') {
          description = translate(t, 'update.managedUpToDate', { current })
        } else {
          description = translate(t, 'update.managed', { current })
        }
      } else if (data.trusted === false) {
        description = translate(t, 'update.untrusted', { expected: data.expected ?? '' })
      } else if (data.reason !== undefined && data.reason !== 'up-to-date') {
        const reasonKey = 'update.reason.' + String(data.reason)
        const translated = translate(t, reasonKey)
        const message = typeof data.detail === 'string' && data.detail !== ''
          ? data.detail
          : translated === reasonKey ? String(data.reason) : translated
        description = translate(t, 'update.error', { message })
      } else if (data.updateAvailable === true) {
        if (data.dirty === true) {
          description = translate(t, 'update.dirty', { latest: sameVersion ? current : latest, current })
        } else if (sameVersion) {
          description = translate(t, 'update.availableCommits', { behind, current })
        } else {
          description = translate(t, 'update.available', { latest, current })
        }
      } else {
        description = translate(t, 'update.upToDate', { current })
      }

      const label = checking
        ? translate(t, 'update.buttonChecking')
        : applying
          ? translate(t, 'update.buttonUpdating')
          : updateReady
            ? sameVersion
              ? translate(t, 'update.buttonUpdateCommits', { behind })
              : translate(t, 'update.buttonUpdate', { latest })
            : translate(t, 'update.buttonCheck')

      const onClick = () => {
        if (checking || applying) return
        if (!updateReady) {
          requestUpdateCheck({ force: true })
          return
        }
        applyUpdateWithFeedback(t)
      }

      return h('div', { className: 'dsh-oii-row' },
        h('div', { className: 'dsh-oii-rowText' },
          h('div', { className: 'dsh-oii-title' }, translate(t, 'update.title')),
          h('div', { className: 'dsh-oii-desc' }, description)),
        h('button', {
          type: 'button',
          className: 'dsh-oii-selector',
          disabled: checking || applying,
          onClick,
        }, label))
    }

    /**
     * Invisible bridge installed with the current Session: a capture-phase click
     * listener that redirects file-reference chips, and the rows of a finished
     * turn's edited-files card, to the selected IDE.
     */
    function LinkBridge(props) {
      const sessionId = props.sessionId
      // The renderer binds `t` from the registration's `locale`; `translate`
      // is this package's own bound translator, kept as a fallback.
      const t = props.t ?? props.translate
      const useSessions = props.useSessions
      const editor = React.useSyncExternalStore(subscribeEditor, readEditor, readEditor)
      const cwd = typeof useSessions === 'function'
        ? useSessions((state) => (sessionId === undefined ? undefined : state.byId[sessionId]?.cwd))
        : undefined
      const latest = React.useRef({ sessionId, cwd, t, editor })
      latest.current = { sessionId, cwd, t, editor }

      React.useEffect(() => {
        ensureDiscovery()
        /** Send one file target to the host, with a toast for the outcome. */
        const openTarget = (target) => {
          const { sessionId: session, cwd: workspace, t: translateNow, editor: editorId } = latest.current
          const display = displayTarget(target)
          const editorName = editorLabel(translateNow, editorId)
          const body = { sessionId: session ?? null, path: target.path, editor: editorId }
          if (workspace !== undefined) body.cwd = workspace
          if (target.line !== undefined) body.line = target.line
          if (target.column !== undefined) body.column = target.column
          const requestKey = JSON.stringify(body)
          if (openRequests.has(requestKey)) return
          openRequests.add(requestKey)
          showToast('info', translate(translateNow, 'toast.opening', { target: display, editor: editorName }))
          requestJson(ROUTE, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }, OPEN_TIMEOUT_MS).then((payload) => {
            if (payload.ok !== true || typeof payload.path !== 'string' || payload.path === '') {
              if (typeof payload.message === 'string') throw new Error(payload.message)
              throw invalidResponse()
            }
            const openedIn = payload !== null && typeof payload.editor === 'string'
              ? editorLabel(translateNow, payload.editor)
              : editorName
            showToast('ok', translate(translateNow, 'toast.opened', { target: display, editor: openedIn }))
          }).catch((error) => {
            const message = requestErrorMessage(translateNow, error)
            showToast('error', translate(translateNow, 'toast.failed', { editor: editorName, message }))
          }).finally(() => {
            openRequests.delete(requestKey)
          })
        }
        const onClick = (event) => {
          if (event.defaultPrevented) return
          if (event.button !== 0) return
          // Modified clicks keep the shipped behavior (in-app preview / review).
          if (event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) return
          const changed = changedFileOf(event.target)
          let target = changed
          if (target === null) {
            const button = mentionButtonOf(event.target)
            if (button === null) return
            target = targetOf(button)
            if (target === null) return
          }
          event.preventDefault()
          event.stopPropagation()
          openTarget(target)
        }
        document.addEventListener('click', onClick, true)
        return () => {
          document.removeEventListener('click', onClick, true)
        }
      }, [])

      return null
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en: EN, zh: ZH }), 'open-in-ide: dictionaries')
        const translateNow = ctx.locale.bind(NS)
        ctx.effect(insertStyles, 'open-in-ide: styles')
        ctx.effect(disposeStores, 'open-in-ide: stores')

        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'open-in-ide',
          order: 100,
          locale: NS,
          inject: () => ({ translate: translateNow }),
        }, LinkBridge))

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'open-in-ide-toast',
          order: 10,
          locale: NS,
        }, ToastView))

        // General settings row: which IDE opens file references (default VS Code).
        ctx.slots.inject('settings.general.item', () => ctx.slots.register({
          name: 'settings.general.item',
          id: 'open-in-ide-editor',
          order: 18,
          locale: NS,
          inject: () => ({ translate: translateNow }),
        }, EditorRow))

        // General settings row: plugin self-update (check GitHub, hot reload).
        ctx.slots.inject('settings.general.item', () => ctx.slots.register({
          name: 'settings.general.item',
          id: 'open-in-ide-update',
          order: 19,
          locale: NS,
          inject: () => ({ translate: translateNow }),
        }, UpdateRow))

        // Background check once per page load: prompt for a newer plugin version,
        // and explain a host route that no longer answers JSON (usually a DSH
        // release this installed plugin predates) instead of failing silently.
        ctx.effect(() => {
          const timer = setTimeout(() => {
            requestUpdateCheck({ force: true, auto: true }).then((settled) => {
              if (settled.status === 'error') {
                if (settled.error?.code === 'invalid-response') {
                  showToast('error', translate(translateNow, 'update.notice.incompatible'), {
                    persistent: true,
                    actions: [{ label: translate(translateNow, 'update.notice.dismiss'), onClick: dismissToast }],
                  })
                }
                return
              }
              if (settled.status !== 'ready' || settled.data === undefined || settled.data.updateAvailable !== true) return
              const data = settled.data
              const current = typeof data.current === 'string' ? data.current : '—'
              const latest = typeof data.latest === 'string' && data.latest !== '' ? data.latest : current
              const behind = typeof data.behind === 'number' ? String(data.behind) : ''
              const signature = `${String(data.mode ?? '')}|${latest}|${behind}`
              if (readIgnoredUpdate() === signature) return
              const later = { label: translate(translateNow, 'update.buttonLater'), onClick: dismissToast }
              const dismiss = {
                label: translate(translateNow, 'update.buttonDismiss'),
                onClick: () => {
                  writeIgnoredUpdate(signature)
                  dismissToast()
                },
              }
              if (data.mode === 'managed') {
                showToast('info', translate(translateNow, 'update.notice.managed', { latest, current }), {
                  icon: 'update',
                  persistent: true,
                  actions: [later, dismiss],
                })
                return
              }
              showToast('info', translate(translateNow, 'update.notice.git', { latest }), {
                icon: 'update',
                persistent: true,
                actions: [
                  later,
                  {
                    label: translate(translateNow, 'update.buttonUpdateNow'),
                    primary: true,
                    onClick: () => { applyUpdateWithFeedback(translateNow) },
                  },
                ],
              })
            })
          }, UPDATE_NOTICE_DELAY_MS)
          return () => {
            clearTimeout(timer)
          }
        }, 'open-in-ide: update check timer')
      },
    }
  },
})
