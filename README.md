# Dash

A local workspace for the projects on this machine, meant to replace a separate terminal emulator and editor for daily work. It provides:

- real terminals running your own shell, with SSH profiles, port forwarding and per-folder command history;
- a file explorer and editor that also opens folders on SSH machines, with viewers for images, audio, video, PDF, CSV, Word and Markdown, and an Excel editor;
- a **Browse Files** view to browse any folder on this machine or an SSH machine, download files or whole folders (ZIP) and upload files or folders;
- Source Control with side-by-side git diffs and commit messages written by Claude Haiku;
- Claude Code chat that shows your 5-hour and weekly usage limits and keeps Claude Code up to date;
- Claude Insights: what to improve (alerts with estimated cost, a fix, and the chats to look at), cost by day, model and project, which agents do the work, and a per-chat flow; Checks: ask Claude (haiku/sonnet/opus) how to improve using only the activity since the last check, an Apply button per suggestion that drafts it into the Claude panel, and a timeline of past asks, token-improvement chats and weekly token reports (`~/.claude/reports/token-weekly/`), plus change notes (`~/.claude/reports/token-changes/YYYY-MM-DD-*.md`) that each later ask reviews for 30 days
  checks and a per-session flow timeline, read from the local Claude Code transcripts;
- a database client for PostgreSQL, MySQL/MariaDB, SQL Server and SQLite, with backup and restore;
- the project dashboard: commands, processes, logs, Python envs and packages, for local and SSH projects.

It works on phones too: the side bar and Claude open as overlays and the activity bar moves to the bottom. On phones, the ✎ button next to **Views** in the Menu lets you choose which items sit on it (up to 5, e.g. Browse Files or Source Control) and move them up or down, in the same order as the desktop activity bar. On iPhone and iPad, touch and hold a row (Explorer, Source Control, Browse Files, Database, a tab…) to open the menu a right click opens on a computer; the buttons that appear on hover on a computer (stage, discard, SSH connect…) are always shown on touch screens. In the folder and file pickers, › opens a folder the way Tab does.

The layout follows VS Code, and the dark theme is One Dark Pro Darker. A light theme is one click away (☀ / ☾ in the title bar, **Theme** in the phone Menu).

![Dash overview: running processes and project cards](docs/screenshots/overview-dark.webp)

## Screenshots

The screenshots use demo projects and placeholder hosts. Every screen comes in both themes.

### Desktop

| | Dark | Light |
|---|---|---|
| **Overview**: all projects, running processes, ports and memory | ![Overview, dark](docs/screenshots/overview-dark.webp) | ![Overview, light](docs/screenshots/overview-light.webp) |
| **Project**: commands, process stats and live logs | ![Project dashboard, dark](docs/screenshots/project-dark.webp) | ![Project dashboard, light](docs/screenshots/project-light.webp) |
| **Explorer, editor and terminals** (split panes) | ![Editor and terminal, dark](docs/screenshots/editor-terminal-dark.webp) | ![Editor and terminal, light](docs/screenshots/editor-terminal-light.webp) |
| **Source Control**: changes and side-by-side diff | ![Source Control, dark](docs/screenshots/source-control-dark.webp) | ![Source Control, light](docs/screenshots/source-control-light.webp) |
| **Database**: schema tree, SQL editor and results | ![Database, dark](docs/screenshots/database-dark.webp) | ![Database, light](docs/screenshots/database-light.webp) |
| **Search** in the current folder | ![Search, dark](docs/screenshots/search-dark.webp) | ![Search, light](docs/screenshots/search-light.webp) |
| **Browse Files**: this machine and SSH hosts, with the CSV viewer | ![Browse Files, dark](docs/screenshots/browse-files-dark.webp) | ![Browse Files, light](docs/screenshots/browse-files-light.webp) |
| **Markdown** with live preview | ![Markdown preview, dark](docs/screenshots/markdown-dark.webp) | ![Markdown preview, light](docs/screenshots/markdown-light.webp) |
| **Settings** and SSH profiles | ![Settings, dark](docs/screenshots/settings-dark.webp) | ![Settings, light](docs/screenshots/settings-light.webp) |

### Phone

| | Overview | Terminal | Explorer | Diff | Menu |
|---|---|---|---|---|---|
| **Dark** | ![Phone overview, dark](docs/screenshots/mobile-overview-dark.webp) | ![Phone terminal, dark](docs/screenshots/mobile-terminal-dark.webp) | ![Phone explorer, dark](docs/screenshots/mobile-explorer-dark.webp) | ![Phone diff, dark](docs/screenshots/mobile-diff-dark.webp) | ![Phone menu, dark](docs/screenshots/mobile-menu-dark.webp) |
| **Light** | ![Phone overview, light](docs/screenshots/mobile-overview-light.webp) | ![Phone terminal, light](docs/screenshots/mobile-terminal-light.webp) | ![Phone explorer, light](docs/screenshots/mobile-explorer-light.webp) | ![Phone diff, light](docs/screenshots/mobile-diff-light.webp) | ![Phone menu, light](docs/screenshots/mobile-menu-light.webp) |

## Install and run

Dash runs on macOS and Linux and needs Node ≥ 22.5 (for `node:sqlite`), `git`, `bash` and `ssh`. `npm install` compiles `node-pty`, so a C compiler and Python 3 must be present.

### macOS

1. Install the command line tools (compiler, `git`, `make`), once:

   ```bash
   xcode-select --install
   ```

