# Open Artifacts for OpenCode

[English](README.md)

让 [OpenCode](https://opencode.ai) 做出幻灯片、设计画布、白板、电子表格、数据看板、文档、动画短片和设计系统：每个都是一个文件夹，在同一个本地页面里打开，你可以查看、编辑和评论。输入 `/open-artifacts slides 给这个仓库做一份 6 页的路演稿`（或 `design …`、`whiteboard …`、`sheets …`、`data …`、`docs …`、`motion …`、`page …`）。

这是一个 OpenCode 插件（`opencode-open-artifacts`）。它基于 `@openartifactsai/harness-kit`，是 Harness API 上的完整适配器（L3），并自带 Open Artifacts 运行时（`@openartifactsai/cli`）。

需要 OpenCode 2（已用 2.5.1 测试，包括 OpenCode Desktop 自带的命令行）。不支持 OpenCode 1：它的插件用的是另一套 API，也没有 `opencode plugin` 命令。

## 安装

`open-artifacts agents list` 会显示 OpenCode 里有没有这个插件、是哪个版本（Desktop：侧边栏的 **Agent 插件**）。`open-artifacts agents install opencode`（Desktop：**安装**）运行 `opencode plugin add opencode-open-artifacts@<版本>`，版本固定为这个 Open Artifacts 的版本（OpenCode 自己从 npm 下载）。Open Artifacts 更新后，`agents update opencode`（Desktop：**升级**）把旧版本的条目从 OpenCode 的 `plugins` 里拿掉，再加上新版本；`agents uninstall opencode` 运行 `opencode plugin remove`。正在运行的 OpenCode 会自己读到改过的配置，之后的新会话就有这个插件。`open-artifacts agents guide opencode` 会打印同样的步骤。

手动安装：

```bash
opencode plugin add opencode-open-artifacts@<版本>
```

在本仓库的源码目录里，先运行 `npm ci`、`npm run build` 和 `node scripts/build-skill.mjs`（构建插件要启动的运行时），再把这个文件夹的绝对路径写进 OpenCode 的 `opencode.json`（`~/.config/opencode/opencode.json`，或 `$XDG_CONFIG_HOME/opencode/`，或 `$OPENCODE_CONFIG_DIR`）的 `plugins`：

```json
{ "plugins": ["/path/to/open-artifact/plugins/opencode"] }
```

OpenCode 用它可执行文件里自带的 Bun 直接运行插件的 TypeScript。

## 给 OpenCode 带来什么

| 部分 | 作用 |
| --- | --- |
| 工具 `Artifact`、`ArtifactData`、`ArtifactComments` | 以 daemon 自己的参数 schema 直接交给模型（不放进 OpenCode 的 Code Mode；插件的工具默认放在那里）。每次调用都带上 OpenCode 的会话和它的文件夹，做出的作品归这个会话。daemon 返回错误时调用失败，错误文本保留 daemon 说的全部内容（冲突时包括文件的当前内容）。停止这一轮就停止等待；除此之外调用不设超时。 |
| 页面上的评论和请求 | 立刻送到拥有该作品的会话，经由它所在的 OpenCode 进程和项目。你本人的话作为用户消息：会话空闲时开始新一轮，正在工作时插入当前这一轮。协作者的评论或系统消息（后台任务的结果）作为标着 "Open Artifacts" 的合成消息交给模型，不会被当作你说的话；会话空闲时同样会被唤醒。OpenCode 关着时发给会话的消息，在会话再次 attach 时送达。 |
| 系统提示词 | 常驻的 Open Artifacts 提示词，作为 `<open_artifacts>` 一段，放在 agent 每一轮系统提示词的末尾（不加到标题、摘要和压缩里）。 |
| Skill `open-artifacts` | 按 OpenCode 的方式渲染（原生工具、页面在电脑的浏览器里打开），写到 `~/.agents/open-artifacts/skills/opencode/`，作为 `open-artifacts` skill 提供；别的应用为命令行装在 `~/.agents/skills` 或 `~/.claude/skills` 里的同名 skill 会被它取代。连上 daemon 后按已安装的类型重新渲染。 |
| 命令 `/open-artifacts <类型> <要做什么>` | 把你的要求连同这个 skill 一起发出，模型拿到它的说明。 |
| 会话状态 | 会话工作时为 `running`，结束后为 `idle`，页面据此显示 agent 是否在忙；会话改名后页面上也是新标题，会话归档或删除后就 detach。OpenCode 自己的 `write`、`edit` 和 `patch` 工具改动的文件会上报（`agent.wrote`），打开着的页面立刻跟上。 |
| 从页面开新会话 | 作品页面上的 "New session in OpenCode" 在存放该作品的项目里开一个会话，用你选的模型：OpenCode 里能调用工具的聊天模型，模型的 variant 作为思考强度，起初选中 OpenCode 的默认模型。 |

OpenCode 没有插件能打开的页面视图：`Artifact {action: "open"}` 在电脑的浏览器里打开页面，agent 也会把 `view_url` 给你。页面向模型提问（`sample`）时，OpenCode 不回答。

## 作品放在哪里

新作品放在你自己的 Open Artifacts 文件夹下，每个项目一个文件夹：`~/OpenArtifacts/<项目>/<slug>`，仓库保持干净。如果 OpenCode 在 agent 往项目外写文件前询问你，允许这个文件夹即可。想放在项目里（`<会话所在文件夹>/artifacts/<slug>`），在终端运行 `open-artifacts config set artifactsLocation workspace`，只对一个项目生效加 `--local`。见[设置](../../docs/settings.zh-CN.md)。

## 它怎样启动 daemon

从不做作品的 OpenCode 什么也不启动。插件加载时如果已有 daemon 在运行，就连上它，评论能送到会话。否则，第一次调用 Open Artifacts 工具时，启动这台电脑上最新的兼容运行时（本包的 `@openartifactsai/cli` 是其中之一）并连接。OpenCode 每打开一个项目就加载一次插件，都在同一个进程里：它们共用一个连接，每个会话的调用和评论都经由它自己项目的那一份。

OpenCode 的可执行文件是用 Bun 构建的，所以 daemon 用 Node.js 22.18 及以上启动，按这个顺序找：`OPEN_ARTIFACTS_NODE`（指向 `node` 的路径）、`PATH` 上的 `node`、登录 shell 找到的那个（`$SHELL -ilc 'command -v node'`，Windows 上不找），然后是常见位置（Homebrew、`/usr/local/bin`、`/usr/bin`、Volta、nvm 里最新的版本、mise 和 asdf 的 shim；Windows 上是 Program Files 和 nvm for Windows）。一个都找不到时，调用失败，并提示安装 Node.js 或设置 `OPEN_ARTIFACTS_NODE`。daemon 的输出写到 Open Artifacts 主目录的 `logs/daemon.out`。

daemon 里 OpenCode 的 profile 是 `packages/daemon/harnesses/opencode.json`（harness 名 `opencode`）。OpenCode 执行的 shell 命令带有 `OPENCODE_SESSION_ID`，所以 agent 运行的 `open-artifacts` 命令会被识别为那个会话的，属于本人的命令（发布、站点）在那里会拒绝运行。

设置 `OPENCODE_OPEN_ARTIFACTS_DEBUG=1`，插件会把它做的事写到 OpenCode 的 stderr（`opencode serve` 的输出）。要检查一个正在运行的会话，运行 `open-artifacts doctor --harness opencode --session <id>`（`ses_…` 那个 id；agent 的 shell 里 `OPENCODE_SESSION_ID` 就是它）。

## 构建和测试

不需要构建：OpenCode 直接加载 `src/index.ts`。插件用到的那部分 OpenCode 插件 API 在 `src/opencode.ts` 里声明，所以这个包不依赖 OpenCode 的任何副本。

```bash
node --test plugins/opencode/test/*.test.ts   # 用假的 OpenCode 和 kit 的假 daemon 测试（属于 npm test）
```
