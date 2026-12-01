# 来源与致谢

感谢「一个地质博士」（GitHub 用户 icebird1998）创建 Scientific Illustrator，并开放 draw.io 实时绘图、演示文稿编辑和科研插图工作流的实现。FigWeft 以 v1.5.4 和原作者提交的批处理改进为基础，在独立仓库内开发和发布。原始版权和 MIT 许可保存在 LICENSE 中。[Scientific Illustrator](https://github.com/icebird1998/scientific-illustrator) · [v1.5.4 源码](https://github.com/icebird1998/scientific-illustrator/tree/3a44435da8715b7d380d5b594259e3f495c5b336) · [批处理源码](https://github.com/icebird1998/scientific-illustrator/tree/a8ee9f032b1e4a67484789047f47f2ea48f435b7)

## 上游问题与 FigWeft 的实现

| Issue | 报告人 | FigWeft 对应功能 |
| --- | --- | --- |
| [#6](https://github.com/icebird1998/scientific-illustrator/issues/6) | z2332677 | 提供标准 stdio 配置、三服务诊断和可直接绘图的 CLI。提交者使用 MiniMax，原帖缺少客户端版本和请求日志，无法由公开信息确定该次报错的原因。 |
| [#11](https://github.com/icebird1998/scientific-illustrator/issues/11) | Williamwsk | Claude Code 市场与插件双清单，MCP 通过安装根目录定位，安装名为 `figweft@figweft`。 |
| [#19](https://github.com/icebird1998/scientific-illustrator/issues/19) | mcf20 | draw.io 与 PPTX 都能导出按对象组织的独立 Python 源码，支持改值和重建原生文件。 |

## 参考案例工作流

Sivia 的公开项目启发了 FigWeft 按图中关系选案例、按需先出预览和局部修订的流程。SmallEP、SteerVTE 案例的绘图提示、可编辑重绘和 WPS 对照由 FigWeft 制作，原图出处列在各自的记录中。[Sivia](https://github.com/exsinger-hub/Sivia) · [FigWeft 案例记录](examples/paper-figures/stroke-comparison.json)

## 上游合并请求

| PR | 贡献者 | FigWeft 中的对应内容 |
| --- | --- | --- |
| [#1](https://github.com/icebird1998/scientific-illustrator/pull/1) · [#2](https://github.com/icebird1998/scientific-illustrator/pull/2) | icebird1998 | 沿用 PowerPoint 跨平台后端和后台焦点策略。 |
| [#3](https://github.com/icebird1998/scientific-illustrator/pull/3) · [#4](https://github.com/icebird1998/scientific-illustrator/pull/4) · [#5](https://github.com/icebird1998/scientific-illustrator/pull/5) | icebird1998 | 延续面向初次使用者的安装指引、插件选择和直接可用的示例，更新为 FigWeft 的命令。 |
| [#7](https://github.com/icebird1998/scientific-illustrator/pull/7) · [#8](https://github.com/icebird1998/scientific-illustrator/pull/8) | icebird1998 | 保留 Office 加载项 PNG 图标和跨平台的文档识别、刷新、目标锁定及兼容性测试。 |
| [#9](https://github.com/icebird1998/scientific-illustrator/pull/9) | wuxiangru915 | 利用原有 MCP 服务实现跨客户端 CLI。FigWeft 的长连接采用前台 JSON Lines 会话，生命周期由调用进程控制。 |
| [#10](https://github.com/icebird1998/scientific-illustrator/pull/10) | GeeksChangeTheWorld | Gemini 扩展清单和共享 skills，按已安装扩展的位置启动服务。 |
| [#12](https://github.com/icebird1998/scientific-illustrator/pull/12) | 2911448 | Claude Code 注册和安装根目录解析。各客户端使用同一份实现和 skills。 |
| [#13](https://github.com/icebird1998/scientific-illustrator/pull/13) | icebird1998 | 沿用原作者指定的中文署名，在 README、许可证及任务窗格中致谢。 |
| [#14](https://github.com/icebird1998/scientific-illustrator/pull/14) | GenCurtis | 参考文件路径限制、图片读取、Office 本机令牌和状态探测提案，实现嵌套路径检查、原子发布、任务窗格凭据与连接状态验证。 |
| [#15](https://github.com/icebird1998/scientific-illustrator/pull/15) | GenCurtis | 根据实际检出位置生成 OpenCode 的 MCP 与 skills 配置。 |
| [#16](https://github.com/icebird1998/scientific-illustrator/pull/16) | thezavtrak-a11y | draw.io 文件同步使用桌面应用的文件 API，核对当前文档、未保存的修改及刷新后的页面。 |
| [#17](https://github.com/icebird1998/scientific-illustrator/pull/17) | icebird1998 | 采用有界批处理、对象顺序与失败恢复、只读规划及结构和渲染检查。 |
| [#18](https://github.com/icebird1998/scientific-illustrator/pull/18) | albertyxw | 采用兼容工具注册的坐标、表格和图表 schema，并处理剩余的联合类型与根级组合约束。 |