2. Install Node 22.5 or newer, with [Homebrew](https://brew.sh) or [nvm](https://github.com/nvm-sh/nvm):

   ```bash
   brew install node            # or: nvm install 22
   node -v                      # must print v22.5 or newer
   ```

3. Get Dash and install its packages:

   ```bash
   git clone https://github.com/namtao/dash.git ~/Projects/dash
   cd ~/Projects/dash
   npm install
   ```

4. Set the sign-in password (at least 12 characters) and start the server:

   ```bash
   npm run set-password
   node server.js               # http://127.0.0.1:8899
   ```

5. Open `http://127.0.0.1:8899` in Chrome, Brave, Edge, Arc, Safari or Firefox and sign in. On macOS Dash only accepts browsers on the loopback address; see [Security](#security) to allow another client.

### Linux

1. Install the build tools, `git` and `ssh`:

   ```bash
   sudo apt install build-essential python3 git openssh-client      # Debian, Ubuntu
   sudo dnf install gcc-c++ make python3 git openssh-clients         # Fedora
   sudo pacman -S base-devel python git openssh                      # Arch
   ```

2. Install Node 22.5 or newer. Distribution packages are often older, so check `node -v`; if it is too old, use [nvm](https://github.com/nvm-sh/nvm) (`nvm install 22`) or the [NodeSource](https://github.com/nodesource/distributions) packages.

3. Get Dash, set the password and start it, exactly as on macOS:

   ```bash
   git clone https://github.com/namtao/dash.git ~/Projects/dash
   cd ~/Projects/dash
   npm install
   npm run set-password
   node server.js               # http://127.0.0.1:8899
   ```

### Windows

Not supported yet: Dash relies on POSIX process groups, `bash` and `ssh` ControlMaster. Windows support is planned. Until then, WSL 2 with the Linux steps above is the closest option, but it is not tested.

### After the first start

- On first run Dash creates an empty `projects.json` next to `server.js`. Add projects with **＋** or **Scan** in the Projects view, or set the projects folder in **Settings → Projects & server**.
- Use another port with `PORT=9000 node server.js`.
- To keep Dash running after you close the terminal and start it when you log in, install it as a service (next section).
- Claude Code chat needs the `claude` CLI installed and signed in once in a terminal (`claude`).
- SSH profiles, remote folders and port forwards use `ssh` with `BatchMode=yes`, so set up a key or `ssh-agent` for each host (`ssh-copy-id deploy@203.0.113.10`) and check that `ssh deploy@203.0.113.10` logs in without a password.
- Optional tools are used when found on `PATH`: `pg_dump` / `psql` and `mysqldump` / `mysql` for database backup and restore, `rg` for faster search, `ruff`, `shellcheck`, `yamllint` and `shfmt` for checks and formatting, `uv` or `conda` for Python environments, and `tailscale` for remote access.

### Moving to a new machine

1. Install Dash on the new machine with the steps above.
2. On the old machine open **Settings → Export** and press **Export configuration (JSON)**; on the new one press **Import configuration…** in the same section and pick that file. Local paths are moved to the new home folder, so a file from `/home/me` works under `/Users/me`.
3. The export leaves secrets out, so enter database passwords again, and set the sign-in password with `npm run set-password`.
4. Copy your SSH keys (or create new ones) and recreate Python environments for your projects.

If both machines use the same home folder path, you can instead copy `projects.json` (it holds the database passwords, keep it private) and `.dash-history.jsonl` (command history) with `scp` while Dash is stopped on the new machine. Do not copy `.dash-auth.json` or `.dash-tls/`; set a new password and let Dash fetch a new certificate.

### Run with the system (systemd on Linux, launchd on macOS)

```bash
npm run service:install            # writes ~/.config/systemd/user/dash.service, enables and starts it
systemctl --user status dash
journalctl --user -u dash -f       # server log
systemctl --user restart dash
npm run service:uninstall
```

On macOS the same script writes `~/Library/LaunchAgents/local.dash.plist` and loads it with `launchctl`. The server log goes to `logs/dash-service.log`; restart with `launchctl kickstart -k gui/$(id -u)/local.dash`.

The service starts when you log in and restarts itself if it crashes. It uses the `PATH` of the shell where you ran the install script, so project commands can find conda, uv, npm and other tools. On Linux, to start Dash at boot without logging in, run `loginctl enable-linger $USER` once.

If Dash is already running elsewhere, for example in tmux, stop that copy first. Otherwise the port is taken and the install script only prints the command to start the service.

Stopping Dash stops foreground commands and closes all terminals. **Background** commands keep running and are adopted again the next time Dash starts; their stats line shows `adopted`. The service uses `KillMode=process` (systemd) or `AbandonProcessGroup` (launchd), so a restart does not kill them.

Install Dash as an app from the browser menu (**Install** / **Open as window**) to get its own window and free a few shortcuts that browser tabs reserve.

## Layout

| Area | Contents |
|------|----------|
| Title bar | Project tabs, current folder (click to switch: project, recent folder or any path), Go to file / commands, toggles for side bar, panel and Claude, theme |
| Activity bar (left) | Projects, Explorer, Browse Files, Search, Source Control, SSH, Database, Claude, Settings. Drag icons to reorder them; the order is saved on the server and shared with the phone nav bar ("Reset activity bar order" in the command palette restores it). |
| Editor tabs | Overview / project details, files, diffs, SQL queries, Settings. Tabs reopen after a reload, can be reordered by dragging and closed with a middle click. Unsaved tabs show ● and ask before closing. |
| Panel (bottom) | Terminal, Problems, History, Output (backup/restore logs). Hidden when the page opens; it appears when you open a terminal. |
| Claude (right) | Claude Code conversations |
| Status bar | Git branch; problems in the open file; Claude 5h / week usage; read-only flag and size of the open file; number of terminals |

The **current folder** is shared within a window: Explorer, Source Control, History, new terminals and new Claude conversations all use it.

**One tab per project.** The title bar holds project tabs, like VS Code windows inside one page. **Overview** is always first. Clicking a project opens its tab, or switches to it if it is already open, so a project never opens twice. Each project tab is its own workbench (`/index.html?w=<project id>` in a frame), with separate editor tabs, layout, current folder, terminals and Claude conversations. Switching tabs keeps everything running. Closing a project tab (✕ or middle click) asks first and then closes that project's terminals and Claude conversations. Use Ctrl+Shift+PageDown / PageUp to move between project tabs and Ctrl+Alt+P to pick a project. The open tabs are restored when you reload `/`.

## Features

### Terminal
- Each terminal is a PTY running your shell (`zsh -l` by default), so your prompt, plugins, aliases, autosuggestions, colors and atuin work as usual.
- Terminals keep running when the page reloads and are reattached with their recent output, as in tmux.
- Tabs on the right of the panel. Split right or down, rename (double-click or F2), kill.
- Copy on select, right click copies the selection or pastes when nothing is selected, and Ctrl+Shift+C / Ctrl+Shift+V copy and paste. Pasting a dangerous command (`rm -rf`, `git reset --hard`, `docker system prune`…) asks first. These match WezTerm and can be switched off in Settings.
- Find in the scrollback (Ctrl+Shift+F), font size (Ctrl+= / Ctrl+- / Ctrl+0), clickable links.
- On phones and tablets a key bar under the terminal adds the keys a touch keyboard lacks: Esc, Tab, Ctrl, Alt, arrows, Home / End, PgUp / PgDn, Enter, ^C and a few symbols. Ctrl and Alt apply to the next key, from the bar or the keyboard (Ctrl then `c` sends Ctrl+C). To copy text on a touch screen, tap **Sel**, drag over the text (or tap a word), then tap **Copy**; over plain http, where the browser blocks the clipboard, Dash opens the text in a box to copy from. "Terminal: show / hide extra keys" in the command palette toggles it on any device.

### Command history per folder
- Dash loads a small hook with your zsh or bash config (`shell-integration/`). The hook reports every command, its exit code and the folder it ran in.
- The **History** panel shows commands for this folder, this folder plus its subfolders, or every folder, with search and a "unique" toggle.
- Click a command to type it into the terminal, or click ▶ to run it. **Alt+R** opens a quick picker for the current folder, and **Alt+Shift+R** opens one for all folders.
- Commands that start with a space are not recorded. History is stored in `.dash-history.jsonl`.

### SSH
- Profiles have a label, host, user, port, an optional identity file, a remote folder to open and extra ssh arguments. They are saved in `projects.json`.
- Each profile shows a ROOT / LAN / VPN / CLOUD / WAN tag, as WezTerm does.
- Double-click a profile or press **Alt+S** to connect in a new terminal tab.
- **Open folder** shows a folder of that machine in the Explorer (`ssh://<profile>/path`). Files open, save, rename and delete over SSH, and new terminals start in that folder. Source Control runs git on that machine over SSH (pull/push use its git credentials); Claude works on local folders only.
- **Port forwarding** runs `ssh -N -L 127.0.0.1:<local>:<host>:<remote>`. Forwards can be saved in the profile and started or stopped with one click; running forwards are listed under the profile, and they stop when Dash stops.
- Passwords are not stored. Terminals can ask for one, but folders, remote projects and port forwards need a key or ssh-agent (they run ssh with `BatchMode=yes`).

### Explorer and editor
- Folder tree with git status colors, new / rename / delete, open a terminal here, copy path.
- File and folder icons come from **Atom Material Icons** (the `a-file-icon-vscode` VS Code icon theme, MIT license), copied into `public/icons/atom/`. Run `node scripts/sync-icons.js` to refresh them from the installed VS Code extension.
- **Ctrl+P** opens a file by name.
- Files open in Monaco (the VS Code editor). **Auto save** is on by default (1 s after you stop typing; change it in Settings). Ctrl+S saves too. If the file changed on disk since you opened it, Dash asks before overwriting, and auto save pauses for that file.
- **Viewers**: images, audio and video (mp3, wav, ogg, m4a, flac, mp4, webm, mov…; streamed with seeking, any size, also over SSH), PDF, CSV/TSV (as a table), Word `.docx`, and Excel `.xlsx` (one tab per sheet) where cells can be edited: double-click or type, Tab / Enter move, paste a block copied from a spreadsheet, Ctrl+S saves. Saving rewrites the workbook with ExcelJS, so charts, pivot tables, images and macros can be lost; new formulas are calculated when Excel opens the file. CSV and SVG can also be edited as text. Markdown and HTML files have a live **Preview** beside the editor (Ctrl+Shift+V). HTML from Markdown and Word files is sanitized; HTML pages run in a sandboxed frame with no access to Dash, and their relative CSS, JS and images load from the file's folder.
- **Format** (Shift+Alt+F): built in for JSON, CSS, HTML, JavaScript and TypeScript; prettier for YAML, Markdown, GraphQL, SCSS and Less; sql-formatter for SQL; and, when installed, ruff or black (Python), shfmt (shell), gofmt, rustfmt, clang-format, stylua and taplo.
- **Problems**: JavaScript and TypeScript are type-checked as in VS Code (undefined names, wrong types, wrong arguments; missing modules are ignored because the editor does not read `node_modules`), and JSON, CSS and HTML are validated. Python is checked for syntax errors, undefined names and unused imports with the standard library (`src/python-check.py`); shell with `bash -n`, YAML with prettier's parser, Go with `gofmt -e`. When ruff, shellcheck or yamllint are installed (e.g. `sudo pacman -S ruff shellcheck yamllint`), Dash uses them instead for many more rules. Errors are underlined in the editor, and the **Problems** tab in the bottom panel (Ctrl+Shift+M, or click the ⊗ ⚠ counter in the status bar) lists them for every open file; click one to jump to its line and column. F8 jumps to the next problem.
- On phones and tablets a key bar appears under the editor while it has the cursor: Esc, Tab, Ctrl, arrows, Home / End, Undo / Redo, Select all, Cut / Copy / Paste, Find and the symbols buried in the touch keyboard (`{ } [ ] < > | = _ \ ( ) ; ' "` and the backtick). **Sel** lets one finger drag to select (a tap selects a word), makes the arrows, Home and End extend the selection and Tab outdent. **Ctrl** applies to the next key, from the bar or the keyboard: Ctrl then `c`, `x`, `v`, `a`, `z`, `y`, `s`, `f`, `h`, `d`, `/`, `g`, `[` or `]` work as on a computer. Copy and Cut with nothing selected take the whole line. "Editor: show / hide extra keys" (also in the phone Menu) turns it off.
- **Read-only**: the lock in the editor bar, the status bar or the Explorer menu makes a file read-only, as the VS Code "read-only" extensions do. Dash remembers it per file.
- The status bar shows the size of the open file.
- **Generate file tree** (Explorer menu on a folder) produces a text tree you can copy, leaving out `.git`, `node_modules` and similar folders.
- **Download / Upload** in the Explorer menu work as in the Browse Files view below; files dropped from your computer onto the tree are uploaded to that folder.

### Browse Files (browse, download, upload)
- A tree of **Home**, **This computer** (`/`), every SSH profile (its default folder, else its home) and folders you add with **Go to folder…** (⌖) or **Add to Places**. **Show parent folder** moves a place up one level. Click a file to open it in the viewer or editor.
- **Download**: a file downloads as is; a folder downloads as a ZIP built while it streams (SSH folders are packed with `tar` on that machine). You can leave out `node_modules`, `.git`, `.venv` and similar folders. Symbolic links are skipped, and files that cannot be read are listed in `_skipped-by-dash.txt` inside the ZIP.
- **Upload**: the ⤒ button or menu (files or a whole folder), or drag files and folders from your computer onto a folder. A progress card shows each file, with Cancel. Uploads go to a temporary name and are renamed only when complete; an existing file is replaced only after you choose Replace.

### Search
- **Ctrl+Shift+F** searches the text of every file in the current folder, as in VS Code (inside a terminal the same key still opens the terminal's find box). Text selected in the editor fills the search box.
- Toggles for **Match case** (Alt+C), **Whole word** (Alt+W) and **Regular expression** (Alt+R). Under **⋯**: files to include / exclude (comma-separated globs such as `*.ts, src/**`) and a switch to use `.gitignore` and skip `node_modules`.
- Results are grouped by file. Click a result (or Enter, F4 / Shift+F4 for the next / previous one) to open the file with the match selected. Arrow keys move through the list, Delete dismisses a result.
- **Replace** (⇄ in the Search title bar, or ▸ next to the search box): previews each change, then replaces one result, one file or everything (Ctrl+Alt+Enter, with a confirmation). In regex mode the replacement understands `$1`, `$<name>`, `$&`, `\n` and `\t`. Files open with unsaved changes are skipped; open files without changes reload in place, so Ctrl+Z still undoes the replace.
- The title bar also has **Refresh**, **Clear** (✕) and **Collapse all**.
- Explorer menu on a folder: **Find in folder…** limits the search to that folder.
- Uses `rg` (ripgrep) when installed, otherwise `git grep` inside a repository, otherwise `grep -r` (whose include / exclude only match file names). Works on SSH folders with the same tools on the remote machine. Stops after 20,000 results.

### Source Control
- Changes, staged changes and conflicts, each with stage, unstage and discard actions.
- Commit (Ctrl+Enter in the message box), commit all, amend, commit & push, pull, push, fetch, switch or create a branch, and the commit history with the files of each commit.
- Clicking a file opens a side-by-side diff (or inline) with next/previous change. In the working-tree diff the right side is editable, and Ctrl+S saves it to the file.
- The ✦ button in the message box (Ctrl+Alt+M) asks Claude Haiku (`claude -p`) for a Conventional Commits message, from the staged changes or, when nothing is staged, from all changes.

### Claude Code
- Uses your installed `claude` CLI and its login through the Claude Agent SDK, with your CLAUDE.md, settings, skills and MCP servers.
- Several conversations at once. Resume past conversations of the current folder, or of any folder from Claude Manager.
- Choose the model and the permission mode (ask before edits, accept edits, plan, auto, bypass).
- Replies stream in. Tool calls and thinking are collapsed to one line; click a line to see the command (IN), its output (OUT) or the diff. Edit and Write can open their diff in the diff editor. Long code wraps.
- Permission requests can be allowed, always allowed or denied (with a note to Claude). Claude's multiple-choice questions appear as a form.
- In the input: @ mentions files, / lists every command Claude Code offers (built-in, skills, custom) with descriptions, pasted images are attached, ↑ recalls earlier prompts, and Esc stops Claude. Dash can tell Claude which file is open in the editor.
- **Remote Control**: the ⇆ button (or `/remote-control`) continues the open conversation in a terminal with `claude --resume … --remote-control`, so you can drive it from claude.ai/code or the Claude app; with no conversation open it runs `claude remote-control` in the current folder. The SDK cannot enable Remote Control itself.
- **Updates**: with "Update Claude Code automatically" on (the default), Dash runs `claude update` a few minutes after it starts and then once a day. Settings → Claude Code updates shows the version and has an **Update now** button.
- **Warmup**: the 5-hour limit window starts at your first message. With Settings → Claude → "Warm up the 5-hour limit" on, Dash sends a tiny Haiku prompt (`claude -p`, no tools, no saved session) 5 hours before each reset time you list (default `10:00, 15:00`, in the time zone you set or the machine's). If a window is still running it waits for it to end, then checks the usage limits to confirm a new window started and retries up to 3 times within an hour. The machine must be awake at that time. Settings → Claude warmup shows the next run and has a **Warm up now** button.
- **Claude Manager** (☰ in the Claude panel, or "Claude: Claude Manager" in the command palette) opens a tab that manages everything Claude Code keeps on this machine. "Project" scope means the current folder; SSH folders show only user-level items.
  - **Conversations** of this folder, this folder and its subfolders, or every folder, grouped by folder and searchable. Open a read-only transcript, resume it in the Claude panel or in a terminal (`claude --resume`), rename it, copy it as Markdown, or delete it. In the transcript, **✦ Summarize** asks Claude (Haiku, `claude -p` without saving a session) for a short summary: goal, what was done, what is open and the next step; it is cached until the conversation changes. The box at the bottom continues the conversation: it resumes it in the Claude panel and sends your message.
  - **Prompt history**: prompts typed in the Claude Code CLI (`~/.claude/history.jsonl`), per folder; send one back to the Claude input.
  - **Skills, agents, slash commands, output styles and rules** from `~/.claude`, `<project>/.claude` and installed plugins. Click to edit in the editor; ＋ creates one from a template. Deleting moves it to `~/.claude/backups/dash-trash` (a symlinked skill only loses its link).
  - **Memory**: user, project and local CLAUDE.md, AGENTS.md and the auto memory files of the folder.
  - **Hooks** and **Permissions** (allow / ask / deny, extra folders, default mode) per settings file: user, project or local. Dash changes only that key, writes the file atomically and keeps the previous copy in `~/.claude/backups/dash`.
  - **MCP servers** (user, local, project `.mcp.json`) and **plugins / marketplaces** go through `claude mcp` and `claude plugin`. MCP `env` and `headers` values are masked in the browser and kept when you save without changing them.
- **Usage limits**: the status bar and the top of the Claude panel show 5-hour and weekly utilization with their reset times. Dash reads them from the same endpoint as Claude Code's `/usage` command, using the OAuth token in `~/.claude/.credentials.json`. Reading them sends no prompt and uses no tokens. The server caches the result for `usageRefreshSec` seconds (default 60), and live values from running conversations update it in between. The token never reaches the browser.

### Coin prices (macOS menu bar)
- On macOS each tracked coin shows in the menu bar as its logo, the price in USDT and the change since 00:00 UTC (green when up, red when down). Logos, names and market caps come from CoinGecko; logos are cached in `.cache/coin-logos`.
- Click a coin for a details panel: price, 24-hour chart (1-hour candles), 24h change / high / low / volume and market cap; on futures also mark and index price, funding rate with a countdown to the next funding, open interest (coins and USD) and the long/short account ratio.
- The panel lists every coin: click one to see its details, use the eye to show or hide it in the menu bar, ✕ to remove it, or add a symbol. Pick the exchange (Binance, OKX, Bitget), the market (USDT perpetual futures or spot) and the refresh interval (default 15 seconds) at the bottom. A symbol the exchange does not list shows "Not listed".
- Dash builds the small menu bar app from `src/menubar/DashBar.swift` with `swiftc` (Xcode Command Line Tools) into `.cache/menubar` and runs it while the server runs; the server fetches the exchanges' public APIs (no API key) and feeds it. Turn it off in **Settings → Menu bar** (takes effect at once), or with `DASH_NO_MENUBAR=1` for the whole server. Saved in `projects.json` under `crypto`.

### Weather and lunar date (macOS menu bar)
- Weather shows an icon and the current temperature of the first city in your list. Click it for the details: feels like, humidity, wind, gusts, UV, pressure, cloud, visibility, air quality (US AQI, PM2.5), sunrise and sunset, the next 24 hours and a 7-day forecast. In the panel pick a city to view, pin one to show it in the menu bar, remove one, add one by name, or change the refresh interval (default 15 minutes). Data comes from Open-Meteo (no API key). Saved in `projects.json` under `weather`.
- The lunar date shows the moon phase and the Vietnamese lunar day/month. Click it for can chi of the hour, day, month and year with nạp âm, the solar term, the day star (hoàng đạo / hắc đạo), the clashing age, the 12 two-hour periods (auspicious ones in green) and upcoming holidays. It is computed locally (UTC+7), no network.
- Turn each one on or off in **Settings → Menu bar**; both are off by default. **Menu bar order** sets the order of the parts (`coin, weather, lunar, sports`) from left to right.

### Sports schedule (macOS menu bar)
- Shows the live match of the leagues you follow (score and minute, in red) or the next kickoff. Leagues: Premier League, Champions League, Europa League, La Liga, Serie A, Bundesliga, Ligue 1, World Cup and LCK.
- Click it for live matches, upcoming fixtures and recent results of followed leagues. Pick a league for its fixtures by week (jumps to the next week with matches) and the table; click a team for its upcoming matches. Tap ☆ to follow or unfollow a league, and pick the refresh interval (default 30 minutes, every minute while a match is live).
- Football data comes from ESPN's public APIs, LCK from Liquipedia (no API key). Off by default; turn it on in **Settings → Menu bar**. Saved in `projects.json` under `sports`.

### Database
- Dash connects only when you open a connection in the tree, pick a database or run a query. Right-click a connection to **Disconnect**.
- Connections to PostgreSQL, MySQL/MariaDB, SQL Server and SQLite (`node:sqlite`). The tree shows databases, schemas, tables, views and columns, with 🔑 marking primary keys.
- SQL editor with One Dark colors and completion for keywords, functions, tables, columns and `alias.column`. Format with Shift+Alt+F. **Ctrl+Enter** runs the statement under the cursor or the selection, and **Ctrl+Shift+Enter** runs everything. Plain SELECTs are limited to `sqlRowLimit` rows.
- **Editable results**: double-clicking a table, or running a SELECT from one table that includes its primary key, gives an editable grid.
  - Edit a cell by double-clicking it or by typing. Add, duplicate or delete rows, or set NULL.
  - Changes are only highlighted until you press **Ctrl+S** or **Save**. Dash then writes them in one transaction by primary key and rolls everything back if a row no longer matches.
  - Running another query, switching connection or closing the tab with unsaved changes asks first.
- **Result grid**: click a row number to select the row (Shift for a range, Ctrl/Cmd to add), or a column header to select the column. The ⇅ button in each header sorts ascending, descending, then off (NULLs last). The row under the headers filters each column: plain text matches anywhere, `!text` excludes, `=`, `!=`, `>`, `<`, `>=`, `<=` compare, `NULL` / `!NULL` match empty values. Ctrl/Cmd+C copies the selection; Esc clears it.
- Copy a value, or rows as JSON, CSV or INSERT. Export the result as CSV in the current sort and filter.
- **Backup** and **Restore** are separate dialogs and run in the background; their log appears in the Output panel.
  - PostgreSQL: backup with `pg_dump` in custom or plain format. Restore with `pg_restore`, or `psql` for `.sql` files. Restore can first close connections, drop and recreate the database, and uses `--no-owner --no-privileges` and parallel jobs. Restoring requires typing the database name.
  - MySQL: `mysqldump`, then `mysql` to restore.
  - SQL Server: `BACKUP DATABASE` / `RESTORE DATABASE` with the file moved to the server's data folder. The file path is on the SQL Server host.
  - SQLite: `VACUUM INTO` to back up. Restore keeps the old file as `.before-restore`.
- **Drop database…** (right-click a database; not SQLite) asks you to type its name, closes other connections to it, and by default backs it up first. If the backup fails, nothing is dropped.
- Default backup folder: `~/Backups/dash`.
- Passwords are kept in `projects.json` (file mode 600). Command-line tools receive them through environment variables, and they are never sent to the browser.

### Projects (dashboard)
- **Commands**: each project has any number of commands (dev server, build, test, docker…). A command can set a working subfolder, port, URL, its own stop command, background mode, autostart and auto-restart on failure (at most 5 times per 60s).
- **Processes**: each command runs in its own process group, so Stop also stops child processes. Dash shows PID, uptime, CPU, memory and port status.
- **Logs**: live view with the program's ANSI colors, download and clear. Logs are stored in `logs/<project>/<command>.log` and rotate at 5 MB.
- **Quick shell**: runs a command in the project's folder and env inside a PTY, so `ls`, `git` and test runners print in color. The `$ command` line is highlighted like zsh.
- **Env, Packages, Project detection, Ports**: conda / venv / uv, pip / uv / npm / yarn / pnpm / bun, framework detection and the listening-ports table.
- **Python env picker**: the 🐍 item in the status bar (or *Select Python environment…* in the command palette) lists the venvs found in the project (up to two folders deep) and your conda envs. The chosen env is used by project commands, and every new bash or zsh terminal opened inside the project folder activates it after loading your rc file. Other shells get the env's `bin/` first on PATH. The terminal list shows the env each bash / zsh terminal is in, and it updates when you activate or deactivate an env by hand.
- Projects with running commands are listed first.
- **SSH projects**: in Add project, pick an SSH profile and enter the path on that machine. Commands run there through `ssh -tt`, Terminal opens an SSH shell in the folder, and Files opens the remote folder.
- Project buttons: **Terminal** (opens a Dash terminal in the project folder), **Files** (Explorer), **Claude**, and **Folder** (system file manager).

### Settings and shortcuts
Settings is an editor tab (Ctrl+,). It covers the shell, font, cursor, scrollback, copy/paste behavior, editor font, tab size, word wrap and auto save, the Claude default model, permission mode, effort, usage refresh and automatic updates, and the database row limit and backup folder. **Projects & server** (projects folder, Python for venvs, host, port) and **Edit JSON** are linked there.

**Export** downloads every setting as one JSON file (projects, commands, SSH profiles and forwards, database connections, workspace options and shortcuts) with passwords and API keys left out. **Import** reads such a file and either merges it (adds only the items you do not have) or replaces everything; passwords and the API key you already saved are kept. Nothing is uploaded anywhere. When the file comes from a machine with another home folder (for example `/home/me` on Linux and `/Users/me` on macOS), local paths are moved to this machine's home folder; paths on SSH hosts stay as they are. A shell that does not exist on the new machine falls back to the default (`zsh`, then `$SHELL`, then `bash`). Database passwords, the AI key and Python environments must be set up again on the new machine.

In **Keyboard shortcuts** (Ctrl+Shift+H), click a shortcut and press new keys. Several shortcuts per command are allowed, and conflicts are reported. The defaults below follow WezTerm where possible:

| Action | Keys |
|--------|------|
| Command palette / Go to file | Ctrl+Shift+P / Ctrl+P |
| Open folder | Ctrl+Alt+O |
| Toggle side bar / panel / maximize panel | Ctrl+B / Ctrl+J / Ctrl+Alt+Enter |
| New terminal | Alt+T, Ctrl+Shift+` |
| Toggle / focus terminal | Ctrl+` |
| Split right / down | Alt+Enter, Ctrl+Shift+S / Alt+Shift+Enter, Ctrl+Shift+D |
| Kill pane | Alt+W |
| Next / previous terminal tab, tab 1–8 | Alt+Right / Alt+Left, Alt+1…8 |
| Focus next / previous pane | Ctrl+Alt+Arrows |
| SSH connect | Alt+S |
| Find in terminal, clear | Ctrl+Shift+F, Ctrl+Shift+K |
| Font size | Ctrl+= / Ctrl+- / Ctrl+0 |
| History picker (folder / all) / History panel | Alt+R / Alt+Shift+R / Alt+H |
| Explorer / Source Control / Database / SSH | Ctrl+Shift+E / Ctrl+Shift+G / Ctrl+Shift+Y / Ctrl+Shift+U |
| Claude panel / focus input / new conversation | Ctrl+Alt+B, Ctrl+Shift+L / Ctrl+Escape / Ctrl+Alt+N |
| Save, close tab, next/prev tab | Ctrl+S, Alt+Shift+W, Ctrl+PageDown / Ctrl+PageUp |
| Next / previous project tab, pick project | Ctrl+Shift+PageDown / Ctrl+Shift+PageUp, Ctrl+Alt+P |
| New SQL query | Ctrl+Alt+Q |
| Claude commit message | Ctrl+Alt+M |
| Markdown / HTML preview, Problems panel, next problem | Ctrl+Shift+V, Ctrl+Shift+M, F8 |

When a terminal has focus, the shell keeps Ctrl+P, Ctrl+B, Ctrl+J, Ctrl+K and Ctrl+S, so those workbench shortcuts work only outside the terminal. Browsers do not let pages use Ctrl+T, Ctrl+W, Ctrl+N or Ctrl+Tab.

## `projects.json`

You normally don't edit this file by hand, because Dash writes everything you change in the UI. It is **not committed** (it is in `.gitignore`) and is written with mode 600. Set `DASH_CONFIG=/path/to/file.json` to keep it elsewhere.

```jsonc
{
  "settings": { "host": "127.0.0.1", "port": 8899, "python": "python3", "projectsRoot": "/home/me/Projects" },
  "workspace": {
    "shell": "/usr/bin/zsh",
    "fontFamily": "\"JetBrainsMono Nerd Font\", \"JetBrains Mono\", monospace",
    "fontSize": 13, "copyOnSelect": true, "rightClickPaste": true, "confirmDangerousPaste": true,
    "claudeModel": "", "claudePermissionMode": "default", "usageRefreshSec": 60,
    "sqlRowLimit": 500, "backupDir": "/home/me/Backups/dash",
    "autoSave": true, "autoSaveDelay": 1000, "claudeAutoUpdate": true,
    "keybindings": { "terminal.new": "Alt+T" }   // only the shortcuts you changed
  },
  "crypto": { "exchange": "binance", "market": "futures", "refreshSec": 15, "coins": ["BTC", "ETH"], "hidden": [] },
  "weather": { "refreshMin": 15, "cities": [{ "name": "Hanoi", "country": "Vietnam", "lat": 21.0245, "lon": 105.84117 }] },
  "sports": { "refreshMin": 30, "leagues": ["eng.1", "uefa.champions", "lck"] },
  "ssh": [{ "id": "web", "label": "Web server", "host": "203.0.113.10", "port": 22, "user": "deploy", "forwards": [{ "local": 15432, "host": "localhost", "remote": 5432 }] }],
  "databases": [{ "id": "local", "name": "local", "type": "postgres", "host": "localhost", "port": 5432, "user": "postgres", "password": "…", "database": "app" }],
  "projects": [
    {
      "id": "shop", "name": "shop", "path": "/home/me/Projects/shop", "tags": ["fastapi"], "url": "http://localhost:5173",
      "env": { "type": "venv", "path": "backend/.venv", "python": "3.12" },
      "envVars": { "DEBUG": "1" },
      "commands": [{ "id": "api", "name": "API", "cmd": "uvicorn app.main:app --reload --port 8000", "cwd": "backend", "background": true, "port": 8000 }]
    }
  ]
}
```

Other local files that are not committed:

| File | Contents |
|------|----------|
| `.dash-state.json` | PIDs of running commands |
| `.dash-history.jsonl` | Terminal command history |
| `logs/` | Command logs, and backup/restore logs in `logs/dash-db/` |
| `.cache/` | PyPI name index |

## Security

Dash runs arbitrary commands and opens shells, so it only listens on `127.0.0.1` (other devices come in through the Tailscale listener below; a different `host` setting is ignored). It only accepts loopback connections from browsers (Chrome, Brave, Edge, Arc, Safari, Firefox…; refused when unknown): everything else on the machine also arrives on 127.0.0.1 (Docker via `host.docker.internal` or host networking, tunnels such as cloudflared or ngrok, proxies, `ssh -R`), and the browser sends the localhost cookie to every localhost port. On macOS the process is found with `lsof`; on Linux Dash reads `/proc`, refuses any process of another user (root-owned `docker-proxy`, containers) and then checks the program name. Opening Dash at `http://dash.localhost:8899` instead of `127.0.0.1` or `localhost` keeps its cookie away from other localhost ports altogether (Chrome, Edge, Brave and Firefox resolve `*.localhost` to the loopback address by themselves). Allow another process with `DASH_LOOPBACK_ALLOW` (a regular expression, e.g. `^curl$`); refused processes are logged once. The server rejects requests whose Host header it doesn't recognize, which blocks DNS rebinding. Every state-changing request must carry the `X-Dash: 1` header, and the WebSocket (terminals, Claude) only accepts connections whose Origin is the Dash page itself, which blocks cross-site requests.

### Sign-in and remote access through Tailscale

Every request needs a signed-in session, including from `127.0.0.1`: a Docker container reaches the host's loopback through `host.docker.internal`, so "local" cannot be told apart from a browser on the machine. Set the first password (or reset a forgotten one) in a terminal on the machine with `npm run set-password`; it signs out every device and the running server picks it up. Change it later in **Settings → Remote access** (current password required; every other device is signed out).

To open Dash from your other devices, press **Turn on** next to *Tailscale access* (only from a session on the machine itself). Dash keeps listening on `127.0.0.1` and also listens on the machine's Tailscale address (`http://100.x.y.z:<port>`). That listener only accepts devices of this tailnet (read from `tailscale status`; nodes shared in from other tailnets and anything off Tailscale are refused). It stays on across restarts and picks the address up once Tailscale is running.

**HTTPS** (Settings → Remote access, below Tailscale access) serves that listener over TLS with a real certificate from `tailscale cert` for the machine's MagicDNS name, so phones get the clipboard and can install Dash as an app. It needs MagicDNS and HTTPS Certificates enabled on the DNS page of the Tailscale admin console, and the machine name is published in public Certificate Transparency logs. Open `https://<machine>.<tailnet>.ts.net:<port>`; plain `http://` on the same port redirects there. The certificate and key are kept in `.dash-tls/` next to `projects.json` and re-checked every 12 hours. If no certificate can be fetched, Dash keeps serving HTTP and shows the error.

Only one device may use Dash through Tailscale. Signing out (the button at the bottom of the activity bar, or automatically after 30 minutes without typing, clicking or scrolling) ends its session but keeps its place; another device is refused until the old one is removed in **Settings → Remote access**. Removing devices or changing the password only works from a session on the machine itself (`127.0.0.1`), whose sessions are not signed out for being idle. Each signed-in device gets its own HttpOnly cookie session bound to the address it signed in from, is listed with its address and last use, and can be signed out from the same page; a device unused for 30 days is signed out automatically. The password needs at least 12 characters. Five wrong passwords from one address lock it out for 15 minutes, and 20 wrong passwords from any addresses lock sign-in for 15 minutes (restarting Dash clears the locks). Sign-ins, failures and sign-outs are logged to the server output. The password hash and sessions live in `.dash-auth.json` (mode 600) next to `projects.json`, never in exports. Do not use `tailscale funnel`, which publishes to the open internet.

## Structure

```text
server.js                 HTTP API, static files, SSE logs, WebSocket (terminals, Claude)
src/auth.js               password, sessions, sign-in locks (also `npm run set-password`)
src/guard.js              Host, X-Dash and WebSocket Origin checks for every request
src/peer-guard.js         loopback connections from browsers only (lsof on macOS, /proc on Linux)
test/                     `npm test` (node:test, no npm install needed); CI runs it with `npm run check`
src/store.js              read/write and normalize projects.json
src/process-runner.js     start/stop/adopt processes, logs, auto-restart, background jobs
src/terminals.js          PTY terminals, replay buffer, OSC 633 command/cwd tracking
src/history.js            per-folder command history
src/files.js, src/git.js  explorer and source control
src/ssh-profiles.js       ssh command lines (terminal, exec, forward)
src/remote.js             files on SSH machines (ssh://<profile>/path)
src/ssh-forward.js        port forwarding processes
src/code-tools.js         external formatters and linters
src/claude-update.js      `claude update` on a schedule
src/claude.js             Claude Agent SDK sessions and usage limits
src/menubar.js            builds and runs the macOS menu bar app (src/menubar/DashBar.swift); loads a data
                          source below only when its part is switched on
src/menubar/crypto-prices.js  coin prices and details (Binance, OKX, Bitget, CoinGecko public APIs)
src/menubar/weather.js    weather forecast and air quality (Open-Meteo public APIs)
src/menubar/lunar.js      Vietnamese lunar calendar (can chi, solar terms, auspicious hours, holidays)
src/menubar/sports.js     football fixtures, tables and live scores (ESPN) and LCK (Liquipedia)
src/db/                   drivers (postgres, mysql, mssql, sqlite), query/save, backup/restore
src/python-env.js, src/package-manager.js, src/project-detect.js, src/system-tools.js
shell-integration/        zsh/bash hooks loaded into Dash terminals
scripts/install-service.sh  systemd user service (Linux) / LaunchAgent (macOS)
scripts/sync-icons.js     copy Atom Material Icons from the VS Code extension
CLAUDE.md                 rules and known pitfalls for working on this repo
public/                   UI: shell.html + js/shell.js (project tabs), index.html workbench: app.js (dashboard), js/ (modules), style.css, workbench.css
```
