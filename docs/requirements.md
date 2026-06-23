# 青春档案馆需求文档

> 仓库名称：`youth-memory`  
> 项目名称：青春档案馆  
> 文档版本：v1.1  
> 文档状态：技术栈确认版 / MVP 需求文档  
> 最高优先级：蹭饭地图  
> 开发环境：WSL Ubuntu 24.04  
> 部署方式：Docker 容器化部署  
> 编写日期：2026-06-22

---

## 1. 项目概述

### 1.1 项目定位

青春档案馆是一个面向大学毕业同学的轻量级纪念与联系平台，用于保存大学期间的照片、文字、留言、同学信息，并帮助毕业后的同学继续保持联系。

项目不定位为复杂社交平台，而是一个 **私密、温暖、低维护成本的毕业回忆与同学联系平台**。

其中，**蹭饭地图** 是本项目最高优先级功能，是区别于普通同学录、相册或回忆墙的核心特色模块。

### 1.2 项目愿景

> 把大学存档，把未来连起来。

### 1.3 项目目标

本项目希望解决以下问题：

1. 毕业后大学回忆分散在相册、群聊、朋友圈中，难以长期保存。
2. 同学毕业后分布在不同城市，联系方式和近况容易丢失。
3. 去某个城市工作、旅游、出差时，不知道当地是否有同学可以约饭、见面或求助。
4. 班级或年级缺少一个长期可访问、可维护的纪念空间。
5. 传统同学录只有静态信息，缺少“未来联系”的实际场景。

---

## 2. 技术栈约束

### 2.1 已确定技术栈

| 层级 | 技术选型 | 说明 |
|---|---|---|
| 前端 | uni-app + Vue 3 + TypeScript | 同时考虑 H5 与后续小程序版本 |
| 后端 | Spring Boot | 提供 REST API、鉴权、业务逻辑 |
| 数据库 | PostgreSQL | 存储用户、蹭饭地图、回忆墙等结构化数据 |
| 图片存储 | MinIO `RELEASE.2025-04-22T22-12-26Z` | 私有化对象存储，保存头像、回忆图片等 |
| 地图服务 | 高德地图 API | 提供地图展示、城市定位、地理编码能力 |
| 部署 | Docker / Docker Compose | 容器化部署前端、后端、数据库、MinIO 等服务 |
| 开发环境 | WSL Ubuntu 24.04 | 本地主要开发环境 |

### 2.2 技术选型原则

1. **前端优先兼容小程序**：前端使用 uni-app，避免后续从普通 Web 项目迁移到小程序时产生大量重构。
2. **后端保持清晰分层**：Spring Boot 项目采用 Controller、Service、Repository、Entity、DTO 分层。
3. **数据存储结构化**：核心业务数据统一存储在 PostgreSQL。
4. **图片与文件独立存储**：图片不直接存入数据库，统一上传到 MinIO，数据库只保存对象路径或访问 URL。
5. **地图只做城市级展示**：不采集实时定位，不展示精确住址。
6. **容器化优先**：所有核心服务应支持通过 Docker Compose 在本地和服务器快速启动。
7. **蹭饭地图优先实现**：项目开发顺序应优先保障蹭饭地图闭环，而不是先做复杂回忆墙或装饰性页面。

---

## 3. 用户角色

### 3.1 游客

游客指未登录或未通过审核的访问者。

权限：

- 可访问公开首页。
- 可查看项目介绍。
- 可进入登录 / 注册页。
- 不可查看同学录。
- 不可查看蹭饭地图详情。
- 不可查看联系方式。
- 不可发布回忆内容。

### 3.2 待审核用户

待审核用户指已注册但尚未被管理员确认身份的用户。

权限：

- 可登录。
- 可查看“等待审核”提示。
- 可编辑基础注册信息。
- 不可查看同学录。
- 不可查看蹭饭地图详情。
- 不可发布回忆内容。

### 3.3 已验证用户

已验证用户指通过管理员审核的真实同学。

权限：

- 可查看同学录。
- 可查看蹭饭地图。
- 可加入或退出蹭饭地图。
- 可编辑自己的个人资料。
- 可发布、删除自己的回忆内容。
- 可查看其他同学公开的联系方式。
- 可按城市、状态、标签筛选同学。

### 3.4 管理员

管理员通常由项目发起人、班长、团支书或维护者担任。

权限：

- 审核用户。
- 禁用用户。
- 管理回忆墙内容。
- 管理蹭饭地图异常数据。
- 管理首页配置。
- 管理标签配置。
- 查看基础系统数据统计。

管理员不应拥有以下能力：

- 查看用户密码明文。
- 强制公开用户联系方式。
- 强制公开用户所在城市。
- 获取用户实时位置。
- 导出敏感信息并对外传播。

---

## 4. 功能优先级

### 4.1 优先级定义

| 优先级 | 含义 |
|---|---|
| P0-Core | 项目核心功能，必须优先完成 |
| P0 | MVP 必须功能 |
| P1 | 第一版建议完成 |
| P2 | 后续增强功能 |
| P3 | 暂缓或不建议第一版实现 |

### 4.2 功能优先级总表

| 优先级 | 模块 | 说明 |
|---|---|---|
| P0-Core | 蹭饭地图 | 项目最高优先级，必须优先完成完整闭环 |
| P0 | 登录 / 注册 / 审核 | 保证同学身份可信 |
| P0 | 个人中心 | 支撑蹭饭地图和同学录资料维护 |
| P0 | 同学录 | 展示同学基础信息 |
| P0 | 图片上传基础能力 | 头像、回忆墙图片上传到 MinIO |
| P0 | 管理后台基础能力 | 用户审核、内容管理 |
| P1 | 回忆墙 | 保存文字、图片回忆 |
| P1 | 首页 | 项目介绍与入口 |
| P1 | 时间线 | 展示大学重要节点 |
| P2 | 相册页 | 按活动分类展示图片 |
| P2 | 城市聚会公告 | 简单发布城市聚餐信息 |
| P3 | 私信系统 | 复杂度高，暂不实现 |
| P3 | 实时聊天 | 使用微信等外部工具替代 |
| P3 | 精确定位 | 隐私风险高，禁止实现 |

---

## 5. 核心业务模块

# 5.1 蹭饭地图

## 5.1.1 模块定位

