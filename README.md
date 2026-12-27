<div align="center">
  <img src="apps/desktop/build-resources/icon.png" width="112" alt="Xora Code应用图标，作者白夜：白纸上一弯黑线勾出的新月，月牙里一颗四角星，用细线连到节点再到月尖" />
  <h1>Xora Code</h1>
  <p><strong>agent优先的编程桌面：一支有记忆的agent团队，长任务不丢上下文，每一处改动都能审</strong></p>
  <p><strong>An agent-first coding desktop: a team of agents with their own memory, long tasks that keep their context, and every change reviewable.</strong></p>

  <p>
    <a href="https://github.com/WhiteNightShadow/xora-code/releases/tag/v1.5.0"><img src="https://img.shields.io/badge/release-v1.5.0-5856de?style=flat-square" alt="v1.5.0" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2ea44f?style=flat-square" alt="Apache-2.0" /></a>
    <img src="https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux-2f81f7?style=flat-square" alt="macOS, Windows, Linux" />
    <a href="https://github.com/agentclientprotocol/agent-client-protocol"><img src="https://img.shields.io/badge/protocol-ACP-7c3aed?style=flat-square" alt="ACP" /></a>
  </p>

  <p>
    <a href="https://github.com/WhiteNightShadow/xora-code/releases/tag/v1.5.0"><strong>下载 v1.5.0</strong></a> ·
    <a href="#产品界面">产品界面</a> ·
    <a href="#主要功能">主要功能</a> ·
    <a href="#快速开始">快速开始</a> ·
    <a href="#模型与引擎">模型与引擎</a> ·
    <a href="#技术架构">技术架构</a> ·
    <a href="#安全与权限">安全与权限</a> ·
    <a href="#从源码构建">从源码构建</a> ·
    <a href="docs/releases/v1.5.0.md">v1.5.0版本说明</a>
  </p>
</div>

---

Xora Code是一个三平台（macos、windows、linux）的agent编程桌面。任务按“项目→对话”组织，agent在项目目录或独立的worktree里读代码、改文件、跑命令，审批由主管替你把关；每一轮改了什么、为什么改，都在对话里看得到，也能一键撤销。

1.0是整体重写的版本，不再基于theia和grok build。它有自己的agent引擎，也能接codex、claude code、gemini cli等外部agent；模型可以用自己的api key（国际、国产、本地、中转站），也可以用已有的订阅。在单个对话之外，它把agent组织成**团队**：每个成员有自己的职责、模型、权限和一份长期记忆；复杂的目标交给主管拆卡、派工、验收，固定的流程写成**工作流**，跑完先给结论；成员还能按时间表自己做**例行任务**。

1.1把这些收到一个入口：有事跟**总助手**说，它直接回答，或者交给合适的成员、团队或工作流，做完把结果告诉你。团队按小组组织，审批由主管替你审，只有大批量删除和删库才找你；团队任务卡住时会自己收尾出汇报。对话里跑着也能接着发（排队），发出的消息能改，`@`就能交给成员。

1.2把团队做成一棵**组织树**：组织下面还能分子组织，每个组织有负责人、自己的提示词和笔记，交给一个组织的活由它最近的负责人带、子组织里的人一起干；团队任务做完，主管给每张卡打分。系统自带的人选都在**人才市场**里，能搜、能看提示词，聘进组织就能干活。总助手的对话不再属于某个项目，首页直接选模型和思考等级。干活的过程也看得见：agent的**计划**在输入框上方跟着进度走，**思考**时实时显示最新的内容。

1.3重做了**上下文和记忆**：长对话不再写成一段段摘要，而是整理成**任务状态**——发给agent的每句话原文保留，计划、约束、决定、读改过的文件、最近的命令和没修好的失败由引擎记着，模型只补它判断的部分；更早的工具输出遮成一行，带引用号，需要时原样取回。记忆从成员扩展到每段对话和总助手，多了一份所有成员和对话都读的“用户的偏好”，`recall`还能查同一个项目以前的对话。侧栏不再有工作流入口，工作流交给总助手按需运行。

