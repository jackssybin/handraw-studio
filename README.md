# Handraw Studio

> 本目录是 `pic.jackssybin.cn` 的源码，位于工作区 `pic/handraw-studio/`，
> 是独立 Git 仓库（`jackssybin/handraw-studio`）。上游风格库数据在同级的
> `../handraw-style/`，由 `HANDRAW_ROOT` 指向，符合下方「目录要求」章节。
> 工作区总说明在本机四目录工作区上一级父目录的 `README.md`（不属于本仓库）。

基于 [yang0/handraw-style](https://github.com/yang0/handraw-style) 的本地视觉创作工作台。它把风格库、个人 IP 参考形象、提示词编辑、多模型生图、文章组图、公众号封面、小红书图文和文章导出整理到同一个网站中。

- 372 种视觉风格、170 种排版图型、36 种主题配色。
- 支持个人 IP 参考图与固定角色设定。
- 支持 Agnes、OpenAI、Google Gemini、火山 Seedream、阿里通义万相及自定义模型 ID。
- 粘贴文章后自动规划封面和正文插图，逐张修改、批量生成并导出带图文章 ZIP。
- Node.js 原生实现，无第三方 npm 运行依赖，图片与历史记录默认保存在本机。

## 界面预览

![Handraw Studio 风格库](docs/screenshots/gallery.png)

| 创作台 | 文章封面与插图规划 |
| --- | --- |
| ![创作台](docs/screenshots/studio.png) | ![文章配图规划](docs/screenshots/article-plan.png) |

## 目录

1. [功能介绍](#功能介绍)
2. [支持的生图服务](#支持的生图服务)
3. [目录要求](#目录要求)
4. [快速开始](#快速开始)
5. [配置 API 密钥](#配置-api-密钥)
6. [使用教程](#使用教程)
7. [部署与长期运行](#部署与长期运行)
8. [数据、备份与隐私](#数据备份与隐私)
9. [接口一览](#接口一览)
10. [常见问题](#常见问题)
11. [校验与验证范围](#校验与验证范围)
12. [上游署名与许可](#上游署名与许可)

## 功能介绍

### 完整风格库

- 浏览 372 种手绘、写实、漫画、信息图、电商和 IP 设计风格。
- 查看 170 种排版图型与 36 种主题配色。
- 按新旧编号、中英文名称、作者、视觉特征、关键词和分类检索。
- 收藏常用风格、版式和配色，收藏记录保存在当前浏览器。
- 查看示例图片、原始提示词和视觉特征，一键应用到创作台。

### 可控的提示词创作

可组合画面主题、标题、摘要、目标受众、风格、版式、1–3 种主题色、画面模式、画幅比例、补充要求和个人 IP。系统先编译结构化提示词，也允许直接编辑最终文本。生成后会保存实际使用的完整提示词。

### 个人 IP 形象

在“创作台 → 个人 IP 形象 → 管理 IP”中可以：

- 上传 PNG、JPEG 或 WebP 参考图，或把当前生成结果保存为 IP 参考图。
- 记录角色名称、发型、脸型、眼镜、服装配色和标志性特征。
- 在公众号封面、文章插图、小红书封面和卡片中复用同一角色。
- 随时切换或删除角色。

每次生成都会同步当前选择的 IP 文字设定和参考图。先生成方案、后切换角色时，旧 IP 段会被替换，不会混用两个角色的设定。

### 文章封面与正文组图

选择“文章配图”并粘贴 Markdown 或纯文本后，系统会识别章节和段落，按篇幅决定正文图数量，为每个点位选择锚点、版式和视觉策略，并额外规划一张封面。

- 封面可以关闭。
- 封面比例支持公众号 2.35:1、横版 16:9、小红书 3:4 和方形 1:1。
- 每张图片的提示词都可以独立修改。
- 批量生成显示进度，单张失败后继续后续图片；缺少密钥时暂停，配置后可重试。

### 小红书组图

“小红书组图”场景会把主题或要点正文拆成 1 张 3:4 封面和若干张要点卡片。每张卡片都有独立标题、锚点、版式和提示词，并可单独重绘。组图 Markdown 可以单独导出。

### 作品历史与尺寸导出

- 保存提示词、风格、版式、配色、画幅、模型、IP 和生成时间。
- 支持复用历史参数、复制提示词、下载原图和删除作品。
- 支持平台尺寸中心裁剪导出。
- 公众号封面可叠加标题、摘要和品牌样式。
- 平台尺寸版本可以重新保存到历史记录。

## 支持的生图服务

| 服务商 | 默认模型 | 可选模型 | IP 参考图 | 密钥环境变量 |
| --- | --- | --- | --- | --- |
| Agnes | agnes-image-2.1-flash | agnes-image-2.1-flash | 支持 | AGNES_API_KEY 或 AGNES_TOKEN |
| OpenAI | gpt-image-2 | gpt-image-2、gpt-image-1 | GPT Image 支持 | OPENAI_API_KEY |
| Google Gemini | gemini-3-pro-image | gemini-3-pro-image、gemini-3.1-flash-image、gemini-2.5-flash-image | Gemini 多模态模型支持 | GEMINI_API_KEY 或 GOOGLE_API_KEY |
| 火山 Seedream | doubao-seedream-5-0-260128 | doubao-seedream-5-0-260128、doubao-seedream-4-0-250828 | Seedream 4.0 及以上支持 | ARK_API_KEY |
| 阿里通义万相 | qwen-image-2.0-pro | qwen-image-2.0-pro、wan2.7-image-pro、wan2.7-image | Wan 2.7 支持，Qwen Image 不支持 | DASHSCOPE_API_KEY |

模型输入框允许填写服务商提供的其他准确模型 ID，也支持火山方舟推理接入点 ID。实际可用模型取决于账号权限、地区和服务商当前的模型列表。

| 服务商 | 服务地址环境变量 | 默认地址 |
| --- | --- | --- |
| Agnes | AGNES_API_BASE | https://apihub.agnes-ai.com |
| OpenAI | OPENAI_BASE_URL | https://api.openai.com/v1 |
| Gemini | GOOGLE_BASE_URL | https://generativelanguage.googleapis.com/v1beta |
| Seedream | SEEDREAM_BASE_URL | https://ark.cn-beijing.volces.com/api/v3 |
| 通义万相 | DASHSCOPE_BASE_URL | https://dashscope.aliyuncs.com |

## 目录要求

Handraw Studio 不复制上游风格库。启动时会读取 handraw-style 仓库中的结构化数据、提示词和示例图片，因此需要同时准备两个目录。

推荐并排存放：

~~~text
projects/
├── handraw-style/       # 上游风格库
└── handraw-studio/      # 本网站
~~~

默认寻找与 handraw-studio 同级的 handraw-style。如果风格库位于其他位置，通过 HANDRAW_ROOT 指定：

~~~dotenv
HANDRAW_ROOT=D:/code/your-path/handraw-style
~~~

相对路径以 handraw-studio 为基准，例如：

~~~dotenv
HANDRAW_ROOT=../handraw-style
~~~

## 快速开始

### 环境要求

- Node.js 18.17 或更高版本。
- npm 随 Node.js 一并安装。
- 至少一个可用的生图服务 API Key。
- 能访问对应模型服务的网络。

检查版本：

~~~bash
node --version
npm --version
~~~

项目没有第三方 npm 运行依赖，不需要执行 npm install。

### 从 GitHub 获取并运行

~~~bash
git clone https://github.com/yang0/handraw-style.git
git clone https://github.com/jackssybin/handraw-studio.git
cd handraw-studio
~~~

复制环境变量文件。

Windows PowerShell：

~~~powershell
Copy-Item .env.example .env
~~~

macOS / Linux：

~~~bash
cp .env.example .env
~~~

编辑 .env，至少填写一个服务商密钥：

~~~dotenv
AGNES_API_KEY=你的密钥
PORT=4173
HOST=127.0.0.1
HANDRAW_ROOT=../handraw-style
~~~

启动：

~~~bash
npm start
~~~

打开 http://127.0.0.1:4173 。开发时可使用 npm run dev，文件变化后自动重启。

### 使用已有风格库

如果本机已有 handraw-style，只需在 .env 中设置实际路径：

~~~dotenv
HANDRAW_ROOT=/absolute/path/to/handraw-style
~~~

Windows 路径建议使用正斜杠：

~~~dotenv
HANDRAW_ROOT=D:/code/ai_codex_project/handraw-style
~~~

### Windows 一键启动

双击“启动网站.cmd”。脚本会查找 Node.js、启动服务并打开浏览器。如果 4173 端口被占用，可在 .env 中把 PORT 改为 4174，然后访问 http://127.0.0.1:4174 。

## 配置 API 密钥

### 在网页中配置

1. 点击右上角“API 设置”。
2. 选择服务商。
3. 填入对应 API Key。
4. 选择是否长期记住。
5. 保存后，在创作台顶部切换服务商和模型。

不勾选“长期记住”时，密钥只保存在当前标签页的 sessionStorage；勾选后保存在 localStorage。浏览器密钥只通过本机服务转发给对应模型服务商，不会写入作品历史。

### 通过服务器环境变量配置

读取顺序：

1. 请求头中的浏览器密钥。
2. .env 或进程环境变量。
3. Agnes 在 Windows 上还会尝试读取用户或系统环境变量 AGNES_API_KEY。

~~~dotenv
AGNES_API_KEY=replace_with_your_agnes_key
OPENAI_API_KEY=
GEMINI_API_KEY=
ARK_API_KEY=
DASHSCOPE_API_KEY=
~~~

不要把真实密钥提交到 Git，也不要把包含密钥的 .env 发给他人。

## 使用教程

### 找到风格并生成图片

1. 在“风格库”按编号、名称、作者或特征搜索。
2. 打开详情，查看示例和提示词。
3. 点击“使用此风格”进入创作台。
4. 输入主题、标题、摘要和受众。
5. 选择版式、比例、配色和画面模式。
6. 点击“重新编译”，检查或直接修改提示词。
7. 在顶部选择生图服务与模型。
8. 点击“生成图片”。

生成后可以下载原图、裁剪导出、叠加封面标题，或保存到作品历史。

### 创建并复用个人 IP

1. 准备一张清晰的正面或半身参考图。
2. 打开“创作台 → 个人 IP 形象 → 管理 IP”。
3. 填写名称，例如“小林老师”。
4. 填写稳定特征，例如：

~~~text
黑色短发、圆框眼镜、深蓝色外套，温和理性的创作者形象；保留脸型、发型和服装配色。
~~~

5. 上传参考图，或先选中已生成图片，再点击“使用当前生成结果”。
6. 点击“保存 IP 形象”。
7. 保持“个人 IP 形象”下拉框为选中状态。

之后生成公众号封面、文章插图或小红书卡片时都会使用该角色。更换主题时，建议改变动作、场景和构图，不要频繁修改核心外观。

### 制作公众号封面

1. 选择“公众号封面”场景。
2. 填写主标题、文章摘要和目标读者。
3. 选择 IP、风格、配色和 2.35:1 比例。
4. 编译并检查提示词。主标题应简短，避免要求模型生成大量小字。
5. 生成图片。
6. 如需准确的中文标题，可使用“封面标题导出”，通过浏览器 Canvas 叠加标题并导出平台尺寸版本。

### 给文章配置封面和插图

1. 选择“文章配图”。
2. 粘贴 Markdown 或纯文本正文，至少 30 个字。
3. 填写文章标题，也可以点击“提取要点”辅助生成摘要和受众。
4. 选择 IP、风格和正文图比例。
5. 在“同时生成文章封面”下选择封面比例。
6. 点击“规划文章插图”。
7. 检查每张卡片的段落锚点、版式和提示词，必要时直接修改。
8. 点击单张卡片的“生成这张”，或点击“逐张生成全部”。
9. 失败项可修改提示词后单独重试。
10. 点击“导出图文 ZIP”。

如果仍有点位未生成，导出会跳过这些图片并提示缺失数量。

### 导出并迁移带图文章

解压后的目录类似：

~~~text
article-illustrated-xxxx/
├── article.md
└── images/
    ├── 01-cover.png
    ├── 02-figure.png
    └── 03-figure.png
~~~

article.md 使用 images/01-cover.png 这样的相对路径。移动文章时，请让 article.md 与 images 目录保持同级并一起复制。

原文已有一级标题时，导出顺序为“原标题、封面、正文”；没有一级标题时，会使用填写的文章标题生成一级标题。ZIP 文件也会保留在 storage/exports 中。

### 制作小红书组图

1. 选择“小红书组图”。
2. 填写主题、封面标题，并在正文区域粘贴要点，每行一条。
3. 点击“生成小红书组图方案”。
4. 修改封面和要点卡提示词。
5. 逐张或批量生成。
6. 点击“导出组图 Markdown”。

### 复用历史作品

1. 打开“作品历史”。
2. 在目标作品上点击“复用提示词”。
3. 网站会恢复风格、版式、颜色、比例、模型和仍存在的 IP。
4. 修改主题或提示词后重新生成。

## 部署与长期运行

### 局域网使用

默认 HOST 为 127.0.0.1，只允许本机访问。若要让同一局域网中的其他设备访问，可设置：

~~~dotenv
HOST=0.0.0.0
PORT=4173
~~~

然后通过本机局域网 IP 访问，例如 http://192.168.1.20:4173 。

网站没有登录和权限系统。不要直接把 4173 端口暴露到公网，也不要在不受信任的网络中开启 HOST=0.0.0.0。局域网中的其他访问者可能查看历史图片、使用服务器密钥生成图片或调用导出接口。

### 使用 PM2 保持运行

PM2 是可选的进程管理工具，不是项目依赖。

~~~bash
npm install -g pm2
pm2 start server.js --name handraw-studio
pm2 save
~~~

常用命令：

~~~bash
pm2 logs handraw-studio
pm2 restart handraw-studio
pm2 stop handraw-studio
~~~

Windows 也可以使用任务计划程序，在登录时运行“启动网站.cmd”。

### 使用 Nginx 反向代理

可将网站放在带 HTTPS 和访问认证的反向代理之后。生图请求可能持续数十秒，代理读取超时应适当放宽：

~~~nginx
location / {
    proxy_pass http://127.0.0.1:4173;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 300s;
    client_max_body_size 20m;
}
~~~

启用公网访问前，应在反向代理层增加身份认证、HTTPS、访问限制和必要的速率限制。

## 数据、备份与隐私

### 本地数据位置

- storage/images：生成图片和平台尺寸导出。
- storage/characters：IP 参考图。
- storage/characters.json：IP 名称与角色设定。
- storage/history.json：作品历史和提示词元数据，最多保留最近 500 条。
- storage/exports：文章导出目录和 ZIP。
- .env：服务器密钥与运行配置。

### 备份

备份作品时，停止服务或确保没有正在写入的生成任务，然后复制整个 storage 目录。仅迁移历史记录而不复制图片目录，会导致历史作品无法显示。

备份配置时，单独安全复制 .env。不要把 .env、角色参考图、生成图片或导出文章提交到公共 Git 仓库。

### 隐私

- 风格库、收藏和界面设置由网站直接读取。
- API 密钥只用于对应服务商的生成请求。
- IP 参考图会发送给当前选择的模型服务商；是否保留、如何训练或缓存由该服务商的条款决定。
- 网站本身没有账号系统、统计追踪或云端数据库。

## 接口一览

网站前端通过本机 HTTP API 完成操作，也可以在本地自动化流程中复用：

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | /api/catalog | 读取风格、版式、配色和画幅配置 |
| GET | /api/status | 读取各服务商配置状态和模型列表 |
| GET | /api/history | 读取作品历史 |
| GET | /api/characters | 读取 IP 角色列表 |
| POST | /api/analyze | 提取文章标题、摘要和受众 |
| POST | /api/prompt | 编译提示词 |
| POST | /api/plan | 规划文章或小红书组图 |
| POST | /api/generate | 调用所选模型生成图片 |
| POST | /api/characters | 创建 IP 角色并保存参考图 |
| POST | /api/export-article | 打包已生成图片和带图 Markdown |
| POST | /api/save-image | 保存浏览器导出的平台尺寸图片 |
| DELETE | /api/history/:id | 删除历史记录及本地图片 |
| DELETE | /api/characters/:id | 删除 IP 角色及参考图 |

生成接口通过 provider 和 model 字段选择服务商，通过 characterId 选择 IP。浏览器密钥可使用 x-provider-key 请求头；Agnes 仍兼容原来的 x-agnes-key。

## 项目结构

~~~text
handraw-studio/
├── server.js                 # HTTP 服务、API、静态文件和本地资产
├── lib/
│   ├── catalog.js            # 读取并规范化上游风格库
│   ├── prompt.js             # 风格、颜色、IP 和场景提示词编译
│   ├── planner.js            # 文章封面、正文图和小红书规划
│   ├── providers.js          # 多服务商注册、尺寸和请求适配
│   └── exporter.js           # Markdown、图片复制和 ZIP 打包
├── public/
│   ├── index.html            # 页面结构和弹窗
│   ├── app.js                # 前端状态、生成、规划和导出交互
│   ├── styles.css            # 响应式界面样式
│   └── fonts/                # 本地字体
├── scripts/
│   └── validate-catalog.cjs  # 风格库完整性校验
├── docs/screenshots/         # README 界面截图
├── storage/                  # 运行时数据，不作为源码提交
├── .env.example              # 环境变量示例
├── .gitignore
├── package.json
├── README.md
└── 启动网站.cmd
~~~

## 常见问题

### 启动后提示图库加载失败

检查 handraw-style 是否完整克隆，以及 .env 中的 HANDRAW_ROOT 是否指向仓库根目录。该目录下应包含风格数据、版式数据和 images 目录。修改 .env 后需要重启服务。

### 提示尚未配置 API 密钥

在“API 设置”中检查当前选择的服务商。Agnes 可以使用 AGNES_API_KEY 或 AGNES_TOKEN，其他服务商需要各自的密钥。浏览器密钥只对当前服务商生效。

### 返回模型不存在、无权限或计费错误

核对模型 ID 是否与服务商控制台中的名称完全一致，确认账号已开通该模型和对应计费方式。也可以直接填入可用的推理接入点 ID。新模型 ID 不一定已经出现在下拉列表中，但仍可在模型输入框中手动填写。

### IP 形象不像参考图

清晰的正面或半身图、稳定的发型和服装描述会更有帮助。确认当前模型支持图片参考；Qwen Image 等不支持参考图的模型只能使用文字设定。即使支持参考图，不同模型的角色一致性能力也有差异，重要封面建议多生成几次并挑选结果。

### 生成超时

图片生成可能需要数十秒到数分钟。网络不稳定、模型排队或服务商响应较慢都可能导致超时。可稍后重试，或切换到其他已配置的服务商。反向代理部署时还应检查 proxy_read_timeout。

### 导出时提示存在未生成点位

图文 ZIP 只打包已经成功生成且本地图片仍存在的记录。先回到方案页生成缺失图片，再重新导出。

### 移动 storage 后历史图片失效

history.json 保存的是相对图片地址。迁移时必须同时复制 history.json 和 images 目录，并保持 storage 的内部结构。

### Windows 没有读取到系统环境变量

设置 AGNES_API_KEY 后需要重新打开终端或重启网站进程。也可以直接在网站“API 设置”中填写当前浏览器使用的密钥。

### 是否需要安装 npm 依赖

不需要。项目只使用 Node.js 内置模块和浏览器原生 API。npm start 会直接运行 server.js。

## 校验与验证范围

运行语法检查：

~~~bash
npm run check
~~~

运行完整风格库校验：

~~~bash
npm run validate:catalog
~~~

当前校验结果：

- 372 个风格。
- 170 个版式。
- 36 个配色。
- 578 个可编译组合。
- missingImages 和 emptyPrompts 均为空。

Agnes 已实际验证公网 URL 与纯本地上传两种 IP 参考图生成、文章封面和正文图批量生成、ZIP 解压及 Markdown 相对图片路径。OpenAI、Gemini、Seedream 和通义万相已完成真实 endpoint、参考图格式和尺寸适配，并通过本地模拟响应检查；当前开发环境没有这些平台的可用密钥，因此尚未完成在线出图验证。

无头浏览器已验证模型切换、IP 选择、文章规划、页面生成按钮、批量生成、导出下载、密钥设置和历史记录。桌面与移动端创作台均已检查横向溢出。

## 上游署名与许可

风格、版式、配色数据及其示例图片来自 [yang0/handraw-style](https://github.com/yang0/handraw-style)，原作者为 yang0 和上游贡献者。使用这些数据与图片时，请同时查看并遵守上游仓库的许可和署名要求。

本仓库只包含 Handraw Studio 的网站源码与界面截图，不包含上游完整图片库。克隆和部署时需要单独获取 handraw-style。