蹭饭地图是青春档案馆的最高优先级功能，用于展示毕业后同学所在城市和约饭意愿，帮助同学在未来旅行、工作、出差、升学时重新建立线下联系。

它不是实时定位系统，也不是陌生人社交系统，而是 **基于同学关系的城市级联系地图**。

## 5.1.2 业务目标

蹭饭地图需要解决：

1. 某个城市有哪些同学？
2. 哪些同学愿意被联系？
3. 对方适合约饭、喝咖啡、带逛还是临时求助？
4. 如何在不泄露精确位置的前提下建立联系？
5. 用户如何随时加入或退出地图？

## 5.1.3 基本原则

蹭饭地图必须遵守：

1. 用户默认不加入地图。
2. 用户必须主动开启地图展示。
3. 只展示城市级位置，不展示精确位置。
4. 不使用实时定位。
5. 不展示家庭住址、公司地址、宿舍地址。
6. 联系方式仅对已验证用户展示。
7. 用户可以随时关闭地图展示。
8. 管理员不得强制公开用户位置。
9. 地图数据必须过滤待审核、禁用、关闭展示的用户。

## 5.1.4 地图展示方式

地图使用 **高德地图 API**。

地图基础展示要求：

- 显示中国地图或世界地图，优先支持中国城市。
- 按城市展示标记点。
- 同一城市多个同学聚合为一个城市标记。
- 标记点显示城市名称和人数。
- 点击城市标记后，展示该城市同学列表。
- 点击同学卡片后，展示该同学蹭饭详情。

## 5.1.5 城市标记信息

城市标记应包含：

| 字段 | 说明 |
|---|---|
| city | 城市名称 |
| longitude | 城市中心经度 |
| latitude | 城市中心纬度 |
| count | 当前城市可见同学数 |
| availableCount | 当前城市可约饭同学数 |
| coffeeCount | 当前城市可喝咖啡同学数 |

## 5.1.6 同学蹭饭卡片

点击城市后，显示该城市同学卡片。

卡片字段：

| 字段 | 是否必填 | 说明 |
|---|---:|---|
| 头像 | 否 | 用户头像 |
| 昵称 | 是 | 优先展示昵称 |
| 真实姓名 | 可选 | 根据用户隐私设置决定 |
| 当前城市 | 是 | 用户选择的城市 |
| 蹭饭状态 | 是 | 欢迎蹭饭、可以约饭等 |
| 可约类型 | 否 | 咖啡、火锅、城市逛逛等 |
| 蹭饭留言 | 否 | 用户自定义留言 |
| 更新时间 | 是 | 说明资料新鲜度 |
| 联系方式 | 可选 | 仅已验证用户可见，且用户允许展示时展示 |

## 5.1.7 蹭饭状态枚举

系统提供固定状态，避免复杂自定义逻辑。

| 状态值 | 展示文案 | 含义 |
|---|---|---|
| WELCOME_MEAL | 欢迎蹭饭 | 可以主动联系我 |
| AVAILABLE_MEAL | 可以约饭 | 有空可以一起吃饭 |
| COFFEE_ONLY | 只喝咖啡 | 时间有限，可以短暂见面 |
| PASSING_CONTACT | 路过可联系 | 不保证有空，但可以问问 |
| DO_NOT_DISTURB | 暂不打扰 | 不在地图中展示或不开放联系 |

说明：

- `DO_NOT_DISTURB` 状态下，默认不在地图上展示该用户。
- 如果用户只是想保留资料但不展示地图，应将 `visible` 设置为 `false`。

## 5.1.8 可约类型标签

用户可以选择多个标签：

| 标签值 | 展示文案 |
|---|---|
| COFFEE | 咖啡 |
| MILK_TEA | 奶茶 |
| HOT_POT | 火锅 |
| BBQ | 烧烤 |
| CANTEEN_MEMORY | 食堂怀旧局 |
| CITY_WALK | 城市逛逛 |
| WEEKEND_MEAL | 周末饭局 |
| TEMP_HELP | 临时求助 |
| OTHER | 其他 |

## 5.1.9 加入蹭饭地图流程

1. 用户登录。
2. 系统确认用户状态为已验证。
3. 用户进入个人中心。
4. 用户点击“加入蹭饭地图”。
5. 用户选择当前城市。
6. 系统通过高德地图 API 获取城市中心经纬度，或使用预置城市经纬度。
7. 用户选择蹭饭状态。
8. 用户选择可约类型标签。
9. 用户填写蹭饭留言。
10. 用户确认隐私说明。
11. 系统保存数据。
12. 地图中展示该用户所在城市标记。

## 5.1.10 退出蹭饭地图流程

1. 用户进入个人中心。
2. 关闭“在蹭饭地图中展示我”。
3. 系统将 `visible` 设置为 `false`。
4. 地图接口不再返回该用户。
5. 前端刷新后不再展示该用户。

## 5.1.11 蹭饭地图筛选

MVP 阶段支持：

- 按城市筛选。
- 按蹭饭状态筛选。
- 按可约类型筛选。
- 按姓名 / 昵称搜索。

后续可扩展：

- 按省份筛选。
- 按当前状态筛选，例如工作、读研、留学。
- 按更新时间筛选。
- 只看最近 6 个月更新过资料的同学。

## 5.1.12 地图隐私提示文案

用户首次加入地图时必须看到以下提示：

> 加入蹭饭地图后，同学们可以看到你所在的城市和约饭状态。  
> 系统不会获取你的实时定位，也不会展示你的精确地址。  
> 你可以随时关闭地图展示。

用户必须勾选：

```text
我已了解并同意仅展示城市级位置信息。
```

## 5.1.13 异常情况处理

| 情况 | 处理方式 |
|---|---|
| 用户未通过审核 | 不允许加入地图 |
| 用户未填写城市 | 提示必须选择城市 |
| 城市无法解析经纬度 | 提示重新选择标准城市 |
| 用户关闭地图展示 | 地图接口不返回该用户 |
| 用户账号被禁用 | 地图接口不返回该用户 |
| 用户联系方式未公开 | 卡片中不展示联系方式 |
| 高德地图 API 调用失败 | 使用数据库已保存经纬度或展示城市列表兜底 |
| 同一城市用户过多 | 城市聚合展示，不逐个打点 |

## 5.1.14 接口需求

### 获取蹭饭地图城市聚合数据

