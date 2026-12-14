# MD Terminator

本地 Markdown 阅读工具：彩色编辑部模式。

```sh
npm install
npm run dev
```

在终端显示的地址打开。`npm run build` 运行类型检查与生产构建。

启动后进入 Desk，可粘贴、打开或拖入 Markdown。粘贴非空文本立即进入阅读；手动输入后按 Cmd/Ctrl+Enter。支持导入 Markdown 文件。“新建”返回 Desk，侧栏的“历史”用于切换本次打开的文章与阅读位置。阅读页不显示源码，左侧提供多级目录，手机通过目录按钮展开。

历史与草稿仅存在当前标签页内存，结束会话后清空。外观与窗口偏好单独保存。旧版 md-terminator localStorage 键会被删除。文字不上传，无 AI 调用。远程图片需手动加载；加载会访问图片地址。剪贴板不可用时可手动粘贴。支持 GFM 和代码高亮，原始 HTML 不执行。大文档暂未使用虚拟滚动。

## 阅读外观

顶部 Aa 面板提供彩色编辑部、深夜编辑部、Solarized、Nord、Mocha 和跟随系统模式，可调整字体、栏宽、字号和行距。⌘F 查找正文，Enter 和 ⇧Enter 切换命中，Esc 关闭。点击已加载的图片可放大查看。

主题使用各项目色板适配本站排版，并非官方阅读器移植：
- Solarized：https://github.com/altercation/solarized （MIT）
- Nord：https://github.com/nordtheme/nord （MIT）
- Catppuccin：https://github.com/catppuccin/catppuccin （MIT）

阅读页顶部“导出 .md”下载当前文章的原始 Markdown（UTF-8），不包含页面样式或主题设置。文件名为 `文章标题_YYYYMMDD-HHMMSS-ffffff.md`，使用导出时本机时间；标题中的文件名特殊字符会被替换。历史文章打开后同样可以导出。

文章按一级至六级标题拆成嵌套章节卡片，同级标题各自独立，较低级标题归入最近的上级章节。标题前的引言和无标题文章使用独立卡片。代码块及引用内的标题不会拆分正文卡片；原始 Markdown 导出保持不变。

中文标点附近的加粗与斜体通过 remark-cjk-friendly 的只解析扩展识别（例如 `**可以借鉴：**以原文…`），不插入空格或改写原始 Markdown，导出内容保持不变。

悬停章节卡片时，右上角浮现复制图标（键盘聚焦按钮也会显示），不额外预留顶部空间，可覆盖正文；悬停子卡片时仅显示该子卡片的图标：复制该章标题、正文及全部子章节的原始 Markdown，不包含同级或上级章节；引言与无标题文章也支持复制。保留代码、表格及加粗标记，复制成功或失败均有提示。

## 结构图试验

自动识别“文书模板知识 → 取材指引知识 → 任务资料绑定（上传材料、知识库）→ 任务上下文 → 审查任务／生成任务”的完整连续纯文本组合，每个节点包含一行说明，任务资料绑定不附加说明。支持空行或段内换行，按原文顺序排布；箭头不代表额外业务关系。可切换结构图与原文，主题随外观设置变化。缺失节点、顺序不符或说明混杂时保留普通文本。首版为此类结构的试验模板，不自动还原任意图表。章节复制及导出仍使用原始 Markdown。

章节结构树：连续纯文本以“……模板”开头、带有 `3`、`3.2`、`3.2.X` 等明确章节编号时，可识别为章节树。按编号前缀嵌套；“内容属性：”“关联…”和“子章节可…”说明附在前一个章节下。必须存在至少三个节点及明确父子层级，缺父级、编号重复或内容不明确时保留原文。支持结构树／原文切换，后续解释段落保持原位置；不推断新的业务关联，复制和导出不改写原文。

## 本地 agent 调用

在工具目录运行一次 `npm ci && npm run build`。之后 agent 可执行 `bin/md-terminator.cjs`，从任意工作目录调用时使用它的绝对路径。例如在工具目录运行：

```sh
printf '# 检查结果\n\n全部通过。\n' | ./bin/md-terminator.cjs
./bin/md-terminator.cjs ./README.md -o ./阅读页.html
```

集成时将生成的 Markdown 原文写入子进程 stdin 并关闭输入流。退出码为 0 时，stdout 的一行文本是独立 HTML 文件的绝对路径。可将路径返回给用户，或在 macOS 上作为单独参数传给 open。失败时退出码非零，错误信息写入 stderr。未指定输出时生成临时文件，指定输出时需使用已有目录和新文件名。页面内含原文与阅读器资源，可离线打开。需要长期保留的文章请指定输出位置。

CLI 自动将 Markdown 引用的本地 PNG、JPEG、WebP、GIF 嵌入阅读页。相对图片路径以输入文件所在目录为准，通过 stdin 输入时以调用进程的当前目录为准。重复图片只打包一次。缺失图片会在 stderr 和页面中提示，远程图片仍需手动加载。

## macOS 本地应用

在 macOS 上安装依赖后运行 `npm run update:mac` 安装或更新应用。日常使用请打开 `~/Applications/MD Terminator.app`。开发验证可用 `npm run build:mac` 生成工作树内的构建产物。支持 Finder 打开方式、拖入 Markdown、⌘O 与粘贴。历史和阅读位置仅保存在本次会话。

其他本地 agent 可将 Markdown 原文通过 stdin 传给本工作树的 `bin/md-terminator.cjs --app`，或将 Markdown 文件路径作为单独参数传入。

```sh
./bin/md-terminator.cjs --app "方案 文档.md"
printf '# 检查结果\n\n全部通过。\n' | ./bin/md-terminator.cjs --app
```

CLI 的 `--app` 固定使用 `~/Applications/MD Terminator.app`。App 模式成功时退出码为 0、stdout 为空，表示应用已接收文稿。文件内相对图片以原文件目录解析，标准输入的相对图片以调用目录解析。`-o` 仅用于 HTML 模式。
