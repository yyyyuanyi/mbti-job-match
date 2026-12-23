# EdgeOne Pages 云函数（/chat）

`chat.js` 是职业助手聊天 / 反馈接口的免费后端，业务逻辑与 `cloudbase/chat/index.js` 完全一致（专家观点库、行业趋势数据、MBTI 岗位分析、内容安全、反馈提交）。它是腾讯 EdgeOne Pages 的 Node 云函数，免费版：

- 每月 100 万次调用、5 万 GB-s 内存时长
- 单次请求最长 120 秒（默认 30 秒，足够一次 3~15 秒的模型回答）
- 默认部署在腾讯云广州节点
- 使用平台自带域名（`*.edgeone.app`）无需备案

## 为什么不用 CloudBase 了

CloudBase 免费版云函数单次只能运行 **3 秒**，修改超时需要升级到个人版（付费）。智谱正常回答通常需要 3~15 秒，超过 3 秒会被强制中断并返回 504，于是出现“只能问一次 / 稍复杂的问题就联系不上”的现象。智谱 API Key 本身没有问题。

## 部署步骤

1. 把 `github/` 里的所有文件（包含本 `cloud-functions` 目录）上传到 GitHub 仓库根目录。
2. 打开腾讯云 EdgeOne 控制台（搜索 “EdgeOne” 或访问 pages.edgeone.ai），登录后在 **Makers / Pages** 里点 **创建项目 → 导入 Git 仓库**，选择你的仓库和 `main` 分支。
3. 构建配置：框架预设选 **静态网站 / 无框架**，构建命令留空，输出目录填 `.`，Node 版本用默认（20 或 22 均可）。
4. 项目设置 → **环境变量**：添加 `ZHIPU_API_KEY`（值和 CloudBase 里的一样）；如需把用户反馈推到企业微信/钉钉群，可再加 `FEEDBACK_WEBHOOK_URL`。
5. 开始部署，约 1~2 分钟完成，得到项目域名 `https://xxxx.edgeone.app`。
6. 验证：直接打开 `https://xxxx.edgeone.app/chat.html`，在聊天页问一个需要长回答的问题（如“帮我写一份简历”），3~15 秒内应正常回复。
   - 这个域名下页面会自动使用同源的 `/chat` 云函数，不用改代码。
   - 如果还想用 GitHub Pages 的页面作为入口：把 `https://xxxx.edgeone.app/chat` 加到 `js/chat.js` 顶部 `CHAT_ENDPOINTS` 数组的第一项。
7. 以后向 GitHub 推送代码，EdgeOne 会自动重新部署；CloudBase 的 `nbchat` 可以保留不动。

## 本地检查（可选）

```bash
# 在仓库根目录
curl -X POST "https://xxxx.edgeone.app/chat" \
  -H "Content-Type: text/plain;charset=UTF-8" \
  -d '{"mbti":"INFP","model":"GLM-4-Flash-250414","messages":[{"role":"user","content":"你好"}]}'
```

返回 `{"reply":"...","model":"..."}` 即正常。

## 修改说明

`chat.js` 由 `cloudbase/chat/index.js` 生成（去掉本地 HTTP Server 尾部并加上 EdgeOne 的 `onRequest` 适配层）。如果改了 `cloudbase/chat/index.js`，需要同步重新生成这个文件，保证两边一致。