1.4把默认入口精简为Codex风格的**底部默认对话**（无需绑定项目即可直接开聊，侧边栏支持折叠收起），面向**OPC（一人公司）**新增预设专家角色库与一键团队模板，支持在输入框内直接选择或创建Agent角色；默认上下文拉满至模型最高窗口（主流约100万token），并修复了Windows端停止后重发失败、MiniMax自定义连接异常与三方中转站流式卡顿等问题。

1.5接入了**Google Gemini 4与MiniMax-M4**全系模型及自适应思考协议，将审批升级为**主管全权裁决与多模型自动降级兜底**（支持审批卡一键交给主管全权决定，并按目录树与开发运行器智能泛化“本会话允许”），同时支持新建/打开项目直达该项目新会话及侧栏项目重命名与彻底删除。

> [!IMPORTANT]
> 安装包还没有apple developer id签名和公证，也没有windows authenticode签名。mac第一次打开被拦下时，到“系统设置→隐私与安全性”里点“仍要打开”；windows的smartscreen提示选“仍要运行”。下载后请用release里的`SHA256SUMS`核对文件。1.0的数据目录和0.2.x分开，装新版不会动旧版的数据。

<p align="center">
  <img src="docs/images/xora-workspace-dark.png" width="1200" alt="Xora Code深色界面：左侧项目和对话，中间agent修复订单金额精度问题的完整过程，右侧这一轮改动的diff" />
</p>

<p align="center"><sub>一个对话修一个bug：先列计划、读代码、改文件、补测试、跑测试（命令由主管按任务替你批准），最后给结论；计划在输入框上方跟着进度走，对话里每次更新是一行；右侧是这一轮的改动，可以整轮或按文件撤销。截图用的是示例项目和脚本化的模型（<code>build/readme-shots.ts</code>），不含本地路径、账号或密钥。</sub></p>

## 产品界面

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/xora-chief.png" alt="总助手对话：问这周shop-api做到哪了，它汇总了对话、工作流和团队任务做完的两件事，列出唯一需要你决定的事；对话不属于哪个项目，输入框下面选模型" />
      <p align="center"><strong>总助手</strong><br /><sub>唯一的入口，不属于哪个项目：直接回答，或把活交给成员、团队、工作流，对话里有跟进卡片；还能建成员和组织、装skill、接MCP服务。</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/xora-members.png" alt="团队页的组织树：最左边是我和总助手，研发团队由主管带着规划、审查、文档等成员，下面还有后端组和逆向组两个子组织" />
      <p align="center"><strong>组织树</strong><br /><sub>组织下面能再分子组织（最多三层），每个组织有负责人和自己的提示词；成员、组织都在弹窗里建，也能用模板一键建团队；审批由主管替你审。</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/xora-member.png" alt="成员面板：编码的提示词、最近参与的项目、主管给它打的89分和理由、近30天和累计的token与花费" />
      <p align="center"><strong>成员面板</strong><br /><sub>点开成员只看要紧的：提示词、最近参与的项目、主管评分和理由、token与花费；记忆和例行任务在面板的“⋯”里。</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/xora-talent.png" alt="人才市场按“执行”筛选：编码、测试、修bug已在后端组，文档在研发团队，前端工程师和运维工程师可以聘用" />
      <p align="center"><strong>人才市场</strong><br /><sub>系统自带的人选都在这里：按名字、职责、提示词搜，按角色筛，看完整提示词；一键聘进某个组织，删掉的内置成员也在这里恢复。</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/xora-state.png" alt="任务状态：修复订单精度的那段对话压缩后，留下用户的原话、计划、约束、决定和理由、事实、待你决定的问题、改过的文件、跑过的命令和一段进展" />
      <p align="center"><strong>任务状态代替摘要</strong><br /><sub>上下文快满时，前面的对话整理成任务状态：你说的每句话原文保留，计划、约束、决定、改过的文件、跑过的命令和没修好的失败由引擎记着，模型只补一段进展和它判断的部分；更早的工具输出带引用号，随时原样取回。</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/xora-team.png" alt="团队运行概览：交付报告写明优惠券改成了按分计算，规划到交付五个阶段都已完成，三张任务卡都已验收" />
      <p align="center"><strong>主管带队的团队任务</strong><br /><sub>主管把目标拆成任务卡，成员在各自的worktree里同时做，主管看着纠偏、验收、整合，最后写交付报告并给每张卡打分；卡住时自己收尾，写清做成了什么、卡在哪、下一步怎么办。</sub></p>
    </td>
  </tr>
