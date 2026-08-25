# plan-exe — 项目 / 会话 Agent 终端系统

前后端分离系统，用于管理多个本地项目，并在每个项目下开启独立的 Claude agent 会话。
每个会话是一个独立的 `claude` 进程（在项目路径下运行），通过浏览器内嵌终端与其完整交互。

---

## 克隆后快速开始

前置：Node 18+（在 v22 验证）、已安装 `claude` CLI（`claude --version` 可用）、macOS 需 Xcode Command Line Tools。

```bash
git clone https://github.com/zhaorongsheng/plan-exe.git
cd plan-exe
bin/start.sh          # 装依赖 → 构建前端 → 单端口启动
```

就绪后打开 **http://localhost:3001**。停止用 `bin/stop.sh`，重启用 `bin/restart.sh`。

> 想改代码热更新用 `bin/dev.sh`（前端 :5173 / 后端 :3001）。更多方式见「三、安装与部署」。

---

## 一、功能

1. **项目管理** — 增删多个项目，每个项目绑定一个本地绝对路径（作为 agent 的工作目录 `cwd`）。可**改名**、添加**彩色标签**（同名标签自动同色，不同标签自动配不同色）。
2. **会话管理** — 在选定项目下新增会话，每个会话启动一个**独立的 agent 进程**，互不干扰。
3. **多种启动模式** — 普通 `claude`、`claude --dangerously-skip-permissions`，以及自定义额外参数（如 `--model ...`）。
4. **完整终端交互** — xterm.js + node-pty 转发真实 claude TUI；刷新页面自动**重连并回放**终端历史。

---

## 二、架构设计

### 2.1 总体结构

```
┌────────────────────────────┐         ┌──────────────────────────────────────────┐
│         浏览器 (web)         │         │              后端 (server)                  │
│  React + xterm.js          │         │  Express + ws + node-pty + SQLite          │
│                            │         │                                            │
│  ┌──────┬──────┬────────┐  │  REST   │  ┌────────────┐   ┌────────────────────┐   │
│  │项目栏 │会话栏 │ 终端    │◄─┼─────────┼─►│ routes      │   │  ptyManager        │   │
│  │      │      │(xterm) │  │ /api/*  │  │ projects/   │   │  Map<sid, {pty,     │   │
│  └──────┴──────┴───┬────┘  │         │  │ sessions    │   │   buffer, subs}>    │   │
│                    │       │   WS    │  └─────┬──────┘   └─────────┬──────────┘   │
│                    └───────┼─────────┼──► ws.ts ◄────attach───────┘              │
│                            │ /ws     │        │                                   │
└────────────────────────────┘         │        ▼ spawn(cwd=项目路径)               │
                                       │   claude 进程 (PTY)  … 每会话一个独立进程    │
                                       │        │                                   │
                                       │   SQLite: data/app.db (projects, sessions)  │
                                       └──────────────────────────────────────────┘
```

### 2.2 数据流

- **元数据（增删查）**：前端 REST → Express routes → SQLite。
- **终端交互（实时双向）**：前端 xterm ↔ WebSocket(`/ws?sessionId=`) ↔ ptyManager ↔ claude PTY 进程。
  - 输入：`term.onData` → `{type:'input'}` → `pty.write`
  - 输出：`pty.onData` → 广播 `{type:'output'}` → `term.write`
  - 尺寸：`{type:'resize', cols, rows}` → `pty.resize`

### 2.3 进程生命周期与重连

- ptyManager 在**后端内存**中维护运行中的 pty 进程池（`Map<sessionId, Live>`）。
- 每个会话保留最近约 **200KB 环形缓冲**输出；WS 连接建立时**先回放缓冲历史**再订阅后续数据 —— 因此刷新页面 / 断线重连能无缝接回同一进程。
- 进程 `onExit` 时更新会话状态为 `exited` 并通知前端。
- **后端重启**会丢失内存中的 pty；启动时把残留的 `running` 状态重置为 `stopped`，用户可重新点击「启动」。

### 2.4 数据模型（SQLite）

```
projects(id, name, path, created_at)
sessions(id, project_id→projects.id ON DELETE CASCADE,
         name, mode, extra_args, command, status, created_at)
```

- `mode`：`default` | `skip-permissions` | `custom`
- `command`：解析后的完整命令，供展示与重启
- `status`：`stopped` | `running` | `exited`