```http
GET /api/food-map/cities
```

查询参数：

| 参数 | 必填 | 说明 |
|---|---:|---|
| city | 否 | 城市名称 |
| foodStatus | 否 | 蹭饭状态 |
| tag | 否 | 可约类型 |
| keyword | 否 | 姓名或昵称 |

返回示例：

```json
{
  "success": true,
  "data": [
    {
      "city": "杭州",
      "longitude": 120.1551,
      "latitude": 30.2741,
      "count": 3,
      "availableCount": 2,
      "coffeeCount": 1
    }
  ]
}
```

### 获取某城市同学列表

```http
GET /api/food-map/cities/{city}/users
```

返回示例：

```json
{
  "success": true,
  "data": [
    {
      "userId": "u001",
      "nickname": "三三",
      "avatarUrl": "https://example.com/avatar.jpg",
      "city": "杭州",
      "foodStatus": "WELCOME_MEAL",
      "foodStatusText": "欢迎蹭饭",
      "foodTags": ["COFFEE", "HOT_POT"],
      "foodTagTexts": ["咖啡", "火锅"],
      "message": "来杭州提前说，我带你吃好吃的。",
      "updatedAt": "2026-06-22T12:00:00"
    }
  ]
}
```

### 获取我的蹭饭地图资料

```http
GET /api/food-map/me
```

### 更新我的蹭饭地图资料

```http
PUT /api/food-map/me
```

请求示例：

```json
{
  "city": "杭州",
  "foodStatus": "WELCOME_MEAL",
  "foodTags": ["COFFEE", "HOT_POT"],
  "message": "来杭州提前说，我带你吃好吃的。",
  "visible": true
}
```

### 开启或关闭我的蹭饭地图展示

```http
PUT /api/food-map/me/visibility
```

请求示例：

```json
{
  "visible": false
}
```

## 5.1.15 蹭饭地图验收标准

蹭饭地图达到 MVP 交付标准时，应满足：

1. 用户默认不出现在蹭饭地图中。
2. 用户必须主动开启地图展示。
3. 用户可以填写城市、蹭饭状态、标签和留言。
4. 系统只展示城市级位置。
5. 地图中同一城市多个用户应聚合展示。
6. 点击城市标记后可以查看该城市同学列表。
7. 用户关闭展示后，地图接口不再返回该用户。
8. 待审核用户、禁用用户不能出现在地图中。
9. 未登录用户无法查看地图详情。
10. 联系方式仅对已验证用户展示。
11. 高德地图不可用时，系统应至少提供城市列表兜底展示。
12. 管理员可以隐藏异常地图资料，但不能强制公开用户位置。

---

# 5.2 登录、注册与审核

## 5.2.1 功能目标

保证网站主要内容只对真实同学开放。

## 5.2.2 注册方式

MVP 推荐：

```text
邀请码注册 + 邮箱/密码登录 + 管理员审核
```

## 5.2.3 注册字段

| 字段 | 必填 | 说明 |
|---|---:|---|
| realName | 是 | 真实姓名，审核用 |
| nickname | 否 | 展示昵称 |
| email | 是 | 登录邮箱 |
| password | 是 | 登录密码 |
| inviteCode | 是 | 邀请码 |
| className | 否 | 班级 |
| major | 否 | 专业 |

## 5.2.4 用户状态

| 状态值 | 展示文案 | 说明 |
|---|---|---|
| PENDING | 待审核 | 已注册，等待管理员确认 |
| ACTIVE | 正常 | 可访问网站主要功能 |
| DISABLED | 已禁用 | 不可访问受保护内容 |

## 5.2.5 鉴权要求

后端采用 Spring Security + JWT。

基本要求：

- 登录成功后返回访问令牌。
- 前端请求受保护接口时携带令牌。
- 后端校验用户状态。
- 待审核和禁用用户不得访问核心业务接口。
- 管理后台接口必须校验管理员角色。

---

# 5.3 个人中心

## 5.3.1 页面目标

个人中心用于维护用户基础资料、联系方式、隐私设置和蹭饭地图状态。

## 5.3.2 可编辑字段

| 字段 | 说明 |
|---|---|
| 头像 | 上传到 MinIO |
| 昵称 | 对外展示名称 |
| 当前城市 | 同学录与蹭饭地图使用 |
| 当前状态 | 工作、读研、考公、留学、创业等 |
| 一句话介绍 | 简短介绍 |
| 邮箱 | 登录账号，不建议频繁修改 |
| 微信号 | 可选联系方式 |
| 是否展示邮箱 | 隐私开关 |
| 是否展示微信 | 隐私开关 |
| 是否展示真实姓名 | 隐私开关 |
| 是否展示同学录资料 | 隐私开关 |
| 是否加入蹭饭地图 | 蹭饭地图开关 |
| 蹭饭状态 | 蹭饭地图字段 |
| 蹭饭标签 | 蹭饭地图字段 |
| 蹭饭留言 | 蹭饭地图字段 |

## 5.3.3 验收标准

1. 用户可以修改自己的基础资料。
2. 用户可以上传头像。
3. 头像文件存储在 MinIO。
4. 用户可以控制联系方式是否展示。
5. 用户可以加入或退出蹭饭地图。
6. 用户不能修改其他人的资料。

---

# 5.4 同学录

## 5.4.1 页面目标

同学录用于展示同学基础信息，方便毕业后联系和了解彼此近况。

## 5.4.2 展示字段

| 字段 | 说明 |
|---|---|
| 头像 | 用户上传或默认头像 |
| 昵称 | 优先展示 |
| 真实姓名 | 用户允许时展示 |
| 当前城市 | 城市级信息 |
| 当前状态 | 工作、读研、考公等 |
| 专业 / 班级 | 可选 |
| 一句话介绍 | 用户自定义 |
| 是否加入蹭饭地图 | 标签展示 |
| 联系方式 | 根据隐私设置展示 |

## 5.4.3 搜索与筛选

MVP 支持：

- 按姓名搜索。
- 按昵称搜索。
- 按城市筛选。
- 按当前状态筛选。
- 只看已加入蹭饭地图的同学。

## 5.4.4 验收标准

1. 已验证用户可以查看同学录。
2. 未登录用户不可查看同学录。
3. 待审核用户不可查看同学录。
4. 用户隐私设置应影响联系方式展示。
5. 已禁用用户不应出现在同学录中。