</table>

<details>
<summary><strong>浅色界面</strong></summary>
<br />
<p align="center">
  <img src="docs/images/xora-workspace.png" width="1200" alt="Xora Code浅色界面：同一个修复对话和它的改动" />
</p>
</details>

## 为什么用Xora Code

- **一个入口，只看结果**：有事跟总助手说，它回答，或者交给成员、团队、工作流，做完告诉你结果；审批由主管按任务替你审，只有大批量删除和删库才找你。
- **团队而不是单个助手**：主管、规划、侦察、编码、测试、文档、修bug、审查、专家各有分工，按组织树组织，人才市场里还有前端、运维这些人选；默认都用你设的默认模型，也可以按档位给需要判断的地方配更强的模型。
- **agent会记事**：成员和每段对话都有长期记忆，跨对话、跨项目带着走；你的偏好记一份，所有成员和对话都读；以前的对话也能查；记什么、改什么，你随时能看能删。
- **长任务不丢上下文**：快满时整理成任务状态，你说过的每句话原文保留，定下的决定、改过的文件、没修好的失败都在；早先的工具输出带引用号，需要时原样取回；用真实的长对话回放，输入token少了约六成。
- **结论先行，过程看得见**：工作流和团队运行结束时先告诉你结果、问题和下一步，过程按需展开；对话里agent的计划在输入框上方跟着进度走，思考实时显示；“等我处理”只列真正等你的审批和出错。
- **改动可审、可撤**：每一轮的改动单独成卡，带diff和检查点；高风险动作（推送、发布、删除、对外发消息、付款）在任何权限模式下都要你点头。
- **模型中立**：国际、国产、本地模型和中转站都能接，档位模型链自动挑已连接的模型；本地模型按0元计，花费按你自己的价格表核算。
- **三平台一致**：同一套界面和行为；应用包可以单独热更新，坏包自动回滚，起不来时有修复模式。

## 主要功能

