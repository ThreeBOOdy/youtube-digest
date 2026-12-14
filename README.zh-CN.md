# YouTube Digest 本地版 · Modelflare

## V2.0 深度学习（试用）

打开带字幕的 YouTube 视频，在侧栏点“进入深度学习”。选择目标和字幕范围，确认发送后生成最多三个知识单元，或用“我的问题”手动创建。选择单元后先独立作答，再请求反馈、提示或完整答案。完成费曼复述或陌生迁移并取得明确评价后，七天后可做不同题目的复测。暂停或切换页面不会自动调用教学模型。

“导师与档案”可粘贴课件文字、追溯字幕引用和更正个人记录。仅在发送预览中授权必要的数据。学习中心可设每日教学请求次数上限（默认 30 次，失败的尝试也计数，不包含原版概览、翻译、笔记、解释或字幕请求，不等于金额上限）。模型判断不是实际执行代码的证明。

每个视频一份本地会话。学习中心支持继续、删除、导出 Markdown 或备份 JSON。JSON 可能包含原始字幕和个人作答，不要公开分享。先备份，再删除同视频旧会话并导入；导入后重新确认发送范围。清字幕缓存不会清除学习记录，重置扩展会清除记录。容量不足时请先备份并清理。

浏览器测试需另装 Python Playwright 和 Chromium。运行 `python tests/study-browser.py`。真实教学质量和第七天实验见 [评测说明](docs/teaching-evaluation.md)。

[English](README.md) | [简体中文](README.zh-CN.md)

基于 v1.2.0 改造。Chrome 侧边栏支持带时间戳的字幕、搜索、中英双语对照、AI 概览、选中文字讲解和笔记润色。所有 AI 功能固定使用 Modelflare 的 `gpt-6.3-astra`。原版发布包不包含这项改动。

## 加载与设置

1. 使用 Chrome 116 或更高版本，打开 `chrome://extensions`，启用开发者模式。如果已加载此目录，点击 YouTube Digest 卡片上的“重新加载”。首次安装时选择“加载已解压的扩展程序”，选本地版中直接含 `manifest.json` 的目录。使用 ZIP 时请先解压。保留该目录，避免移动或删除。
2. 关闭旧设置页和侧边栏，刷新已打开的 YouTube 标签页。右键扩展图标打开“选项”，或点击侧边栏的 Settings。确认页面显示 **Modelflare · gpt-6.3-astra**。
3. 在 **Supadata API 密钥** 填入自己的 [Supadata 密钥](https://dash.supadata.ai/)。同一扩展中的现有配置可继续使用。
4. 在 [Modelflare 控制台](https://modelflare.dev/keys) 选择包含 `gpt-6.3-astra` 的分组并创建专用密钥。自行填入 **Modelflare API 密钥**，点击“保存设置”，重新打开侧边栏。无需填写模型或地址。

旧 DeepSeek、自定义服务或来源不明的 AI 密钥不会被沿用。保存后会替换原 AI 配置。笔记和缓存保留在原 Chrome 个人资料的 `chrome.storage.local` 中。切换扩展 ID 或卸载可能导致旧数据不可用。请勿把密钥放进源码、提交、日志、截图、聊天或提示词。

## 真实视频验收

1. 打开一个未缓存的公开 `https://www.youtube.com/watch` 视频，确认有英文原生字幕。点击扩展图标，在 Transcript 搜索一个短语，点击时间戳检查跳转。
2. 切换“双语”，滚动几行检查译文是否对应。选中一句字幕查看讲解，打开 Overview 核对章节和重点引用。
3. 保存时间戳笔记，重新打开 Notes，确认笔记可回跳。核对 Modelflare 用量记录中的模型。已有缓存可能跳过请求，需要时只清除缓存的摘要，不要重置全部数据。

## 请求、费用和隐私

- Supadata 收到标准化视频地址，使用 `mode=native` 获取原生字幕，优先英文。没有字幕时不会切换到 AI 转录。Shorts、直播、私密和受限视频可能无法使用。
- [Chat Completions](https://docs.modelflare.dev/models/text/chat-completions/) 使用 `POST https://modelflare.dev/v1/chat/completions` 和 Bearer 认证。请求包含 `model`、`messages`、`max_completion_tokens`，需要 JSON 时使用 `response_format`。读取 `choices[0].message.content`。不传 `thinking`、`temperature` 或 `max_tokens`，不执行 DeepSeek 的空响应重试，也不切换服务。
- 概览可能发送整段字幕和视频信息。翻译、选文讲解和笔记润色发送相应内容与上下文。Modelflare 是网关，可能转发给上游。无开发者代理或遥测。扩展主机权限仅含 `www.youtube.com`、`api.supadata.ai`、`modelflare.dev` 的 HTTPS 地址。
- 两项服务独立计费。请查阅 [Supadata 价格](https://supadata.ai/pricing) 和 [Modelflare 模型价格](https://modelflare.dev/pricing/gpt-6.3-astra)。滚动时按需翻译，长视频和手动重试会增加用量。建议设置消费上限。
- 设置页可单独清理摘要缓存、删除全部笔记或重置所有数据。Chrome 本地存储并非加密保险库。更多信息见 [隐私说明](PRIVACY.md) 和 [安全说明](SECURITY.md)。

## 常见问题

- 面板未打开时确认已启用扩展、允许所需站点访问并刷新标准视频页。无字幕时检查 Supadata 额度和视频字幕轨道。
- AI 返回 401 或 403 时核对 Modelflare 密钥、分组和模型权限。429 时检查额度及限速。翻译超时或为空时可手动点击 Retry。不要分享请求头或完整网络记录。

## 工作区检查

在含 `package.json` 的源码目录运行。使用 Node.js 20+、npm 和 Python 3.9+（`python` 命令），无需安装第三方包。

```sh
npm test
npm run check
npm run package
```

测试模拟 Chrome 和服务响应，无需密钥。检查覆盖 JS 语法、权限及常见凭据模式。打包输出 `youtube-digest-modelflare.zip`，逐文件核对内容。安装包不含测试和构建工具。自动检查无法验证账号权限或 Chrome 真实视频交互。

[上游项目](https://github.com/zarazhangrui/youtube-digest) · [MIT 许可](LICENSE)