---

# 5.5 回忆墙

## 5.5.1 页面目标

回忆墙用于保存大学期间的文字、照片、毕业留言和重要记忆。

## 5.5.2 发布内容

MVP 阶段支持：

| 类型 | 是否支持 |
|---|---:|
| 文字 | 是 |
| 单张图片 | 是 |
| 多图 | 可选 |
| 视频 | 暂不支持 |
| 评论 | 暂不支持 |
| 点赞 | 可选 |

## 5.5.3 内容标签

建议预设：

- 军训
- 课堂
- 宿舍
- 社团
- 聚餐
- 比赛
- 实习
- 毕业照
- 毕业典礼
- 其他

## 5.5.4 验收标准

1. 已验证用户可以发布文字回忆。
2. 已验证用户可以上传一张图片。
3. 图片存储在 MinIO。
4. 用户可以删除自己的回忆。
5. 管理员可以隐藏或删除不合适内容。
6. 未验证用户不能发布内容。

---

# 5.6 首页

## 5.6.1 页面目标

首页用于介绍青春档案馆的用途，营造毕业纪念氛围，并引导用户登录或加入。

## 5.6.2 页面内容

首页包含：

- 网站名称：青春档案馆。
- Slogan：把大学存档，把未来连起来。
- 毕业学校、学院、专业、班级或年级信息。
- 毕业合照或校园背景图。
- 项目介绍。
- 登录按钮。
- 申请加入按钮。
- 进入蹭饭地图按钮。

由于蹭饭地图为最高优先级，首页主入口应优先引导用户进入蹭饭地图。

---

# 5.7 管理后台

## 5.7.1 页面目标

管理后台用于保证成员可信、内容安全和数据可维护。

## 5.7.2 MVP 后台功能

| 功能 | 说明 |
|---|---|
| 用户审核 | 通过或拒绝新用户 |
| 用户禁用 | 禁止异常用户访问 |
| 回忆墙管理 | 删除或隐藏不合适内容 |
| 蹭饭地图管理 | 隐藏异常地图资料 |
| 首页配置 | 修改首页文案、背景图 |
| 标签管理 | 维护回忆标签和蹭饭标签 |
| 文件查看 | 查看 MinIO 中已上传文件的业务关联信息 |

## 5.7.3 验收标准

1. 管理员可以审核用户。
2. 管理员可以禁用用户。
3. 管理员可以删除不合适回忆内容。
4. 管理员可以隐藏异常蹭饭地图资料。
5. 普通用户不能访问管理后台。

---

## 6. 数据模型设计

# 6.1 users 用户表

| 字段名 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| id | uuid | 是 | 用户唯一 ID |
| real_name | varchar(64) | 是 | 真实姓名，审核用 |
| nickname | varchar(64) | 否 | 展示昵称 |
| avatar_url | text | 否 | 头像访问 URL |
| avatar_object_key | text | 否 | MinIO 对象 Key |
| email | varchar(128) | 是 | 登录邮箱 |
| password_hash | text | 是 | 密码哈希 |
| class_name | varchar(64) | 否 | 班级 |
| major | varchar(128) | 否 | 专业 |
| city | varchar(64) | 否 | 当前城市 |
| current_status | varchar(32) | 否 | 当前状态 |
| bio | varchar(255) | 否 | 一句话介绍 |
| wechat | varchar(128) | 否 | 微信号 |
| show_real_name | boolean | 是 | 是否展示真实姓名 |
| show_email | boolean | 是 | 是否展示邮箱 |
| show_wechat | boolean | 是 | 是否展示微信 |
| show_profile | boolean | 是 | 是否展示同学录资料 |
| role | varchar(32) | 是 | USER / ADMIN |
| account_status | varchar(32) | 是 | PENDING / ACTIVE / DISABLED |
| created_at | timestamptz | 是 | 创建时间 |
| updated_at | timestamptz | 是 | 更新时间 |

建议索引：

```sql
create unique index uk_users_email on users(email);
create index idx_users_city on users(city);
create index idx_users_account_status on users(account_status);
```

---

# 6.2 food_map_profiles 蹭饭地图资料表

| 字段名 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| id | uuid | 是 | 记录 ID |
| user_id | uuid | 是 | 关联用户 |
| city | varchar(64) | 是 | 城市名称 |
| province | varchar(64) | 否 | 省份 |
| country | varchar(64) | 否 | 国家 |
| longitude | numeric(10,6) | 否 | 城市中心经度 |
| latitude | numeric(10,6) | 否 | 城市中心纬度 |
| food_status | varchar(32) | 是 | 蹭饭状态 |
| food_tags | text[] | 否 | 可约类型标签 |
| message | varchar(255) | 否 | 蹭饭留言 |
| visible | boolean | 是 | 是否在地图展示 |
| privacy_confirmed | boolean | 是 | 是否确认隐私提示 |
| last_active_at | timestamptz | 否 | 最近更新资料时间 |
| created_at | timestamptz | 是 | 创建时间 |
| updated_at | timestamptz | 是 | 更新时间 |

建议索引：

```sql
create unique index uk_food_map_user_id on food_map_profiles(user_id);
create index idx_food_map_city on food_map_profiles(city);
create index idx_food_map_visible on food_map_profiles(visible);
create index idx_food_map_status on food_map_profiles(food_status);
```

---

# 6.3 memories 回忆墙表

| 字段名 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| id | uuid | 是 | 回忆 ID |
| user_id | uuid | 是 | 发布用户 |
| content | text | 是 | 正文 |
| image_url | text | 否 | 图片访问 URL |
| image_object_key | text | 否 | MinIO 对象 Key |
| tags | text[] | 否 | 标签 |
| status | varchar(32) | 是 | NORMAL / HIDDEN / DELETED |
| created_at | timestamptz | 是 | 创建时间 |
| updated_at | timestamptz | 是 | 更新时间 |

建议索引：

```sql
create index idx_memories_user_id on memories(user_id);
create index idx_memories_status on memories(status);
create index idx_memories_created_at on memories(created_at desc);
```

---

# 6.4 files 文件资源表

用于记录上传到 MinIO 的文件元数据，便于后续管理和清理。