| 能力 | 说明 |
| --- | --- |
| **总助手** | 唯一的入口：直接回答，或把活交给成员、团队、工作流，对话里有跟进卡片，做完卡片上就是结果。对话不属于哪个项目，它从你的话和派过的活里判断说的是哪个项目，判断不了就问；首页和对话里都能选模型和思考等级。能建、改、删成员和组织，用模板建团队，从GitHub搜skill并装上，注册MCP服务再配给成员；它的对话能归档、找回。 |
| **项目与对话** | 按项目组织对话，新建对话直接在主区域里写；可以在项目目录或独立的git worktree里工作；跑着的时候还能接着发（排队，这一轮结束后按顺序发出，可以改、删或插进这一轮）；发出的消息能编辑后从那里重来；从某一轮分叉、回到某一轮之前；标题自动换成内容摘要；agent的计划在输入框上方跟着进度更新，对话里每次更新是一行；思考时实时显示最新的内容；新建对话能选思考等级；上下文用量在输入框旁随时可见。 |
| **上下文** | 快满时把前面的对话整理成任务状态：发给agent的每条消息原文、计划、约束（附原话）、决定（附理由）、事实、没解决的问题、走不通的路、读改过的文件、最近的命令、没修好的失败和后台任务，模型补一段进展；更早的工具输出到六成时一次性遮成一行，带引用号，agent用`tool_output`原样取回；“工作上下文”默认16万token，用到就整理；`/compact`手动整理；压缩请求和平时同一个前缀，能命中缓存。 |
| **可审查的改动** | 每轮结束显示“改动了几个文件”，右侧变更面板看diff，可以撤销整轮或单个文件；命令和写文件按权限模式走审批，默认由主管按任务替你审，只有大批量删除和删库找你，也可以改成自己审。 |
| **权限模式** | 只读、询问、自动编辑、全权四档，随时切换；只读命令在询问模式下直接放行；工作区外的路径和敏感文件总要确认。 |
| **团队成员** | 10个内置成员加上自己建的成员，按组织树组织（组织下面能再分子组织，最多三层，每个组织有负责人和自己的提示词）；人才市场列出系统自带的全部人选，能搜、能看提示词、一键聘进组织；跟总助手说要什么样的成员，它就设计好建出来；成员默认用你设的默认模型，也能单独指定，可以带skill和MCP服务；成员面板看提示词、最近的项目、主管评分和token，能派活，记忆和例行任务在“⋯”里；在对话、新建对话和总助手里写`@名字`就把消息交给它。 |
| **长期记忆** | 成员、你自己的对话和总助手都能用`remember`记笔记：用户的偏好（所有成员和对话都读）、成员的通用笔记、每个项目的笔记、所在组织在每个项目里的笔记；`recall`能查别的项目和别的成员记过的事，也能查同一个项目里以前的对话；一段对话开始时取一份快照，缓存一直命中；子agent不写用户的偏好；不记密钥，超长时去掉最早的笔记，改写前留一份`.bak`。 |
| **例行任务** | 每天、工作日、每周或任意cron，选项目、写要做的事；无人值守时只用按量计费的模型，不给全权；应用没开时错过的时间补跑一次，有例行任务时关窗口留在托盘。 |
| **团队任务** | 交给一个组织，离它最近的负责人当主管、子组织里的人一起干：澄清目标、拆任务卡（验收命令、文件归属、预算）、计划评审、派工、看阶段成果并纠偏、验收、升档、整合、交付报告；开工前能给每个成员选模型、思考强度和权限；worktree带上项目里没提交的改动；自主级别L0～L3，没人盯的运行卡住时自己收尾出汇报；可以中途给主管或成员发话，结束的运行能接着继续；写完交付报告后主管给每张卡打分。 |
| **工作流** | yaml定义的固定流程：agent步骤、命令、人工关卡、子工作流；侧栏不设入口，跟总助手说跑哪个，跟进卡片打开运行页，执行流图实时更新；结束后先给结论，可以追问。 |
| **子agent** | 对话里的agent用`agent`工具把独立的任务交给子agent，最多同时4个；可以指定agent文件定义的agent或团队成员。 |
| **联网** | `web_fetch`读网页（转成markdown，拒绝内网地址），`web_search`不需要key；按域名询问。 |
| **扩展** | skills、斜杠命令、hooks、mcp服务器（stdio、http、sse）、插件和市场；项目里的扩展要信任项目后才生效。 |
| **终端与预览** | 对话目录下的真实终端；预览面板打开本地页面，可以截图发给agent。 |
| **用量与预算** | 按对话、运行和模型统计token和花费；可以设每次运行和每天的预算。 |
| **更新与恢复** | 应用包签名校验、全文件哈希、坏包回滚到上一个正常版本；`--safe-mode`或菜单进入修复模式。 |
| **界面** | 中英双语跟随系统，可以手动切换；浅色、深色、跟随系统；无边框窗口；全局提示词是提示词目录里的md文件，设置里能新建、修改、选用，也能直接把md文件放进目录；能给任意项目单独写个人提示词；macos菜单栏用单色模板图标。 |

## 快速开始

### 下载

