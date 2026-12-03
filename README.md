# 胖鲸娘桌面助手

胖鲸娘用中文和你对话，可以在工作区里查找、阅读和修改代码，也可以跟进本机的 Codex 对话。桌面窗口使用 Rust 和 Tauri 2，对话与编码使用 Pi，角色动作由本地 MCP 调度。

**[试听胖鲸娘的声音（6.48 秒，WAV）](https://raw.githubusercontent.com/zimoos/pangjingniang-desktop/main/public/assets/voices/preview.wav)** · [全部音频及用途](samples/voice/README.md)

## 从源码运行

安装 Node.js 24.13 或更新的兼容版本、Rust stable，以及对应系统的 [Tauri 开发依赖](https://v2.tauri.app/start/prerequisites/)。macOS 需要 Xcode Command Line Tools，Windows 需要 Visual Studio C++ Build Tools 和 WebView2。

```sh
git clone https://github.com/zimoos/pangjingniang-desktop.git
cd pangjingniang-desktop
npm ci
npm start
```

首次打开可以先试听。要开始聊天，在引导页连接自己的模型。

| 已有服务 | 操作 |
| --- | --- |
| DeepSeek 或 OpenAI | 选择服务商，粘贴 API Key，点「验证并开始」。 |
| 自定义兼容服务 | 填 Base URL 和 API Key，获取模型列表或填写模型 ID。 |
| 已有 Pi 配置 | 选择「使用已有 Pi 配置」。 |
| Ollama 或 LM Studio | 打开「本地模型」，启动对应软件中的本地服务，选择已安装且支持工具调用的模型。安装软件和管理模型分别使用 [Ollama](https://ollama.com/download) 或 [LM Studio](https://lmstudio.ai/download)。 |

验证通过后，可以让胖鲸娘「读取当前项目的 README，告诉我怎么运行」。工作台的「模型连接」可随时更改服务。自填密钥保存到系统凭据库。源码和应用包均不携带聊天模型权重。

## 语音

推荐使用 **Breeze TTS 2** 合成中文语音，识别使用 SenseVoice。打开语音功能时，应用优先复用已有资源，缺少资源会显示下载提示。Apple 芯片 Mac 使用 MLX 运行时。源码包含 Windows x64 适配，Windows 真机验收尚未完成。[Breeze TTS 2](https://huggingface.co/BreezeBlue/Breeze-TTS-2) · [使用许可](licenses/Breeze-TTS-2.txt)

随库 WAV 可直接播放，无需下载任何模型。公开版可以使用设计音色。若要使用自己有权使用的参考音，请将 WAV 和 `reference-voice.json` 放在应用数据目录，并在 JSON 中填写相对音频路径 `audioPath` 和准确的逐字稿 `text`，重新打开应用后选择「参考音色」。Mac 数据目录是 `~/Library/Application Support/胖鲸娘`，Windows 使用应用标识 `com.zimoos.pangjingniang` 对应的应用数据目录。

## 桌面角色和动作

公开源码默认显示蓝鲸图标。动作 MCP 提供 15 个动作，包括挥手、思考工作、害羞、惊讶、摊手和指向。Live2D 表情、嘴型与动作控制代码在 [public/character](public/character/)，MCP 工具定义在 [src/motion-mcp.mjs](src/motion-mcp.mjs)。

已有本项目配套角色资源且获得相应授权时，将 `core.js`、`renderer.js`、`model.js`、`avatar.moc3`、`texture-0.png` 放在 `public/character/` 后再运行或构建，即可启用对应的角色渲染。这些文件仅在本地参与构建。

## Codex 工作台

安装 Codex 后，可以选择已有对话交给胖鲸娘跟进，也能指定项目目录创建新会话。已有对话的实时控制依赖其拥有者进程和协议版本。新会话走 Codex app-server。Mac 可用 Command + Shift + Space 呼出角色。

## 构建与许可

```sh
npm run desktop:build -- --bundles app,dmg
# 在 Windows x64 上
npm run desktop:build -- --bundles nsis
```

自有代码使用 [MIT 许可证](LICENSE)。Twemoji 图标、第三方依赖和语音示例分别适用各自条款。[第三方来源与许可](THIRD_PARTY_NOTICES.md)
