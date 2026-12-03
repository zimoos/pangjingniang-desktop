# 来源与许可

| 内容 | 来源及许可 |
| --- | --- |
| 应用自有代码与文档 | © 2026 zimoos，[MIT](LICENSE)。 |
| 调度内核 | [DeepSeek Super-agent 上游版本](vendor/superagent/UPSTREAM.md)，保留其 [MIT 许可](vendor/superagent/LICENSE)。 |
| 胖鲸娘 | 项目原创形象、图层、图标、绑定与动作，使用本仓库的 [MIT 许可](LICENSE)。[制作源文件](character/source/)中的 Rigkit 适配沿用 [live2d-halfbody-skill](https://github.com/bellisji233/live2d-halfbody-skill) 的 [MIT 许可](character/source/rigkit-LICENSE)。 |
| 随包 Node.js | [Node.js 及所带组件的许可](vendor/node/v24.13.0-LICENSE)。依赖版本锁定于 package-lock.json 和 src-tauri/Cargo.lock，各依赖保留其自身许可。 |
| 随库语音示例 | 胖鲸娘提供非商业试听和研究示例。Breeze TTS 2 自托管生成内容适用 [BreezeBlue Research and Non-Commercial License](licenses/Breeze-TTS-2.txt)，保留 [BreezeBlue 署名](licenses/Breeze-TTS-2-NOTICE.txt)。示例音频单独列明，应用代码的 MIT 许可不授予音频商业使用权。[试听目录](samples/voice/README.md) |
| 可选语音资源 | [SenseVoice 上游](https://github.com/FunAudioLLM/SenseVoice)、[Breeze TTS 2](https://huggingface.co/BreezeBlue/Breeze-TTS-2)。各自的发布版本、文件清单和校验值见 [语音资源清单](config/voice-runtime/models.json)。权重由使用者按上游条款取得。 |
| Cubism SDK for Web 5-r.5 | 桌面角色与动作预览随应用分发原版 Live2D Cubism Core 可再分发运行库，使用与再分发须遵守 [Live2D Proprietary Software License](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html)。Framework 与着色器使用其 [Framework 许可](public/character/licenses/Framework-LICENSE.md)。[原许可及版权声明](public/character/licenses/)均保留。 |
