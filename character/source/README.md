# 源文件说明

character.json 为绑定参数，art 指向 ../layers。demo-motion.js 为网页动作控制，viewer.ts 为 Cubism Web 渲染器。
本目录是制作记录与主要源码，不是 Cubism Editor 的 cmo3 工程。package-demo.py 保留原工作目录打包方式，需要对应 SDK 与构建产物才能再次运行。完整可播放版本为上一级 index.html。
两个拆层适配脚本基于已安装 live2d-halfbody skill：保留手臂间后发；让手势层位于侧发前。

重新构建请使用 build-whale.py 替代 rigkit.build：修正隐藏腮红层被初始透明度永久关闭的问题，实际透明度仍由 ParamCheek 控制。


本次扩展：prepare-whale.py 采用 MaxRects 将 44 个部件装入 4096 贴图；build-whale.py 为 ParamArmPose 的七个姿态、独立工作手臂 ParamWorkTap 与送食 ParamNibble 生成关键形。工作图层遮挡顺序为躯干 → 桌面键盘 → 左右手臂。姿态切换不插值穿过中间姿势。

actions-v2/ 保存新素材提示词、对位流程、桌面 SVG、动作导出与验证脚本。模型可以根据完整透明图层和绑定配置再生成。所有脚本保留本项目路径，跨目录使用时需调整路径并安装同版本 skill 及 SDK。

吃东西的送食变形最终采用避开领口的局部权重，位移为 8°参考旋转的 25%；领口锚点固定，避免手臂运动拖动衣领。模型仅重采样该姿态的 42 个关键形，其他部分保持不变。