从[v1.5.0 release](https://github.com/WhiteNightShadow/xora-code/releases/tag/v1.5.0)下载对应的安装包：

| 系统 | 安装包 |
| --- | --- |
| macos（apple芯片） | `Xora.Code-1.5.0-mac-arm64.dmg`（或`.zip`） |
| macos（intel） | `Xora.Code-1.5.0-mac-x64.dmg`（或`.zip`） |
| windows x64 / arm64 | `Xora.Code-1.5.0-win-x64.exe` / `Xora.Code-1.5.0-win-arm64.exe` |
| linux x64 | `Xora.Code-1.5.0-linux-amd64.deb`（推荐）或`Xora.Code-1.5.0-linux-x86_64.AppImage` |
| linux arm64 | `Xora.Code-1.5.0-linux-arm64.deb`（推荐）或`Xora.Code-1.5.0-linux-arm64.AppImage` |

```bash
# 核对下载的文件（和SHA256SUMS放在同一个目录）
shasum -a 256 -c SHA256SUMS --ignore-missing
```

- **mac**：安装包没有公证，第一次打开被拦下时，到“系统设置→隐私与安全性”里点“仍要打开”；也可以在终端运行`xattr -dr com.apple.quarantine "/Applications/Xora Code.app"`。
- **windows**：安装到当前用户目录，不需要管理员权限；smartscreen提示时点“更多信息→仍要运行”。
- **linux**：ubuntu 24.04这类开启了apparmor限制的系统推荐用deb，它会装好沙箱需要的配置；AppImage在这些系统上会自动以`--no-sandbox`启动。

### 第一次使用

1. 打开应用，按引导连接一个模型：选厂商填api key，或者连本地的ollama、lm studio、llama.cpp、vllm。
2. 打开一个项目文件夹。首页是总助手：说说要做什么，它自己回答，或者交给成员、团队，项目里有现成的工作流也能让它跑；也可以点项目旁的“+”新建对话或交给团队。
3. 侧栏的“团队”里看组织树、从人才市场聘人、给成员派活和设例行任务；“设置→权限”里决定审批由主管替你审还是自己审。

数据目录：mac是`~/Library/Application Support/xora-code`，windows是`%APPDATA%\xora-code`，linux是`~/.config/xora-code`。

## 模型与引擎

- **内置xora引擎**：工具调用、权限、压缩、子agent都由它和host配合完成，模型通过各家的openai或anthropic兼容接口接入。
- **模型预设**：deepseek、kimi、glm、qwen、minimax、豆包、硅基流动、openai、gemini、openrouter；订阅制的kimi code和glm coding plan；本地的ollama、lm studio、llama.cpp（vllm按自定义端点连）；也可以填任意openai或anthropic兼容的地址。deepseek、kimi、glm、minimax和claude的模型、上下文和思考档位按官方文档核对过，思考内容单独显示，跨工具调用按各家要求回传。
- **档位与模型链**：旗舰、标准、经济、快速四档，每档一条模型链，按已连接的模型自动挑；可以设最多3个备用模型；审查和计划评审优先用另一家的模型。
- **外部agent**：通过[acp](https://github.com/agentclientprotocol/agent-client-protocol)接codex、claude code、gemini cli、kimi code cli、opencode、qwen code和grok build，界面、审批和改动审阅跟内置引擎一样。

## 技术架构

```
electron外壳（bootstrap）          只负责启动、恢复和本机能力（窗口、托盘、钥匙串、终端）
  └─ 应用包（签名，可单独热更新）
       ├─ ui        react界面
       ├─ host      utility process：唯一保存状态、做决定的地方（对话、权限、团队、工作流、成员、记忆、用量）
       └─ engine    xora引擎；外部agent走acp
```

- 界面和host之间是带版本号的协议（`packages/protocol`），host通过acp驱动引擎；凭据只在host和系统钥匙串里，界面拿不到。
- 启动时按“待生效更新→当前版本→最近一次正常→内置基线”选应用包，每次启动前校验签名和全部文件哈希；同一版本连续两次没起来就标记为坏，换下一个；都不行时进入修复模式。
- 设计文档在[docs/design](docs/design/README.md)。

## 安全与权限

- 四档权限模式加上规则（允许、询问、拒绝），命令按切分后的每一段判断；工作区外的路径、密钥文件和高风险动作永远单独确认。
- 团队和工作流里的高风险动作（推送、发布、删除、对外发消息、付款）在任何自主级别、任何权限模式下都要人确认。
- 项目里的组织定义、agent、skills、mcp和工作流，要信任项目后才生效。
- 无人值守的运行（L3团队、定时触发的工作流、例行任务）不用订阅额度，不给全权。
- api key用electron的safeStorage加密保存（mac是钥匙串，windows是dpapi，linux是secret service）；日志里的密钥会被脱敏；成员的记忆不记密钥。

## 从源码构建

需要node 24和pnpm（`corepack enable pnpm`）。

```bash
pnpm install
pnpm dev                 # 构建并启动桌面端
pnpm test                # 单元测试
pnpm typecheck           # 类型检查
pnpm lint                # biome检查
pnpm build && pnpm bundle && pnpm smoke   # 真实应用里的界面冒烟
pnpm drill               # 热更新回滚和修复模式演练
node build/package.ts    # 在mac上出三端安装包（macos、windows、linux各两种架构），产物在apps/desktop/release/
node build/make-icons.ts # 从apps/desktop/build-resources/icon.svg生成各平台图标
node build/readme-shots.ts --app <应用路径>              # 重新生成README截图
```

安装包都在本机出，linux和windows包用虚拟机验证（`build/vm/`），流程见[docs/design/13-build-release.md](docs/design/13-build-release.md)。

## 仓库结构

| 目录 | 作用 |
| --- | --- |
| `apps/desktop` | electron外壳：启动与恢复、preload、修复模式页面、打包配置和图标 |
| `apps/ui` | 界面（react） |
| `packages/protocol` | ui和host之间的协议 |
| `packages/host` | host进程：对话、轮次、权限、团队、工作流、成员、记忆、触发器、用量 |
| `packages/engine` | xora引擎：轮次、工具调用、上下文（任务状态、引用号、遮蔽） |
| `packages/tools` | 引擎的内置工具（读写文件、命令、搜索、联网……） |
| `packages/providers` | 模型厂商预设和接口适配 |
| `packages/workflows` | 组织、档位、任务卡、看板、工作流的纯逻辑 |
| `packages/extensions` | skills、命令、hooks、插件和市场 |
| `packages/mcp` | mcp客户端 |
| `packages/updater` | 应用包槽位、签名清单、启动健康检查 |
| `packages/metering` | 用量和价格表 |
| `packages/storage`、`packages/workspace` | sqlite存储；git、worktree和检查点 |
| `build` | 应用包组装与签名、打包、演练、冒烟、图标和截图脚本、虚拟机验证 |

## 版本

- [v1.5.0版本说明](docs/releases/v1.5.0.md)
- [v1.4.0版本说明](docs/releases/v1.4.0.md)
- [v1.3.0版本说明](docs/releases/v1.3.0.md)
- [v1.2.0版本说明](docs/releases/v1.2.0.md)
- [v1.1.0版本说明](docs/releases/v1.1.0.md)
- [v1.0.0版本说明](docs/releases/v1.0.0.md)
- 0.2.x（基于theia和grok build）保留在`legacy/theia`分支和`legacy/v0.2.10`标签，最后一个正式版是[v0.2.9](https://github.com/WhiteNightShadow/xora-code/releases/tag/v0.2.9)。

## 参与与反馈

欢迎提[issue](https://github.com/WhiteNightShadow/xora-code/issues)和pull request。提交前请跑`pnpm typecheck`、`pnpm lint`和`pnpm test`；改界面的话再跑一遍界面冒烟。

## 开源许可

[Apache-2.0](LICENSE)