| 字段名 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| id | uuid | 是 | 文件 ID |
| uploader_id | uuid | 是 | 上传用户 |
| bucket_name | varchar(64) | 是 | MinIO Bucket 名称 |
| object_key | text | 是 | 对象 Key |
| original_filename | varchar(255) | 否 | 原始文件名 |
| content_type | varchar(128) | 否 | MIME 类型 |
| size_bytes | bigint | 是 | 文件大小 |
| biz_type | varchar(64) | 是 | AVATAR / MEMORY_IMAGE / SITE_IMAGE |
| biz_id | uuid | 否 | 关联业务 ID |
| public_url | text | 否 | 可访问 URL |
| created_at | timestamptz | 是 | 创建时间 |

建议索引：

```sql
create index idx_files_uploader_id on files(uploader_id);
create index idx_files_biz on files(biz_type, biz_id);
create unique index uk_files_object_key on files(bucket_name, object_key);
```

---

# 6.5 site_configs 系统配置表

| 字段名 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| id | uuid | 是 | 配置 ID |
| site_name | varchar(64) | 是 | 网站名称 |
| slogan | varchar(128) | 否 | 网站标语 |
| school_name | varchar(128) | 否 | 学校名称 |
| college_name | varchar(128) | 否 | 学院名称 |
| graduation_year | varchar(16) | 否 | 毕业年份 |
| hero_image_url | text | 否 | 首页背景图 |
| hero_image_object_key | text | 否 | MinIO 对象 Key |
| introduction | text | 否 | 网站介绍 |
| updated_at | timestamptz | 是 | 更新时间 |

---

## 7. MinIO 图片存储需求

### 7.1 MinIO 版本

```text
RELEASE.2025-04-22T22-12-26Z
```

### 7.2 Bucket 规划

建议使用以下 Bucket：

| Bucket | 用途 | 访问策略 |
|---|---|---|
| youth-memory-avatar | 用户头像 | 可公开读或签名读 |
| youth-memory-memories | 回忆墙图片 | 可公开读或签名读 |
| youth-memory-site | 首页背景图等站点资源 | 可公开读 |
| youth-memory-temp | 临时上传文件 | 私有 |

### 7.3 上传规则

1. 所有图片通过后端接口上传，不建议前端直接持有 MinIO 管理密钥。
2. 后端校验用户身份。
3. 后端校验文件类型、大小和业务场景。
4. 后端上传文件到 MinIO。
5. 后端将文件元数据写入 PostgreSQL。
6. 后端返回可访问 URL 或对象 Key。

### 7.4 文件限制

MVP 建议：

| 文件类型 | 限制 |
|---|---|
| 头像 | jpg / jpeg / png / webp，最大 2MB |
| 回忆墙图片 | jpg / jpeg / png / webp，最大 10MB |
| 首页背景图 | jpg / jpeg / png / webp，最大 10MB |
| 视频 | 暂不支持 |

### 7.5 对象 Key 命名规范

```text
avatars/{userId}/{timestamp}-{random}.{ext}
memories/{userId}/{memoryId}/{timestamp}-{random}.{ext}
site/{type}/{timestamp}-{random}.{ext}
temp/{userId}/{timestamp}-{random}.{ext}
```

### 7.6 图片访问策略

MVP 可采用公开读策略以降低复杂度，但需要注意：

- 不上传敏感图片。
- 不在 URL 中包含真实姓名、手机号、邮箱等信息。
- 对象 Key 使用随机字符串。
- 删除业务数据时应考虑是否同步删除 MinIO 文件。

如果后续隐私要求更高，可改为：

```text
私有 Bucket + 后端生成临时访问链接
```

---

## 8. 高德地图 API 需求

### 8.1 使用范围

高德地图 API 主要用于：

1. 前端地图展示。
2. 城市搜索。
3. 城市经纬度解析。
4. 地图标记点展示。
5. 城市级聚合。

### 8.2 地图数据原则

1. 不使用实时定位。
2. 不保存用户精确位置。
3. 只保存用户主动选择的城市。
4. 经纬度使用城市中心点。
5. 高德 API Key 不应直接泄露高权限服务密钥。

### 8.3 城市经纬度获取方式

优先方案：

```text
前端选择城市 → 后端调用高德地理编码 API → 保存城市中心经纬度
```

备选方案：

```text
维护一份常用城市经纬度表 → 用户选择城市 → 直接读取本地经纬度
```

MVP 推荐：

```text
常用城市经纬度表 + 高德 API 兜底
```

这样可以减少外部 API 依赖，提高稳定性。

---

## 9. 后端 API 需求

# 9.1 通用响应格式

```json
{
  "success": true,
  "code": "OK",
  "message": "操作成功",
  "data": {}
}
```

错误响应示例：

```json
{
  "success": false,
  "code": "UNAUTHORIZED",
  "message": "请先登录",
  "data": null
}
```

# 9.2 认证接口

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | /api/auth/register | 注册 |
| POST | /api/auth/login | 登录 |
| POST | /api/auth/logout | 退出 |
| GET | /api/auth/me | 获取当前用户 |

# 9.3 用户接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | /api/users | 获取同学录 |
| GET | /api/users/{id} | 获取用户详情 |
| GET | /api/users/me | 获取我的资料 |
| PUT | /api/users/me | 更新我的资料 |
| POST | /api/users/me/avatar | 上传头像 |

# 9.4 蹭饭地图接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | /api/food-map/cities | 获取地图城市聚合数据 |
| GET | /api/food-map/cities/{city}/users | 获取城市同学列表 |
| GET | /api/food-map/me | 获取我的蹭饭地图资料 |
| PUT | /api/food-map/me | 更新我的蹭饭地图资料 |
| PUT | /api/food-map/me/visibility | 开启或关闭地图展示 |
| GET | /api/food-map/options | 获取状态和标签选项 |

# 9.5 回忆墙接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | /api/memories | 获取回忆列表 |
| POST | /api/memories | 发布回忆 |
| DELETE | /api/memories/{id} | 删除自己的回忆 |
| POST | /api/memories/upload | 上传回忆图片 |