### 2.5 安全设计

- 新增项目时校验路径**存在且为目录**（`fs.statSync`）。
- 启动命令**不经过 shell**：白名单拼装基础参数，额外参数用 `shell-quote` 解析为 argv 数组，忽略管道 / 重定向等操作符 —— 避免 shell 注入。
- ⚠️ `--dangerously-skip-permissions` 会让 agent 跳过权限确认，请仅在受信任的本地环境使用。

### 2.6 技术栈

| 层    | 技术 |
|-------|------|
| 后端  | Node + Express + `ws` + `node-pty` + `better-sqlite3` + `shell-quote`（TypeScript / tsx） |
| 前端  | Vite + React + TypeScript + `@xterm/xterm` + `@xterm/addon-fit` |
| 存储  | SQLite（`data/app.db`，WAL 模式） |

### 2.7 目录结构

```
plan-exe/
├── server/                      # 后端
│   ├── src/
│   │   ├── index.ts             # Express + HTTP + WS 启动
│   │   ├── db.ts                # SQLite 初始化 + schema
│   │   ├── ptyManager.ts        # pty 进程池 + 环形缓冲 + 命令拼装
│   │   ├── ws.ts                # WebSocket: attach/input/resize
│   │   └── routes/
│   │       ├── projects.ts      # 项目 & 会话创建 REST
│   │       └── sessions.ts      # 会话 start/stop/delete REST
│   ├── scripts/fix-pty-helper.mjs  # 修复 node-pty 原生 helper 执行位
│   ├── package.json
│   └── tsconfig.json
├── web/                         # 前端
│   ├── src/
│   │   ├── main.tsx / App.tsx
│   │   ├── api.ts               # REST 封装 + 类型
│   │   ├── styles.css
│   │   └── components/
│   │       ├── ProjectList.tsx
│   │       ├── SessionList.tsx
│   │       ├── NewSessionDialog.tsx
│   │       └── Terminal.tsx     # xterm + WS 连接/重连
│   ├── vite.config.ts           # dev 代理 /api /ws → :3001
│   └── package.json
├── data/                        # SQLite 文件（自动生成，gitignore）
└── README.md
```

### 2.8 接口一览

| 方法 & 路径 | 说明 |
|-------------|------|
| `GET /api/projects` | 项目列表 |
| `POST /api/projects` | 新增项目 `{name, path, tags?}`（校验目录） |
| `PATCH /api/projects/:id` | 修改项目（改名 `{name}` / 更新标签 `{tags}`） |
| `GET /api/tags` | 全局标签列表（名称 + 颜色） |
| `GET /api/fs/list?path=` | 浏览目录（供路径选择弹窗，返回子目录列表） |
| `DELETE /api/projects/:id` | 删项目（级联删会话 + kill 进程） |
| `GET /api/projects/:id/sessions` | 项目下会话列表 |
| `POST /api/projects/:id/sessions` | 新增会话 `{name, mode, extraArgs}` |
| `POST /api/sessions/:id/start` | 启动进程 `{cols, rows}` |
| `POST /api/sessions/:id/stop` | 停止进程 |
| `DELETE /api/sessions/:id` | 删会话（先 kill） |
| `WS /ws?sessionId=` | 终端双向流 |

---

## 三、安装与部署

### 前置条件

- Node 18+（本项目在 **v22.22.0** 验证）
- 已安装 `claude` CLI 且在 PATH 中（`claude --version` 可用）
- macOS：Xcode Command Line Tools（`xcode-select --install`），用于编译 `node-pty` / `better-sqlite3` 原生模块

### 3.0 一键启动 / 停止（最省事）

`bin/` 目录提供了封装脚本，自动完成「装依赖 → 构建前端 → 单端口启动」：

```bash
bin/start.sh    # 一键启动（单端口模式）；就绪后打印访问地址 http://localhost:3001
bin/stop.sh     # 一键停止（终止后端及其派生的 agent 子进程）
bin/restart.sh  # 一键重启（停止后重新构建并启动）
bin/dev.sh      # 开发模式：同时起后端(:3001)+前端(:5173)，Ctrl-C 一并退出
```

- `start.sh` 后台运行，PID 记于 `.server.pid`，日志写入 `server.log`；重复启动会被拦截。
- 可用 `PORT=8080 bin/start.sh` 指定端口。

### 3.1 开发模式（改代码热更新）

