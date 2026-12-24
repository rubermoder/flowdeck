<div align="center">

<img src="public/favicon.svg" width="64" height="64" alt="FlowDeck" />

# FlowDeck

**高颜值、零数据库、开箱即用的玻璃拟态自托管个人工作台**

拖拽收藏 · Dockter 多主机应用联动 · 来源色标与同名自动消歧 · 8 种可拉伸小组件 · 9 套 WebGL 动态壁纸 · 拼音全局快启 · 农历休班日历 · 四列看板 · 多机监控 · Webhook 消息中心

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22+-339933.svg)](https://nodejs.org)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED.svg)](docker-compose.yml)
[![Zero DB](https://img.shields.io/badge/Storage-Local%20JSON-6366f1.svg)](#快速部署)

</div>

---

<p align="center">
  <img src="docs/screenshots/hero-dashboard.png" alt="FlowDeck 深色单屏总控台" width="100%" />
</p>

## 关于本项目

FlowDeck 是独立维护的自托管个人工作台，面向多台 NAS / 服务器统一入口场景持续演进。除基础工作台能力外，本项目重点扩展了：

- **多主机应用联动**：通过 `DESKFLOW_REMOTE_AGENTS` 接入 Dockter Agent，只读扫描远端容器并与本机应用合并导入；
- **同名自动消歧**：跨主机同名应用统一追加 `· <主机标签>`，同主机撞名再追加容器名/端口；
- **卡片来源色标**：不破坏原有玻璃质感，以 3px 内嵌细色边与图标小色点标识主机来源；
- **内网安全策略**：图标抓取只跟随本机、Agent 与图标库白名单内的有限重定向，防止 SSRF 逃逸。

> 环境变量沿用 `DESKFLOW_*` 前缀以保持部署配置兼容，不影响项目独立维护与版本管理。

## 核心亮点

把每天离不开的**导航启动器、日程待办、多机监控、系统通知**装进同一块毛玻璃桌面——纯本地 JSON 存储，无需配置数据库，单容器一分钟跑起来。

### 极致顺手的导航与整理
- **浏览器直接拖拽收藏**：直接把浏览器地址栏或书签栏里的网址拖进工作台空白处，松手即建卡片、自动去重与跳转提示、后台抓取高清图标。
- **书签 HTML 一键导入**：支持直接导入 Chrome / Edge / Firefox / Safari 导出的 `.html` 书签文件（自动保留文件夹结构），也支持批量粘贴网址。预览时分开统计重复项和无效网址，可勾选要保留的条目。
- **自由定点排布与叠拖建夹**：卡片与组件可拖放到任意网格坐标；两张卡片叠放自动合并为磨砂文件夹；拖到屏幕边缘停顿即可跨页搬运。
- **悬停缩略图切页**：鼠标轻触底部胶囊展开 macOS/iOS 风格实时缩略图条，可以选页、添加或拖动排序。在设置里拖动时按 Esc 可取消这次移动，手机长按手柄拖动或用上下箭头调序。
- **撤销布局调整**。使用 `Cmd/Ctrl + Z` 多步撤销，保留历史快照，隐藏恢复入口。

### 搜索、快启与桌面小组件
- **全局快捷启动器（`Cmd/Ctrl + K`）**：支持中文**全拼、拼音首字母与自定义别名**秒搜应用；支持按 `待办:` / `消息:` / `文件:` 跨模块直达，还能一键找出长期未使用应用并整理成夹。
- **多引擎聚合搜索**：内置 Google / 百度 / 必应 / 搜狗及自定义引擎，输入实时联想并同步匹配本地应用（可选唯一匹配时回车直开）。
- **8 种可自由拉伸的桌面小组件**：内置**日历、待办、设备状态、服务健康、实时天气、便签（支持一键转待办）、消息快览、收藏夹**；均支持拖拽右下角自由调整列宽与行高。
- **批量整理**：按住 Shift 点击卡片或在空白处框选，可以一起移动到其他分页、放入文件夹或新建文件夹；按 Esc 取消，保存后可撤销，单张卡片也能直接拖到底部的分页缩略图上。 删除前会列出选中的书签和域名，未选中书签时禁用删除。内置工具、文件夹和小组件保留。
- **手动检查书签**：在批量整理中打开「检查书签」，确认后浏览器向列表中的 HTTPS 地址发送不带凭据的 HEAD 请求；受限站点需要手动核对，检查不会删除书签。
- **[待办详情和附件](docs/screenshots/task-details.png)**。标题旁可加星标，左栏的事项时间合并日期与时刻，按需选择仅日期、全天或结束时间，下面设置重复与提醒，右栏编辑详情、查看识别结果和拖放附件，窄屏改为单列。事项时间用于日历和排序。支持公历或农历每年重复、指定星期、间隔天数和月末，完成后推进至下一次。可选到点、多个提前时间、自定义分钟数或不提醒，已有提醒仍按原时间。7 天和 30 天从现在起，包含今天，不带入历史和无日期项。各页签按日期和时间从早到晚排列，无日期备忘排在有日期事项之后。成功拆出提醒并复制附件后，关闭编辑器会移除未再改动的原备忘，可撤销。PDF 使用浏览器阅读器，支持时默认打开缩略图栏。[多次提醒示例](docs/screenshots/task-alerts.png)。无日期备忘每天显示在「今天」，不会变成逾期。文件行底色表示上传和下载进度。粘贴通知后可选择提醒或为多天会议另建提醒。“某日前提交”默认取上一工作日 17:00，会议未写时刻默认 09:00，按北京时间计算。节假日和调休使用内置日历，覆盖年份以外仅排除周末。拖入或选择文件后，点文件卡预览图片、PDF、文本或音视频。保存后可重新打开或下载，办公文档下载后使用本地软件查看。每条最多 20 个附件，单个最大 80 MB。删除待办后附件不再显示，服务器仍保留文件以支持撤销。
- **待办提醒**。当前提醒可标记完成，或点「稍后提醒」选择 10 分钟后、1 小时后或明早 9 点。已完成和失效的记录不再显示操作。新增行内操作沿用 `.desk-action` 和明暗主题控件配色，筛选与只读状态分别呈现。
- **[下拉预览](docs/screenshots/engine-preview.png)**：鼠标停在搜索引擎、外观或设置选项上即可预览，移出收起，点击固定。触屏仍用轻点。消息和选项等待时在原位置显示进度。
- **快捷搜索与跨模块直达**：按 `Cmd / Ctrl + K` 在应用、待办、文件和消息间切换，分组查看结果并高亮匹配文字，按历史记录偏好显示最近使用，搜索词也可直接带入新待办。
- **待办时间**：卡片和看板统一时钟图标、等宽日期和时刻，逾期时间标红。
- **表单与下拉**：输入框、时间和选择器使用统一的细边框与浅深主题，键盘聚焦保留清晰轮廓。
- **全键盘与右键操作**：`/` 聚焦搜索、`Cmd/Ctrl + K` 全局快启、`← / →` 翻页、`Alt + 方向键` 移卡、`Cmd/Ctrl + Z` 撤销；空白处右键或长按即可新建文件夹、添组件、换壁纸或随机切图。

### 时间管理、运维监控与消息流
- **中国农历与日程日历**：自带农历、二十四节气、法定节假日「休 / 班」角标、悬浮日程预览与单日日程待办弹窗。手机切周可跨月，日程和待办按时间混排。
- **待办与四列拖拽看板**：输入「明天下午五点发样片」可预览和调整时间。手机可按列名跳转。提供「全部 / 今天 / 明天 / 7 天 / 30 天」筛选、语音录入、优先级、重复与习惯追踪、逾期重新定时、完成后撤销及**四列拖拽看板**（待办 / 进行中 / 暂停中 / 已完成）。
- **多设备 SSH 监控与在线绿点**：一站实时监测本机及远程 **Linux / macOS / Windows** 节点的 CPU、内存与磁盘；连续采样后悬停可查看变化，卡片内不绘制曲线，书签卡片右上角绿点实时提示自托管服务在线状态。
- **悬浮消息抽屉与 Webhook**：同类消息合并，未读用红点提示，滚动续载历史，支持 Markdown 正文与附件预览。文件卡片用彩色图标区分 TXT、MD、PDF、办公文档和压缩包。自带 **HTTP Webhook & CLI** 推送接口及可选 Web Push 浏览器系统通知。

### 视觉引擎与全端体验
- **翻页与设置**。滑回已打开的分页时保留原卡片。壁纸按需加载，分类吸顶后切换到短列表仍保持置顶。滚动条随滚动短暂出现，快速关闭待办详情时从当前画面直接收起，保留下层看板。弹窗开合和手机消息页切换跟随系统的减弱动态效果偏好。手机长按工具即可移动到文件夹。
- **内置动态壁纸与细粒度微调**：开箱即用静态风景 + **9 套零体积 WebGL/Canvas 动态壁纸** + 38 色纯色/渐变 + 自定义上传（最高 80 MB 图片/视频）；支持模糊/亮度、收藏/隐藏、定时轮换、卡片透明度/圆角/间距/列数、鼠标微光特效、沉浸顶栏与背景对比度自适应。
- **多端自适应、PWA 与可选锁屏**：宽屏/笔记本自适应单屏排布，手机端可横滑切页、点按底部圆点，并支持 PWA 添加到主屏幕；设密码即开启安全锁屏，留空免密直进。

---

## 全场景界面预览

### 浅色通透模式 & 实时动态壁纸引擎

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/light-mode.png" alt="浅色模式总控台" />
      <p align="center"><b>浅色通透模式</b><br /><sub>自动适配背景明暗对比度，明亮壁纸下文字与卡片依旧清晰克制</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/settings-wallpaper.png" alt="壁纸与外观设置" />
      <p align="center"><b>内置动态壁纸引擎</b><br /><sub>静态 / 9 套 WebGL 动态 / 渐变纯色 / 自定义上传，悬停预览动态效果，全屏预览时用方向键或横滑切换</sub></p>
    </td>
  </tr>
</table>

### 悬停缩略图切页 & 磨砂文件夹整理

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/page-overview.png" alt="悬浮缩略图切页" />
      <p align="center"><b>悬停缩略图切页</b><br /><sub>鼠标轻触底部胶囊展开全部页面缩略卡，秒速切页与快速新建</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/folder-popup.png" alt="磨砂文件夹浮层" />
      <p align="center"><b>磨砂文件夹与服务绿点</b><br /><sub>卡片叠拖自动成组、支持跨页拖拽与在线状态巡检，浏览器书签拖入即收</sub></p>
    </td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/batch-selection.png" alt="选中两张卡片，使用底部工具栏批量整理" /></p>

### 多引擎聚合搜索 & 全局快捷启动器（Cmd/Ctrl + K）

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/search-engines.png" alt="多搜索引擎切换" />
      <p align="center"><b>多引擎聚合搜索</b><br /><sub>一键切换主流或自定义引擎，输入同时提供搜索联想与本地应用匹配</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/quick-launcher.png" alt="Cmd+K 全局快捷启动器" />
      <p align="center"><b>全局快捷启动器</b><br /><sub>支持全拼/首字母/别名模糊直达应用，按前缀跨模块秒搜待办、消息与附件</sub></p>
    </td>
  </tr>
</table>

### 8 种可拉伸小组件 & 细粒度外观自定义

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/widget-picker.png" alt="8 种桌面小组件面板" />
      <p align="center"><b>8 种桌面小组件自由拼装</b><br /><sub>日历、待办、设备状态、服务监控、天气、便签、消息、收藏均支持拖拽调尺寸</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/appearance-settings.png" alt="工作台桌面布局设置" />
      <p align="center"><b>细粒度外观与布局微调</b><br /><sub>电脑使用侧栏，手机按分类进入。调整透明度和图标后可预览桌面，再决定是否保存</sub></p>
    </td>
  </tr>
</table>

### 农历日程弹窗 & 四列拖拽任务看板

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/calendar-agenda.png" alt="单日日程与待办弹窗" />
      <p align="center"><b>农历日历与日程管理</b><br /><sub>完整展示农历、节气与休班角标，点选日期统一查看并新建日程与当日待办</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/kanban-board.png" alt="四列拖拽任务看板" />
      <p align="center"><b>四列拖拽看板与语音速记</b><br /><sub>待办 / 进行中 / 暂停中 / 已完成自由拖转，支持语音录入与逾期重新定时、完成后撤销</sub></p>
    </td>
  </tr>
</table>

### 悬浮消息抽屉 & 移动端工作台

<table>
  <tr>
    <td width="66%" valign="top">
      <img src="docs/screenshots/message-drawer.png" alt="悬浮消息中心抽屉" />
      <p align="center"><b>悬浮消息抽屉与 Webhook</b><br /><sub>同类 CI/CD、备份与巡检消息分别归组，支持 Markdown、附件预览与一键已读。鼠标快速扫过消息时，途经的行与图标会短暂亮起</sub></p>
    </td>
    <td width="34%" valign="top" align="center">
      <img src="docs/screenshots/mobile-view.png" alt="移动端日历和待办" width="235" />
      <p align="center"><b>移动端工作台</b><br /><sub>在日历和待办卡片上横滑切页，底部圆点直接浮在壁纸上，同日提醒只显示时间</sub></p>
    </td>
  </tr>
</table>

---

## 壁纸资源说明

- **已打包进仓库（开箱即用）**：3 套内置静态壁纸（雪山暮色、松间云海、雾蓝）+ **9 套实时渲染动态壁纸**（极光白、暗夜光束、姿态棱镜、日落流体、宇宙流体、深夜流体、潮汐光影、流星夜、湖畔落雪）+ 38 色纯色与 0–360° 渐变 + 自定义图片/视频上传（最高 80 MB）。
- **可选外置图库/航拍视频包（按需自备）**：出于版权与仓库体积考虑，第三方 4K 航拍视频未内置打包；如需挂载自有壁纸或航拍视频库，只需把媒体文件与 `index.json` 放入 `data/wallpapers/`，前端会自动识别并提供画质切换与日夜适配。静态和动态共用“画质”，默认最高。可在清单声明 originalVideo（id-original.mp4）、originalStill（id-original.webp）、still4k（id-4k.webp）。动态尺寸与静帧不同时填写 videoWidth、videoHeight；按图库实际宽度提供 5.6K（5632）、6K（6000 至 7679）、8K（≥7680）。下拉菜单每档一项，同档优先原片。画质与搜索框同高同排，空间不足时优先缩短搜索框，静态和动态从顶部分类选择。缺少原片时按可用版本回退。

---

## 快速部署

### 方式一：Docker Compose（推荐）

```bash
git clone https://github.com/rubermoder/flowdeck.git
cd flowdeck
cp .env.example .env
docker compose up -d
```

打开 `http://localhost:3800` 即可使用。首次启动会自动初始化示例分页与小组件，所有持久化数据保存在 `./data`。

### 方式二：本地 Node.js 运行

要求 Node.js 22+：

```bash
git clone https://github.com/rubermoder/flowdeck.git
cd flowdeck
npm install
npm run build
npm start
```

开发调试（前后端热更新联调）：

```bash
npm run dev
```

---

## 常用配置

环境变量（`.env`）：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3800` | 服务监听端口 |
| `DESKFLOW_DATA` | `./data` | 持久化数据目录（偏好、书签、消息、上传壁纸、设备配置） |
| `DESKFLOW_PASSWORD` | 空 | 访问密码；留空免密直进，设置后启用登录锁屏与 HttpOnly Cookie 会话 |
| `DESKFLOW_WEBHOOK_TOKEN` | 空 | 消息推送接口 `POST /api/workbench/messages/publish` 的 Bearer Token |
| `DESKFLOW_HEALTH_CHECK` | `1` | 书签服务可达性绿点检测开关（`0` 关闭） |
| `PUBLIC_ORIGIN` | `http://localhost:3800` | 公网访问地址（用于 HTTPS 场景下的 Web Push 通知跳转） |

## 可选的 NAS 和图标服务

设置访问密码后，按需为 FlowDeck 进程配置以下环境变量。使用 Compose 时将变量加入服务的 environment，重建容器。未配置时隐藏对应入口。

| 环境变量 | 用途 |
| --- | --- |
| `DESKFLOW_LAN_HOST` | 填 NAS 的主机名或 IP，不带协议和端口，例如 `nas.example.org`。只为该主机抓取图标，不跟随跳转或跨站图标链接。带查询参数的地址跳过。 |
| `DESKFLOW_DOCKER_SOCKET` | 容器内受限代理的 Unix socket 路径，配合上面的主机名开启「工作台设置 → 应用导入」。 |
| `DESKFLOW_HD_ICONS_URL` | 自建 HD-Icons 服务根地址，例如 `http://192.168.5.19:50560`。编辑书签时可点「图标库」挑选；应用扫描或站点抓不到图标时，按容器名 / 镜像名 / 应用名自动检索图标库并下载到本地缓存作为兜底。 |
| `DESKFLOW_DOCKTER_ICONS_URL` | 可选二级兜底：Dockter 主控根地址，例如 `http://192.168.5.19:9028`。HD-Icons 也没有匹配图标时，按名称探测 Dockter 本地图标库里的自制语义图标（如 `trawl.svg`），无需凭据。 |

仅允许代理读取运行中的容器清单（`GET /containers/json?all=0`）。请使用受限代理，[Docker 守护进程权限很高](https://docs.docker.com/engine/security/)，直接挂载原始 socket 并标为只读也不能限制 API 方法。只给可信用户开放工作台。

导入前可勾选应用，已有网址自动跳过。配置 `DESKFLOW_HD_ICONS_URL` 后，站点没有 favicon 或图标抓取失败时会自动联动 HD-Icons 按名称匹配并持久化到本地；再配 `DESKFLOW_DOCKTER_ICONS_URL` 可继续复用 Dockter 本地图标库中的自制图标；两者都找不到才退回字母占位。将仓库里的 `docker-apps-overrides.json` 示例复制到数据目录并按容器名修改，重新扫描即可生效。用 `url` 指定地址、`name` 指定名称、`group` 放进当前页的文件夹、`exclude` 排除容器。只有被选中的条目在保存时尝试抓取图标。分页菜单的「刷新图标」仅更新目标页，可能替换自定义图标。

![应用导入预览，演示数据](docs/screenshots/nas-import.png)
![删除前逐项核对书签](docs/screenshots/batch-delete.png)

### 多设备状态监控

点击设备卡片右上角的「详情」，查看异常日志。多台设备出现异常时，电脑左侧按设备筛选，右侧滚动查看事件，手机在顶部横滑选择设备。数字表示各设备的记录数。每条记录依次显示设备、异常原因、时间和当时的读数，同一天内恢复时只显示一次日期。实时用量直接显示在桌面卡片上，手机点摘要「查看用量」打开完整表格。未读到数据和采样中断会单独标注。未读时保留三条空轨道，百分比显示「-%」，内存和硬盘按 -/32GB 格式保留上次成功采集的总量。卡片及详情正常进度均为白色。每分钟采样，CPU、内存或磁盘使用率达到 95% 时记录，连续相同异常合并。数据目录保留最近 30 天内结束的记录和未结束的事件，最多 100 条。

![演示节点的设备异常日志](docs/screenshots/device-incidents.png)

工具、书签和日程在宽屏上并排显示关联字段，手机保持单列。选歌和完成记录按内容收起空白。

![新增工具的桌面布局](docs/screenshots/tool-editor.png)

复制 `config/devices.example.json` 到 `data/devices.json` 并按需填写节点：

```json
[
  { "id": "local-host", "name": "Local Server", "type": "local", "diskPath": "/" },
  { "id": "home-nas", "name": "Home NAS", "type": "ssh-linux", "host": "nas.example.lan", "diskPath": "/volume1" },
  { "id": "mac-studio", "name": "Mac Studio", "type": "ssh-macos", "host": "mac.example.lan" },
  { "id": "win-pc", "name": "Desktop PC", "type": "ssh-windows", "host": "pc.example.lan" }
]
```

> 远程节点通过免密 SSH 采样；Docker 部署时取消 `docker-compose.yml` 中 `~/.ssh:/root/.ssh:ro` 注释即可。未配置时默认监控宿主机。

### 推送消息到工作台

新接入的重复通知请用固定的消息组，例如 `group: { "type": "topic", "id": "backup-result", "title": "备份结果" }`。旧消息同来源同标题时合并到一行，进入组内可查看每条原始记录。未读行保持透明底，列表触底或组内上翻自动读取下一批。

通过 HTTP Webhook 接入 CI/CD、定时脚本或监控告警：

```bash
curl -X POST http://localhost:3800/api/workbench/messages/publish \
  -H "Authorization: Bearer YOUR_WEBHOOK_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "source": "GitHub Actions",
    "title": "Release v1.0.0 构建成功",
    "kind": "report",
    "text": "全部测试已通过，容器镜像已推送完成。"
  }'
```

本地 CLI 在未指定 `--url` 且未设置 `DESKFLOW_URL` 时可重复使用 `--attach`，每条最多 8 件，图片单件不超过 20 MiB，其他附件单件不超过 1 GiB。使用 HTTP 推送时只发送消息内容。

通过内置 CLI 调用 Webhook 的示例

```bash
echo "夜间快照备份完成，共 4.2 GB。" | node scripts/notify.mjs \
  --url http://localhost:3800 \
  --token YOUR_WEBHOOK_TOKEN \
  --source "Backup Bot" \
  --title "备份完成"
```

---

## 目录结构

```text
flowdeck/
├── src/                  # React 19 + TypeScript 前端与 WebGL 动态壁纸引擎
├── server/               # 零外部框架原生 Node.js HTTP 服务与本地 JSON 存储
├── scripts/notify.mjs    # 命令行消息推送脚本
├── config/               # 多设备监控配置示例
├── docs/screenshots/     # README 全场景界面预览图
├── Dockerfile            # 多阶段轻量镜像构建
└── docker-compose.yml    # 一键容器编排
```

## License

[MIT](LICENSE)