# 9.6 管理后台接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | /api/admin/users | 获取用户列表 |
| PUT | /api/admin/users/{id}/approve | 审核通过 |
| PUT | /api/admin/users/{id}/reject | 拒绝审核 |
| PUT | /api/admin/users/{id}/disable | 禁用用户 |
| PUT | /api/admin/users/{id}/enable | 启用用户 |
| GET | /api/admin/memories | 获取回忆内容列表 |
| PUT | /api/admin/memories/{id}/hide | 隐藏回忆 |
| DELETE | /api/admin/memories/{id} | 删除回忆 |
| GET | /api/admin/food-map | 查看地图资料 |
| PUT | /api/admin/food-map/{id}/hide | 隐藏异常地图资料 |

---

## 10. 前端页面需求

### 10.1 页面列表

| 页面 | 路径建议 | 优先级 |
|---|---|---|
| 首页 | /pages/index/index | P1 |
| 登录页 | /pages/auth/login | P0 |
| 注册页 | /pages/auth/register | P0 |
| 蹭饭地图 | /pages/food-map/index | P0-Core |
| 城市同学列表 | /pages/food-map/city | P0-Core |
| 我的蹭饭资料 | /pages/food-map/profile | P0-Core |
| 同学录 | /pages/classmates/index | P0 |
| 用户详情 | /pages/classmates/detail | P1 |
| 个人中心 | /pages/profile/index | P0 |
| 编辑资料 | /pages/profile/edit | P0 |
| 回忆墙 | /pages/memories/index | P1 |
| 发布回忆 | /pages/memories/create | P1 |
| 管理后台入口 | /pages/admin/index | P0 |
| 用户审核 | /pages/admin/users | P0 |
| 内容管理 | /pages/admin/memories | P1 |

### 10.2 TabBar 建议

由于蹭饭地图优先级最高，建议底部 TabBar：

| 顺序 | 名称 | 页面 |
|---:|---|---|
| 1 | 蹭饭地图 | /pages/food-map/index |
| 2 | 同学录 | /pages/classmates/index |
| 3 | 回忆墙 | /pages/memories/index |
| 4 | 我的 | /pages/profile/index |

### 10.3 蹭饭地图页面布局

页面结构：

```text
顶部搜索栏
状态筛选栏
地图区域
城市标记点
底部城市同学抽屉 / 弹层
加入地图悬浮按钮
```

### 10.4 小程序适配要求

1. 避免直接使用浏览器专属 API，如 `window`、`document`。
2. 地图组件优先使用 uni-app / 小程序兼容方案。
3. 图片上传使用 `uni.uploadFile` 封装。
4. 网络请求统一封装，自动携带 token。
5. 页面样式需适配手机端。
6. 对 H5 和小程序差异使用条件编译隔离。

---

## 11. Docker 容器化部署需求

### 11.1 服务组成

Docker Compose 至少包含：

| 服务 | 说明 |
|---|---|
| frontend | uni-app H5 构建产物，由 Nginx 提供访问 |
| backend | Spring Boot 应用 |
| postgres | PostgreSQL 数据库 |
| minio | MinIO 对象存储 |
| nginx | 反向代理，可与 frontend 合并 |
| pgadmin | 可选，PostgreSQL 管理工具 |
| minio-console | MinIO 控制台，通常由 MinIO 服务提供 |

### 11.2 端口规划

本地开发建议：

| 服务 | 端口 |
|---|---:|
| 前端开发服务 | 5173 |
| 后端 API | 8080 |
| PostgreSQL | 5432 |
| MinIO API | 9000 |
| MinIO Console | 9001 |
| Nginx | 80 / 443 |
| pgAdmin | 5050 |

### 11.3 环境变量

后端环境变量建议：

```env
SPRING_PROFILES_ACTIVE=dev

POSTGRES_HOST=postgres
POSTGRES_PORT=5432
POSTGRES_DB=youth_memory
POSTGRES_USER=youth_memory
POSTGRES_PASSWORD=change_me

MINIO_ENDPOINT=http://minio:9000
MINIO_ACCESS_KEY=change_me
MINIO_SECRET_KEY=change_me
MINIO_BUCKET_AVATAR=youth-memory-avatar
MINIO_BUCKET_MEMORIES=youth-memory-memories
MINIO_BUCKET_SITE=youth-memory-site

AMAP_WEB_KEY=change_me
AMAP_WEB_SERVICE_KEY=change_me

JWT_SECRET=change_me
JWT_EXPIRE_SECONDS=604800
```

前端环境变量建议：

```env
VITE_API_BASE_URL=http://localhost:8080/api
VITE_AMAP_WEB_KEY=change_me
```

### 11.4 Docker Compose 验收标准

1. 在 WSL Ubuntu 24.04 中执行 `docker compose up -d` 可以启动后端、数据库、MinIO。
2. Spring Boot 可以连接 PostgreSQL。
3. Spring Boot 可以连接 MinIO。
4. MinIO 控制台可以访问。
5. 后端启动时可自动创建或检查必要 Bucket。
6. 前端可通过配置访问后端 API。
7. 数据库数据和 MinIO 数据使用 volume 持久化。

---

## 12. 仓库整体结构建议

仓库名：

```text
youth-memory
```

推荐采用前后端同仓库 Monorepo 结构，方便统一 Docker Compose 管理。

