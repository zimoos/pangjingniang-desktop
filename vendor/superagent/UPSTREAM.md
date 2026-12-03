# Upstream

Source: https://github.com/deepseek-ai/dsh-superagent-prototype

Commit: 8c32a9dc5d72c033816c6a8110b37f40cf94fba4 (MIT).

The core domain Engine is vendored unchanged. Local desktop input, SQLite repositories,
DeepSeek routing, and Codex execution are adapters owned by this application.
The upstream DSH web app and DshExecutor are not used as the Codex runtime.
