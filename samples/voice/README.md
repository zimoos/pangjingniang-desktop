# 胖鲸娘音频示例

这些是随仓库保存的原始 WAV 文件。点击试听链接可打开音频，或下载后用本地播放器收听。

| 胖鲸娘的声音 | 时长 | 试听 |
| --- | ---: | --- |
| 首次启动引导中的胖鲸娘 | 6.48 秒 | [播放 WAV](https://raw.githubusercontent.com/zimoos/pangjingniang-desktop/main/public/assets/voices/preview.wav) |
| 根据对话语气生成的回复 | 8.72 秒 | [播放 WAV](https://raw.githubusercontent.com/zimoos/pangjingniang-desktop/main/samples/voice/context-reply.wav) |
| 软糯小奶音 | 6.64 秒 | [播放 WAV](https://raw.githubusercontent.com/zimoos/pangjingniang-desktop/main/samples/voice/milk.wav) |
| 学说话的小奶音 | 8.00 秒 | [播放 WAV](https://raw.githubusercontent.com/zimoos/pangjingniang-desktop/main/samples/voice/tiny.wav) |
| 轻声奶音 | 7.68 秒 | [播放 WAV](https://raw.githubusercontent.com/zimoos/pangjingniang-desktop/main/samples/voice/soft.wav) |

上述五段是使用 Breeze TTS 2 合成的声音示例，供研究、非商业试听和评估。商业使用自托管生成音频需另行获得 BreezeBlue 的书面授权。[Breeze TTS 2 许可](../../licenses/Breeze-TTS-2.txt)

### 唤醒输入

以下三段用于检验麦克风输入和唤醒识别。

| 用途 | 时长 | 试听 |
| --- | ---: | --- |
| 清晰的短唤醒词 | 1.60 秒 | [播放 WAV](https://raw.githubusercontent.com/zimoos/pangjingniang-desktop/main/samples/voice/wake-clear.wav) |
| 连续唤醒输入，24 kHz | 8.48 秒 | [播放 WAV](https://raw.githubusercontent.com/zimoos/pangjingniang-desktop/main/samples/voice/wake-test.wav) |
| 同段唤醒输入，48 kHz | 8.48 秒 | [播放 WAV](https://raw.githubusercontent.com/zimoos/pangjingniang-desktop/main/samples/voice/wake-test-48k.wav) |

合成默认使用[原始参考录音](../../config/voices/reference.wav)和[逐字稿](../../config/voices/reference.json)。

在仓库根目录运行 `shasum -a 256 -c samples/voice/SHA256SUMS` 可核对上述九个音频文件。