```text
youth-memory/
├── README.md
├── docker-compose.yml
├── docker-compose.dev.yml
├── .env.example
├── .gitignore
├── docs/
│   ├── requirements.md
│   ├── api.md
│   ├── database.md
│   ├── deployment.md
│   ├── minio.md
│   ├── amap.md
│   └── roadmap.md
├── frontend/
│   ├── package.json
│   ├── pnpm-lock.yaml
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── Dockerfile
│   └── src/
│       ├── pages/
│       │   ├── index/
│       │   │   └── index.vue
│       │   ├── auth/
│       │   │   ├── login.vue
│       │   │   └── register.vue
│       │   ├── food-map/
│       │   │   ├── index.vue
│       │   │   ├── city.vue
│       │   │   └── profile.vue
│       │   ├── classmates/
│       │   │   ├── index.vue
│       │   │   └── detail.vue
│       │   ├── memories/
│       │   │   ├── index.vue
│       │   │   └── create.vue
│       │   └── profile/
│       │       ├── index.vue
│       │       └── edit.vue
│       ├── components/
│       │   ├── FoodMap/
│       │   │   ├── AmapView.vue
│       │   │   ├── CityMarker.vue
│       │   │   ├── CityUserDrawer.vue
│       │   │   └── FoodProfileCard.vue
│       │   ├── ClassmateCard.vue
│       │   ├── MemoryCard.vue
│       │   └── UploadImage.vue
│       ├── api/
│       │   ├── request.ts
│       │   ├── auth.ts
│       │   ├── user.ts
│       │   ├── foodMap.ts
│       │   ├── memory.ts
│       │   └── file.ts
│       ├── stores/
│       │   ├── auth.ts
│       │   ├── user.ts
│       │   └── foodMap.ts
│       ├── types/
│       │   ├── auth.ts
│       │   ├── user.ts
│       │   ├── foodMap.ts
│       │   ├── memory.ts
│       │   └── file.ts
│       ├── utils/
│       │   ├── auth.ts
│       │   ├── amap.ts
│       │   ├── upload.ts
│       │   ├── format.ts
│       │   └── storage.ts
│       ├── static/
│       ├── App.vue
│       ├── main.ts
│       ├── pages.json
│       └── manifest.json
├── backend/
│   ├── pom.xml
│   ├── Dockerfile
│   └── src/
│       ├── main/
│       │   ├── java/
│       │   │   └── com/
│       │   │       └── youthmemory/
│       │   │           ├── YouthMemoryApplication.java
│       │   │           ├── common/
│       │   │           │   ├── response/
│       │   │           │   ├── exception/
│       │   │           │   ├── enums/
│       │   │           │   └── util/
│       │   │           ├── config/
│       │   │           │   ├── SecurityConfig.java
│       │   │           │   ├── MinioConfig.java
│       │   │           │   ├── CorsConfig.java
│       │   │           │   └── AmapConfig.java
│       │   │           └── modules/
│       │   │               ├── auth/
│       │   │               │   ├── controller/
│       │   │               │   ├── service/
│       │   │               │   ├── dto/
│       │   │               │   └── security/
│       │   │               ├── user/
│       │   │               │   ├── controller/
│       │   │               │   ├── service/
│       │   │               │   ├── repository/
│       │   │               │   ├── entity/
│       │   │               │   └── dto/
│       │   │               ├── foodmap/
│       │   │               │   ├── controller/
│       │   │               │   ├── service/
│       │   │               │   ├── repository/
│       │   │               │   ├── entity/
│       │   │               │   └── dto/
│       │   │               ├── memory/
│       │   │               │   ├── controller/
│       │   │               │   ├── service/
│       │   │               │   ├── repository/
│       │   │               │   ├── entity/
│       │   │               │   └── dto/
│       │   │               └── file/
│       │   │                   ├── controller/
│       │   │                   ├── service/
│       │   │                   ├── repository/
│       │   │                   ├── entity/
│       │   │                   └── dto/
│       │   └── resources/
│       │       ├── application.yml
│       │       ├── application-dev.yml
│       │       ├── application-prod.yml
│       │       └── db/
│       │           └── migration/
│       │               ├── V1__init_users.sql
│       │               ├── V2__init_food_map.sql
│       │               ├── V3__init_memories.sql
│       │               └── V4__init_files.sql
│       └── test/
│           └── java/
├── deploy/
│   ├── nginx/
│   │   └── nginx.conf
│   ├── postgres/
│   │   └── init.sql
│   ├── minio/
│   │   └── create-buckets.sh
│   └── scripts/
│       ├── dev-up.sh
│       ├── dev-down.sh
│       ├── build-all.sh
│       └── backup-db.sh
└── .github/
    └── workflows/
        ├── backend-ci.yml
        └── frontend-ci.yml
```

### 12.1 目录设计说明

| 目录 | 说明 |
|---|---|
| docs | 项目文档 |
| frontend | uni-app 前端项目 |
| backend | Spring Boot 后端项目 |
| deploy | 部署相关配置 |
| deploy/nginx | Nginx 配置 |
| deploy/postgres | PostgreSQL 初始化脚本 |
| deploy/minio | MinIO 初始化脚本 |
| .github/workflows | CI 配置，可选 |

### 12.2 后端模块说明

| 模块 | 说明 |
|---|---|
| auth | 注册、登录、鉴权 |
| user | 用户资料、同学录 |
| foodmap | 蹭饭地图核心业务 |
| memory | 回忆墙 |
| file | MinIO 文件上传与元数据 |
| admin | 管理后台 |
| common | 通用响应、异常、工具类 |
| config | 安全、MinIO、高德地图、跨域配置 |

### 12.3 前端模块说明

| 模块 | 说明 |
|---|---|
| pages/food-map | 蹭饭地图核心页面 |
| components/FoodMap | 地图相关组件 |
| api | 接口请求封装 |
| stores | Pinia 状态管理 |
| types | TypeScript 类型定义 |
| utils | 工具函数 |
| static | 静态资源 |

---

## 13. 开发阶段规划

### 13.1 第一阶段：基础设施搭建

目标：完成项目可运行骨架。

任务：

1. 初始化 `youth-memory` 仓库。
2. 创建前后端目录。
3. 配置 Docker Compose。
4. 启动 PostgreSQL。
5. 启动 MinIO。
6. 初始化 Spring Boot 项目。
7. 初始化 uni-app 项目。
8. 打通前后端基础请求。
9. 完成数据库迁移工具配置。
10. 完成 MinIO Bucket 初始化。

### 13.2 第二阶段：蹭饭地图闭环

目标：优先完成项目核心特色功能。

任务：

1. 完成注册、登录、审核。
2. 完成用户资料编辑。
3. 完成蹭饭地图资料表。
4. 完成加入蹭饭地图接口。
5. 完成关闭地图展示接口。
6. 完成城市聚合接口。
7. 完成城市同学列表接口。
8. 前端接入高德地图。
9. 完成地图标记展示。
10. 完成城市同学弹层。
11. 完成蹭饭隐私提示。
12. 完成地图兜底城市列表。

### 13.3 第三阶段：同学录与个人中心

目标：完善联系能力。

任务：

1. 完成同学录列表。
2. 完成用户详情。
3. 完成城市筛选。
4. 完成状态筛选。
5. 完成头像上传。
6. 完成联系方式隐私设置。

### 13.4 第四阶段：回忆墙

目标：完善纪念属性。

任务：

1. 完成回忆列表。
2. 完成发布回忆。
3. 完成回忆图片上传。
4. 完成删除自己的回忆。
5. 完成管理员隐藏内容。

