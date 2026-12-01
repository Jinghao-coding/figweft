# FigWeft 更新记录

## 2.0.0 · 2026-12-01

- 支持 Codex、Claude Code 和 Gemini CLI 安装，提供 OpenCode 配置和独立 CLI。`doctor` 逐个检查 MCP 握手、工具发现和实际只读调用。
- draw.io 和 PPTX 可以导出为独立 Python 程序。修改命名对象后执行程序，即可生成新的可编辑文件。
- draw.io 批量绘制保留编辑顺序。桌面文件同步检查活动文档和待保存修改，并回读画布。预览导出先生成临时文件，成功后再替换目标。
- WPS 与 PowerPoint 支持按批写入 PPTX。WPS 已打开旧文稿时可以另开当前修订的预览副本。可保留整幅配图作为一个图片对象，标题、正文和数据表仍可单独编辑。
- 统一处理工具注册 schema、文档目录限制和 Office 加载项的本机授权。FigWeft 拥有自己的安装标识、Office 加载项 ID、端口和工作目录。

运行 `npm test` 可验证三个 MCP 服务、Python 源码往返、OOXML 原生部件、绘制失败恢复、Office.js 命令确认及 WPS 状态处理。上游问题对应关系与贡献者见[来源与致谢](CREDITS.md)。
