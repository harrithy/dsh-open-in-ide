# dsh-open-in-ide

[![npm version](https://img.shields.io/npm/v/dsh-open-in-ide)](https://www.npmjs.com/package/dsh-open-in-ide)
[![license](https://img.shields.io/npm/l/dsh-open-in-ide)](LICENSE)

**English** | [中文](README.zh.md)

Open file references from the [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)
chat in your IDE — **Visual Studio Code by default**, or any detected VS Code
family / JetBrains IDE — positioned at the referenced line, instead of the in-app
document preview.

A DeepSeek Harness plugin (bundle + browser half). Tested with DeepSeek Harness
`0.2.2-rc.1` and `0.3.0-rc.1` (Desktop / Web profile).

Supported editors, detected on the machine hosting the Harness:

* **VS Code family** (`--goto <path>:<line>:<column>`): Visual Studio Code,
  VS Code Insiders, Cursor, Windsurf.
* **JetBrains family** (`--line <line> <path>`): IntelliJ IDEA, PyCharm, WebStorm,
  GoLand, CLion, PhpStorm, Rider, RubyMine, DataGrip, RustRover.

## Where to find it

After installing the bundle, reload the Harness page once.

### 1. Enable it — Plugins page → Installed (已安装)

![The plugin listed on the Plugins page](docs/plugins-installed.png)

The bundle appears as **“Open File Links in Your IDE”** (Chinese UI:
“在 IDE 中打开文件链接”) with its on/off switch.

### 2. Choose your IDE — Settings → General → “IDE for file links” (打开文件的 IDE)

![The IDE selector in General settings](docs/settings-general.png)

The row lists only the IDEs detected on the machine hosting the Harness;
**Visual Studio Code is the default**, and the first detected IDE is used when
VS Code is not installed.

## Features

* **Plain click** on a file-reference chip in an assistant message opens that
  file in the selected IDE at the referenced line.
* A plain click on a row of the finished turn's **edited-files card** opens that
  changed file in the selected IDE too. The card's header and its fold control
  keep opening the turn's review in the right Sidebar.
* **The file's project opens with it.** For the VS Code family the host finds the
  nearest project root (`.git`/`.hg`, else `package.json`, `Cargo.toml`,
  `pom.xml`, …) and passes it as a folder argument, so VS Code opens or reuses
  the **project window** instead of dropping a loose file into the most recently
  used window. A file without any project marker opens as before.
* After opening, the editor window is **brought to the foreground** (and restored
  if it was minimized). Windows compiles a small Win32 helper once (the .NET
  Framework compiler Windows ships) and runs that exe, which polls for the
  window and raises it as soon as it appears; a host without the compiler falls
  back to a PowerShell script. macOS activates via `osascript`; Linux tries
  `wmctrl`/`xdotool`. The raise runs in the background, so a click is reported
  as soon as the editor accepted the file, without waiting for the window.
* **Two editor families**: VS Code / VS Code Insiders / Cursor / Windsurf are
  launched with `--goto`; JetBrains IDEs (IntelliJ IDEA, PyCharm, WebStorm,
  GoLand, CLion, PhpStorm, Rider, RubyMine, DataGrip, RustRover) with
  `--line <line> <path>`. The browser only names an editor id from a fixed set.
* **Settings → General → “IDE for file links”** lists only the IDEs the host can
  actually launch, detected by scanning known install locations and `PATH` on
  every request. The default is Visual Studio Code; when it is not installed the
  first detected IDE is used, and a saved choice that is no longer installed is
  reconciled the same way.
* Clicking a **directory** reference opens it as a workspace folder.
* **Alt / Shift / Ctrl + click** keeps the shipped behavior: the in-app preview
  for a file reference, the review tab for an edited-files row.
* A toast names the target and the IDE, including failures (missing file,
  uninstalled editor, launch error).
* No build step, no dependencies, no telemetry. The browser half ships as the
  package's `./client` export; the host half only uses Node built-ins.

* Open requests validate the host's success response and time out; repeated
  clicks on the same pending target are deduplicated. Settings offers **Scan
  again** when IDE discovery fails or finds no supported editor.

## Requirements

* A DeepSeek Harness Web GUI (Desktop or a `web` profile). The host composition
  must provide `webServer`, `connection`, `subprocess`, `fs`, and `sessions`;
  the desktop and web profiles do.
* At least one supported IDE:
  * **VS Code family**: Visual Studio Code, VS Code Insiders, Cursor, Windsurf.
  * **JetBrains family**: IntelliJ IDEA, PyCharm, WebStorm, GoLand, CLion,
    PhpStorm, Rider, RubyMine, DataGrip, RustRover.
* Compatibility note: the browser half keys off the shipped chat's
  file-reference chip markup (`_fileMention_*` buttons with the authored path in
  `title`). A future Harness UI change may need an update here; pin or report
  the Harness version when filing an issue.

## Install

The plugin is published on npm as
[`dsh-open-in-ide`](https://www.npmjs.com/package/dsh-open-in-ide) and is a
standard DSH bundle, installed through the Plugin Manager (the **Plugins** page
in the left sidebar) or the `plugin_manager` tool.

### Through the Plugin Manager

The Plugin Manager is the Harness's **Plugins** page in the left sidebar. Open
it, choose **+ Add plugin**, and paste one of: the npm package name
(`dsh-open-in-ide`), this repository's URL
(`https://github.com/harrithy/dsh-open-in-ide`), or the absolute path of a local
checkout.

![The Plugins entry in the left sidebar](docs/plugins-sidebar.png)

![The Plugins page with its Add plugin button](docs/plugins-add.png)

![The Add plugin dialog with this repository's URL](docs/plugins-add-dialog.png)

The dialog also picks the install source (for example the mainland-China
mirror). Only use sources you trust: as the dialog warns, a plugin runs with the
Harness user's permissions. The two install kinds below differ only in how it is
updated later — a local checkout path installs as `link:` and self-updates from
GitHub; the npm package name is updated from this same Plugins page.

### From npm (easiest)

In the Harness, install the bundle by name. Either use **+ Add plugin** on the
Plugins page (see above) with the spec `dsh-open-in-ide`, or ask the agent to run
the `plugin_manager` tool with `action: install_bundle` and
`target: "dsh-open-in-ide"`. The profile package manager can also do it:

```bash
dsh plugin --profile <profile> add dsh-open-in-ide
```

### From a git checkout (enables self-update)

A local checkout install links the directory, so the plugin can update itself
from GitHub hot, and later edits apply live.

1. Clone the repository:

   ```bash
   git clone https://github.com/harrithy/dsh-open-in-ide.git
   ```

2. Install the bundle from that directory. In the Harness, paste the absolute
   directory path into **+ Add plugin** on the Plugins page (see above), or ask
   the agent to run the `plugin_manager` tool with `action: install_bundle` and
   this absolute directory as `target`. A `link:` install from the profile's
   package manager works too:

   ```bash
   dsh plugin --profile <profile> add link:/path/to/dsh-open-in-ide
   ```

3. **Reload the Harness page** (`F5`). The bundle `dsh-open-in-ide` and row
   `open-in-ide` appear on the Plugins page, and a new row appears in
   Settings → General (see [Where to find it](#where-to-find-it)).

Both installs get the same features; only the self-updater follows the install
kind: a linked checkout pulls from GitHub and reloads in place, while an npm
install is updated from the Plugins page.

## Auto update

When the plugin is installed from a **git checkout** (a `link:` install, as
described above), it can update itself while Harness keeps running:

* The page checks the configured repository once per load (`updateCheck`,
  default on), and the **Settings → General → “Plugin updates”** row has a
  check button at any time.
* When the remote has new commits the row shows the new version and an
  **Update** button. Updating runs `git pull --ff-only` in the checkout and then
  asks HMR to reload the plugin in place — no Harness restart.
* The page-load check also raises a dismissible prompt with **Update now**,
  **Later**, and **Don't remind me** actions, so an update does not depend on
  opening Settings.
* The updater only trusts the configured `updateRepository` origin. It refuses
  a dirty working tree, a foreign origin, and non-fast-forward histories.

A **package-manager install** cannot be pulled this way, but the same row still
announces a newer published version: the host asks the configured npm registry
(`updateRegistry`, default `https://registry.npmjs.org`) for the package's
`latest` version and compares it with the installed one. The row then points at
the **Plugins** page for the actual update. The page-load check raises the same
notice as a dismissible prompt; **Don't remind me** silences that version until
the registry publishes a newer one. The plugin never installs packages itself.
If the update route answers with a non-JSON body — what an out-of-date plugin
installed on a newer DSH produces — the page says the plugin may be incompatible
and points at the **Plugins** page.

Checkout updates need `git` on `PATH` and network access to the repository;
package-update notices need network access to the registry.

## Usage

* Click a file reference such as `src/app.ts:42` in an answer. The file opens in
  the selected IDE at line 42.
* Choose the IDE in **Settings → General → “IDE for file links”**. The row lists
  the IDEs detected on the machine hosting the Harness.
* The choice is stored in the browser (`localStorage`, key
  `dsh.open-in-ide.editor`); the legacy key of the plugin's former name is read
  once for migration.
* Line/column come from the visible chip label: `path:42`, `path:42:7`,
  `#L42`, a `:42–50` / `:42-L50` range (its first line), or a prose label such as
  `第 42 行` or `line 42`. The harness exposes only the path as a DOM
  attribute, so the label is the only position channel. Absolute and
  workspace-relative paths are both accepted; relative paths resolve against
  the Session's workspace directory on the host.
* The column (when present) is only forwarded to VS Code-family launchers;
  JetBrains launchers receive the line only.
* Directories open as workspace folders.

## Configuration

The row config lives in `cordis.patch.yml`; override it in the profile's own
`cordis.patch.yml` to tune behavior (the user patch layer survives plugin
updates):

```yaml
- id: open-in-ide
  config:
    command: 'C:\Users\me\AppData\Local\Programs\Microsoft VS Code\bin\code.cmd'
    reuseWindow: true
```

| Field | Default | Meaning |
|---|---|---|
| `command` | `''` | Explicit editor CLI: a bare PATH name (`code`) or an absolute path (`...\bin\code.cmd`). When set it wins over the Settings selector; empty keeps the selector authoritative. |
| `commandKind` | `vscode` | Launcher contract used for a configured `command`: `vscode` (`--goto`) or `jetbrains` (`--line`). Ignored while `command` is empty. |
| `editor` | `vscode` | Fallback IDE when a request carries no selection: any supported id, e.g. `vscode`, `cursor`, `idea`, `pycharm`, `webstorm`. |
| `reuseWindow` | `false` | Add `--reuse-window` so the file opens in the most recent window (VS Code family only). VS Code already routes files into a window that has the containing folder open. |
| `openProjectFolder` | `true` | Pass the file's project root as a folder argument so VS Code opens or reuses the project window (VS Code family only). Set `false` to let VS Code decide. |
| `projectMarkers` | built-in list | Override the project-root markers: file or directory names without separators, e.g. `['.git', 'package.json', 'Cargo.toml']`. |
| `focusWindow` | `true` | Bring the editor window to the foreground after opening it (restore if minimized). Disable to let the OS decide. |
| `focusDelayMs` | `0` | Extra delay before the Windows helper starts looking for the editor window, in milliseconds. The helper then polls until the window appears (up to ~3 s), so a cold-started editor is raised as soon as its window exists. |
| `updateCheck` | `true` | Check the repository for a newer version once per page load. The settings row's check button works regardless. |
| `updateRepository` | this GitHub URL | Repository the updater is allowed to pull from; a different origin is refused. |
| `updateRegistry` | `https://registry.npmjs.org` | Registry queried for a package-manager install's latest published version. |
| `updateDirectory` | plugin directory | Checkout directory to update (defaults to the directory this plugin was loaded from). |
| `extraArgs` | `[]` | Extra arguments placed before the target arguments, e.g. `["-n"]`. |
| `launchWatchMs` | `2000` | Early-failure watch window for the detached launcher; a launcher still running when it closes counts as launched. |

## Detection and launch resolution

The host serves two routes, both fenced by the composition's connection trust
checks (Host/Origin fence plus browser authentication):

* `GET /open-in-ide/editors` — probes each supported editor id on every request
  (cheap existence checks plus in-process `PATH` lookups) and answers which ones
  this host can launch.
* `POST /open-in-ide/open` — validates `{ sessionId, path, line, column,
  editor }`, resolves the path in the Session's workspace, then launches the
  selected editor detached with the family's contract and a credential-scrubbed
  environment.

Detection order:

* **Windows**:
  * VS Code family: known install roots under `%LOCALAPPDATA%` / `%ProgramFiles%`,
    then the IDE's CLI name on `PATH`. A machine where Cursor registered itself
    as `code` still resolves the `vscode` id to the real VS Code install,
    because known roots are tried before `PATH`.
  * JetBrains: Toolbox launcher scripts
    (`%LOCALAPPDATA%\JetBrains\Toolbox\scripts\<cli>.cmd`), Toolbox apps
    (`…\Toolbox\apps\<app>\ch-<n>\<version>\bin\<exe>`), standalone installs
    (`%ProgramFiles%\JetBrains\<Product 2024.x>\bin\<exe>`), then the CLI name
    on `PATH`.
* **macOS**: VS Code family uses the `.app` bundle's
  `Contents/Resources/app/bin/<cli>`; JetBrains uses
  `<App>.app/Contents/MacOS/<cli>`. Both fall back to `PATH`.
* **Linux**: known install paths (`/opt/...`, `/usr/bin/...`, snap paths) and the
  JetBrains Toolbox scripts directory under `~/.local/share/JetBrains`, then
  `PATH`.

The browser never sends a command line: it names an editor id from a fixed set,
and the host resolves it to an executable it verified.

## Limits

* Only the shipped Markdown file-reference chips and the rows of a finished
  turn's edited-files card are redirected; the card's header and fold control
  still open the review, and tool-call card file names, delivered-file cards, and
  the document preview keep their own openers.
* Supported editors and their launcher contracts: VS Code family
  (`--goto <path>:<line>:<col>`) and the JetBrains family
  (`--line <line> <path>`). A custom `command` must accept the contract named by
  `commandKind`.
* Detection covers the editor ids listed above. A portable build not on `PATH`,
  or an editor outside those families, needs `command`.
* The column (when present) is only forwarded to the VS Code family; JetBrains
  launchers receive the line only.
* Window raising is best-effort: Windows uses a small compiled helper (or the
  PowerShell fallback) and an unusual foreground policy or security tool can
  still refuse the change, while macOS and Linux depend on `osascript` /
  `wmctrl` / `xdotool` being available.
* Project-folder injection is heuristic and VS Code-family only: it walks up to
  the nearest `.git`/`.hg` or manifest marker. JetBrains IDEs keep their own
  project management and receive only the file/line; no folder is passed.
* Self-update only works for git checkouts whose origin matches
  `updateRepository`, and requires `git` plus network access. Local uncommitted
  changes block it on purpose; commit or stash them first.
* Line/column come from the visible chip label (`path:42`, `#L42`, `:42–50`, `:42-L50`,
  `第 42 行`, `line 42`, …); when the label carries no position, the file opens
  without a line target.
* The editor choice is per browser (`localStorage`); another browser or origin
  keeps its own choice.

## Development

```text
index.js               Host half: detection + open routes, launch logic
client.js              Browser half: settings row, click bridge, toasts
cordis.patch.yml       Bundle row declaration + defaults
locale/{en,zh}.json    Plugin Manager title/description
icon.svg               Plugin artwork
docs/                  Screenshots used by this README
test/                  Browser, host-route, and Windows launcher regression checks
```

There is no build step: `index.js` is loaded by the Loader, `client.js` is served
to the browser as the package's `./client` export. A local directory install is
linked into the profile, so editing either file takes effect through HMR (client
immediately; host after the plugin row reloads).

On Windows the host compiles the small window-focus helper into
`%TEMP%\dsh-open-in-ide-focus.exe` (with a `.cs` source copy and a `.stamp`
marker beside it) when the plugin loads; the C# source lives in `index.js`, and
a source change triggers a rebuild. Without the .NET Framework compiler on the
machine it falls back to the PowerShell script
`%TEMP%\dsh-open-in-ide-focus.ps1`.

Run `npm test` from the source checkout; no dependencies need installing. Git
update tests use isolated temporary repositories with local remotes and no
network access. Windows tests capture the actual batch-launcher arguments and
compile the focus helper to check late process discovery without launching an
IDE. Commit/PR CI runs on Linux and Windows; publishing also runs the tests.

## Releases

Publishing is tag-driven. The workflow
(`.github/workflows/publish.yml`) publishes the `package.json` version to npm
through OIDC trusted publishing, so no token or 2FA prompt is involved:

1. Bump `version` in `package.json` to a version npm has not received yet.
2. Commit and push `main`.
3. Tag that commit and push the tag:

   ```bash
   git tag v0.3.3
   git push origin main v0.3.3
   ```

4. The tag runs the workflow: it syntax-checks both JS files, parses
   `package.json`, runs `npm pack --dry-run`, then publishes with the current npm
   CLI on Node 24.
5. Confirm the release:

   ```bash
   npm view dsh-open-in-ide version
   ```

One-time setup on npmjs.com: the package's **Settings → Trusted publishing**
must list GitHub Actions with repository `harrithy/dsh-open-in-ide` and workflow
`publish.yml`. The registry refuses an already-published version, so bump before
tagging.

## License

MIT — see [LICENSE](LICENSE).
