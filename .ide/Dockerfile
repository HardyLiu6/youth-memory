# 青春档案馆 · 云原生开发环境镜像
#
# 同时提供前端（Node 20 + pnpm）与后端（JDK 21 + Maven 3.9）运行时，
# 由 .cnb.yml 的 vscode 事件通过 build 引用。
#
# 选型说明：
#   - 基础镜像 maven:3.9-eclipse-temurin-21 与 CI 后端流水线一致，
#     自带 OpenJDK 21 与 Maven，JAVA_HOME 已由基础镜像配置好；
#   - 在此之上通过 NodeSource 安装 Node 20，并启用 corepack 以支持 pnpm
#     （pnpm 版本由 frontend/package.json 的 packageManager 字段锁定）。
#   - 安装 code-server 以支持单容器模式（无需额外 sidecar 容器），
#     并安装推荐 VSCode 插件（含 coding-copilot，CodeBuddy Skills 依赖）。
#
# 文档：https://docs.cnb.cool/zh/workspaces/custom-dev-env.html

FROM maven:3.9-eclipse-temurin-21

# 安装 Node 20（NodeSource 官方源）与必要的系统工具
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        curl gnupg ca-certificates git wget unzip openssh-server \
    && mkdir -p /etc/apt/keyrings \
    && curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
        | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg \
    && echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_20.x nodistro main" \
        > /etc/apt/sources.list.d/nodesource.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

# 启用 corepack：执行 pnpm 时会按 packageManager 字段自动下载对应版本
RUN corepack enable

# 安装 code-server 与推荐 VSCode 插件（单容器模式）
# coding-copilot 插件是 CodeBuddy 识别 .codebuddy/skills/ 中技能的关键依赖
RUN curl -fsSL https://code-server.dev/install.sh | sh \
    && code-server --install-extension cnbcool.cnb-welcome \
    && code-server --install-extension redhat.vscode-yaml \
    && code-server --install-extension dbaeumer.vscode-eslint \
    && code-server --install-extension waderyan.gitblame \
    && code-server --install-extension mhutchie.git-graph \
    && code-server --install-extension donjayamanne.githistory \
    && code-server --install-extension tencent-cloud.coding-copilot \
    && echo done

# 字符集：支持命令行输入中文
ENV LANG=C.UTF-8
ENV LANGUAGE=C.UTF-8
ENV LC_ALL=C.UTF-8

# 设置工作目录，确保 CodeBuddy 能正确定位项目根目录与 .codebuddy/skills/
WORKDIR /workspace