### 13.5 第五阶段：部署与优化

目标：完成可部署版本。

任务：

1. 完善 Dockerfile。
2. 完善 Nginx 反向代理。
3. 配置生产环境变量。
4. 配置数据库备份。
5. 配置 MinIO 数据持久化。
6. 完成 README 部署说明。
7. 完成基础测试。

---

## 14. 非功能需求

### 14.1 性能需求

1. 首页首屏加载尽量控制在 3 秒以内。
2. 蹭饭地图城市聚合接口响应时间应控制在 1 秒以内。
3. 地图标记点应按城市聚合，避免大量用户逐个打点。
4. 同学录在 500 个用户以内应能流畅浏览。
5. 图片上传应限制大小，避免占用过多存储。
6. 前端应对图片进行懒加载。

### 14.2 安全需求

1. 密码必须哈希存储。
2. 后端接口必须校验用户身份。
3. 管理后台接口必须校验管理员角色。
4. 用户只能修改自己的资料。
5. 文件上传必须校验 MIME 类型和大小。
6. MinIO 管理密钥不得暴露给前端。
7. 高德地图服务端 Key 不得暴露给前端。
8. Docker 环境变量不得提交到 Git 仓库。
9. 生产环境必须修改默认密码和默认密钥。

### 14.3 隐私需求

1. 默认不展示用户联系方式。
2. 默认不加入蹭饭地图。
3. 不采集实时定位。
4. 不保存精确地址。
5. 只展示城市级位置。
6. 用户可随时关闭资料展示。
7. 用户可随时退出蹭饭地图。
8. 管理员不得强制公开用户隐私数据。

### 14.4 可维护性需求

1. 前后端接口字段命名应统一。
2. 后端采用清晰分层结构。
3. 数据库迁移脚本纳入版本管理。
4. MinIO Bucket 初始化脚本纳入版本管理。
5. Docker Compose 配置纳入版本管理。
6. README 应包含本地启动、环境变量、部署说明。
7. 重要业务枚举应在前后端保持一致。

---

## 15. 验收标准

### 15.1 MVP 总体验收标准

1. 项目可以在 WSL Ubuntu 24.04 中通过 Docker Compose 启动基础服务。
2. PostgreSQL 数据库可正常连接。
3. MinIO 可正常上传和读取图片。
4. 用户可以注册并等待审核。
5. 管理员可以审核用户。
6. 已审核用户可以登录并访问核心页面。
7. 已审核用户可以编辑个人资料。
8. 已审核用户可以主动加入蹭饭地图。
9. 蹭饭地图可以展示城市标记。
10. 点击城市标记可以查看该城市同学。
11. 用户可以退出蹭饭地图。
12. 未登录用户无法查看蹭饭地图详情。
13. 已审核用户可以查看同学录。
14. 用户可以上传头像。
15. 用户可以发布文字或图片回忆。
16. 管理员可以管理用户和内容。

### 15.2 蹭饭地图专项验收标准

由于蹭饭地图为最高优先级，必须单独验收：

1. 默认情况下，新用户不出现在蹭饭地图中。
2. 用户加入地图前必须确认隐私提示。
3. 用户必须选择城市后才能加入地图。
4. 地图不展示精确位置。
5. 地图展示的是城市中心点。
6. 同一城市用户应聚合展示。
7. 用户可以设置蹭饭状态。
8. 用户可以设置可约类型标签。
9. 用户可以填写蹭饭留言。
10. 用户可以关闭地图展示。
11. 关闭展示后接口不再返回该用户。
12. 待审核用户不能出现在地图中。
13. 禁用用户不能出现在地图中。
14. 未登录用户不能查看地图详情。
15. 高德地图加载失败时，应展示城市列表兜底。
16. 管理员可以隐藏异常地图资料。
17. 用户联系方式展示必须遵守隐私设置。

---

## 16. 风险与应对

| 风险 | 影响 | 应对 |
|---|---|---|
| 同学不愿填写资料 | 地图和同学录内容少 | 降低填写成本，只要求城市和状态 |
| 隐私担忧 | 用户不愿加入地图 | 默认关闭、只展示城市、明确隐私提示 |
| 高德地图 API 不稳定 | 地图不可用 | 提供城市列表兜底 |
| MinIO 配置错误 | 图片无法访问 | 编写初始化脚本和部署文档 |
| Docker 环境复杂 | 新成员难以启动 | 提供一键启动脚本和 `.env.example` |
| 图片占用过大 | 存储压力 | 限制大小、后续增加压缩 |
| 后端接口越权 | 数据泄露 | 严格鉴权和权限校验 |
| 用户资料过期 | 地图信息不准确 | 展示更新时间，后续加入提醒 |

---

## 17. 首页与核心文案

### 17.1 首页主文案

> 这里保存着我们的大学四年。  
> 有照片，有留言，有同学录，也有未来某一天路过一座城市时可以联系的人。  
> 毕业不是散场，只是把彼此的位置存进未来。

### 17.2 蹭饭地图入口文案

> 看看哪座城市还有同学，下一顿饭也许就从这里开始。

### 17.3 蹭饭地图隐私文案

> 加入蹭饭地图后，同学们可以看到你所在的城市和约饭状态。  
> 我们不会获取你的实时定位，也不会展示你的精确地址。  
> 你可以随时关闭展示。

### 17.4 空状态文案

某城市暂无同学：

> 这座城市暂时还没有同学加入地图，也许你会成为第一个。

回忆墙暂无内容：

> 还没有人写下第一段回忆，来做第一个存档的人吧。

---

## 18. 结论

青春档案馆 `youth-memory` 的第一版应围绕 **蹭饭地图** 构建核心体验。

推荐开发顺序：

```text
基础设施 Docker 化
→ 登录注册与审核
→ 个人资料
→ 蹭饭地图
→ 同学录
→ 图片上传
→ 回忆墙
→ 管理后台增强
```

项目应坚持：

1. 蹭饭地图优先。
2. 城市级位置展示。
3. 用户主动加入。
4. 隐私默认关闭。
5. Docker 容器化部署。
6. 前端兼容后续小程序版本。
7. 后端保持 Spring Boot 清晰工程结构。

最终目标不是做一个复杂社交平台，而是做一个 **轻量、可信、温暖、可长期维护的毕业回忆与同学联系平台**。