```bash
# 终端 1：后端（默认端口 3001）
cd server
npm install          # 会自动 postinstall 修复 node-pty helper 执行位
npm run dev

# 终端 2：前端（默认端口 5173，已代理 /api 与 /ws 到后端）
cd web
npm install
npm run dev
```

浏览器打开 **http://localhost:5173**

> ⚠️ 开发模式下不要打开后端端口 `:3001/` —— 它只提供 `/api` 与 `/ws`，直接访问根路径会显示 `Cannot GET /`。页面在 Vite 端口 `:5173`。

### 3.2 单端口模式（推荐，前后端同一端口）

先构建前端产物，后端会**自动托管** `web/dist`，之后只需访问后端端口即可打开页面：

```bash
# 1) 构建前端产物（生成 web/dist）
cd web && npm install && npm run build

# 2) 启动后端（同时托管前端 + API + WS）
cd ../server && npm install && npm start
```

浏览器打开 **http://localhost:3001** —— 页面、API、终端 WebSocket 全在一个端口。

> 原理：`server/src/index.ts` 检测到 `web/dist` 存在时启用 `express.static` + SPA 回退（`/api`、`/ws` 除外）。若未构建 `web/dist`，后端会在日志提示改用 Vite 端口。

### 3.3 反向代理部署（可选）

如需前端产物由 Nginx 独立托管、后端仅作 API/WS，可参考：

```nginx
location /api/ { proxy_pass http://127.0.0.1:3001; }
location /ws   { proxy_pass http://127.0.0.1:3001; proxy_http_version 1.1;
                 proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade"; }
location /     { root /path/to/web/dist; try_files $uri /index.html; }
```

### 3.4 环境变量

| 变量 | 默认 | 说明 |
|------|------|------|
| `PORT` | `3001` | 后端端口（单端口模式下也是页面端口） |
| `CLAUDE_BIN` | `claude` | claude 可执行文件路径（PATH 中找不到时可指定绝对路径） |
| `DB_PATH` | `data/app.db` | SQLite 数据库文件路径（相对路径基于启动目录）。测试/多实例时可指向独立文件，避免污染默认库 |

### 3.5 数据存储与备份

- **位置**：默认 `data/app.db`（相对仓库根，路径基于源码目录定位，**与启动目录无关**）。SQLite WAL 模式下还有 `app.db-wal`、`app.db-shm` 两个附属文件。
- **持久化**：项目、会话、标签等元数据都存在这里；**重启后端不会丢**。启动日志会打印实际数据库路径（`[plan-exe] database: ...`）。
- **备份**：直接复制 `data/` 目录即可（建议连 `-wal`/`-shm` 一起复制，或复制前先正常停服）。
- **⚠️ 注意**：`data/` 已被 `.gitignore`，不会进版本库。删除 `data/app.db*` 会永久丢失所有项目/会话数据且不可恢复——清理测试数据时请改用 `DB_PATH` 指向临时文件，切勿直接删默认库。

### 3.6 常见问题

- **访问 `:3001/` 显示 `Cannot GET /`**：说明后端在跑但 `web/dist` 未构建。要么先 `cd web && npm run build`（单端口模式），要么在开发模式下改用 Vite 端口 `:5173`。
- **`posix_spawnp failed`**：`node-pty` 预编译的 `spawn-helper` 缺少执行位。本项目已用 `server/scripts/fix-pty-helper.mjs`（postinstall 自动执行）修复；如仍出现，手动 `chmod +x server/node_modules/node-pty/prebuilds/*/spawn-helper`。
- **终端空白 / 进程未启动**：确认 `claude` 在 PATH（`which claude`），或设置 `CLAUDE_BIN` 绝对路径。
- **原生模块安装失败**：确认已装 Xcode CLT，并使用 Node 18+。

---

## 四、使用流程

1. 左栏「+ 新增项目」，填写名称与本地绝对路径 —— 可点「📁 浏览选择目录」弹窗浏览文件系统选路径（选中目录名会自动填充为项目名）。
2. 选中项目，中栏「+ 新增会话」，选启动模式（可填自定义参数），实时预览最终命令后创建。
3. 点击会话「启动」（或直接选中会话，终端会自动拉起进程），右侧终端出现 claude 界面，直接交互。
4. 刷新页面会自动重连到运行中的会话并回放历史；多个会话各自独立、互不干扰。
