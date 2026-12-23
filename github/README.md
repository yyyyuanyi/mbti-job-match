# 职场性格测评

纯前端 MBTI 职业匹配工具：填表 → 20 题问卷 → 岗位检索动画 → 职业报告。

- 报告页可导出 Word（.docx）
- 「寻求帮助」进入聊天页，按测出的 MBTI 人格回复
- 桌面端支持隔空手势（MediaPipe HandLandmarker，GPU 加速）
  - 模型文件：`assets/gesture/hand_landmarker.task`（约 7.8 MB，已随仓库上传）
  - 摄像头需要 https 或 localhost 才能授权；直接双击 HTML（file://）时手势可能不可用，其余功能不受影响

聊天功能需要配合 CloudBase 云函数 `chat`，部署说明见仓库外层的 `cloudbase/chat/README.md`。
