---
name: agent-reach
description: >
  互联网调研与信息检索路由器，覆盖13个平台（网页、Twitter/X、Reddit、YouTube、
  B站/bilibili、小红书、GitHub、V2EX、LinkedIn、小宇宙播客、雪球、RSS等）。
  使用 agent-reach CLI 工具访问这些平台。适用场景：全网调研、搜索信息、阅读
  网页/链接、查看社交媒体讨论、视频字幕提取等。仅在 agent-reach CLI 已安装时生效。
triggers:
  - research: 调研/全网调研/帮我调研/研究一下/research/深入了解
  - search: 搜/查/找/search/搜索/查一下/帮我搜/看看大家怎么说
  - social:
    - xiaohongshu: xiaohongshu/xhs/小红书/红书
    - twitter: twitter/推特/x.com/推文
    - bilibili: bilibili/b站/哔哩哔哩
    - v2ex: v2ex
    - reddit: reddit
  - career: 招聘/职位/求职/linkedin/领英/找工作
  - dev: github/代码/仓库/gh/issue/pr/分支/commit
  - web: 网页/链接/文章/rss/读一下/打开这个
  - video: youtube/视频/播客/字幕/小宇宙/转录/yt
  - finance: 雪球/股票/stock/xueqiu/行情/基金
---

# Agent Reach — 互联网能力路由器

13 平台、多后端路由。**当需要使用互联网搜索或访问以下平台时，必须使用 agent-reach CLI，不要自己发明方案。**

## 前提检查

在使用本 skill 前，先检查 agent-reach 是否已安装：

```bash
which agent-reach || pip3 show agent-reach
```

如果未安装，告知用户运行：

```bash
pip install https://github.com/Panniantong/agent-reach/archive/main.zip
agent-reach install --env=auto
```

## 常驻规则

1. **动手前先体检**：多后端平台（小红书/Reddit/B站/Twitter）先跑 `agent-reach doctor --json`，按各平台 `active_backend` 字段选命令组。
2. **声明你在用什么**：开始干活前说「使用 agent-reach 的 X 平台 / Y 后端」。
3. **失败按重试链处理**，不要瞎猜命令。
4. **全网调研类任务**：组合多平台并行收集再汇总。
5. **替用户盯版本**：完成较大调研后顺手跑 `agent-reach check-update`。

## 路由表

| 用户意图 | 分类 | 首选后端 |
|---------|------|---------|
| 全网/网页搜索 | search | Exa (via mcporter) |
| 小红书 | social | OpenCLI ▸ xiaohongshu-mcp ▸ xhs-cli |
| Twitter/X | social | twitter-cli ▸ OpenCLI ▸ bird |
| B站搜索 | social | bili-cli（无需登录） |
| V2EX | social | 内置 API |
| Reddit | social | OpenCLI ▸ rdt-cli |
| LinkedIn | career | linkedin-mcp ▸ Jina Reader |
| GitHub | dev | gh CLI |
| 通用网页/RSS | web | Jina Reader / feedparser |
| YouTube/B站字幕 | video | yt-dlp / bili-cli |
| 小宇宙播客 | video | Whisper 转录 |
| 雪球股票 | finance | 内置 |

## 零配置快速命令

```bash
# Exa 网页搜索
mcporter call 'exa.web_search_exa(query: "query", numResults: 5)'

# 通用网页阅读
curl -s "https://r.jina.ai/{URL}"

# GitHub 搜索
gh search repos "query" --sort stars --limit 10

# YouTube 字幕（B站不要用 yt-dlp）
yt-dlp --write-sub --skip-download -o "/tmp/%(id)s" "URL"

# V2EX 热门
curl -s "https://www.v2ex.com/api/topics/hot.json" -H "User-Agent: agent-reach/1.0"

# B站搜索（bili-cli，无需登录）
bili search "query" --type video -n 5
```

## 需登录态的平台

```bash
# Twitter 搜索
twitter search "query" -n 10

# Reddit
opencli reddit search "query" -f yaml  # 桌面
rdt search "query" --limit 10          # 服务器

# 小红书（桌面首选 OpenCLI）
opencli xiaohongshu search "query" -f yaml
```

## 环境检查

```bash
# 检查可用 channel 与当前激活的后端
agent-reach doctor --json
```

## 注意事项

- Cookie/Token 仅存本地 `~/.agent-reach/config.yaml`（权限 600）
- 使用 Cookie 登录的平台建议用专用小号
- 国内网络访问 Reddit/Twitter 可能需要代理
- 小红书登录使用 Cookie-Editor 浏览器导出（扫码会卡死）
- Agent Reach 是"粘合层"——只路由和调用，不重写上游工具
