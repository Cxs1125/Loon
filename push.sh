#!/bin/sh
# git-push-auth.sh —— 用 Minis 环境变量 GITHUB_TOKEN 给任意仓库做 HTTPS push
#
# 用法（在目标仓库目录里）：
#   git-push-auth.sh                        # 推送 origin 的当前分支
#   git-push-auth.sh origin main            # 推送指定分支
#   git-push-auth.sh --check                # 只检查 token 是否已设置
#
# 前提：Settings → Environment Variables 里创建 GITHUB_TOKEN
#       （GitHub Personal Access Token；Fine-grained 选 All repositories，Contents: Read and write）
# 环境变量是 Minis 应用级、iCloud 同步的：配置一次，任何会话、任何仓库都能用。
set -e

if [ "$1" = "--check" ]; then
    if [ -n "$GITHUB_TOKEN" ]; then echo "GITHUB_TOKEN: 已设置"; else echo "GITHUB_TOKEN: 未设置"; fi
    exit 0
fi

if [ -z "$GITHUB_TOKEN" ]; then
    echo "GITHUB_TOKEN 未设置。打开: minis://settings/environments?create_key=GITHUB_TOKEN&create_value=" >&2
    exit 1
fi

TARGET="${1:-origin}"
BRANCH="${2:-$(git symbolic-ref --short HEAD 2>/dev/null || echo main)}"

REMOTE="$(git remote get-url "$TARGET" 2>/dev/null || true)"
if [ -z "$REMOTE" ]; then
    echo "当前目录不是 git 仓库，或没有名为 $TARGET 的 remote。" >&2
    exit 1
fi

case "$REMOTE" in
    https://github.com/*) HOST="github.com/${REMOTE#https://github.com/}"; HOST="${HOST%.git}" ;;
    git@github.com:*)     HOST="github.com/${REMOTE#git@github.com:}";     HOST="${HOST%.git}" ;;
    ssh://git@github.com/*) HOST="github.com/${REMOTE#ssh://git@github.com/}"; HOST="${HOST%.git}" ;;
    https://*)            HOST="${REMOTE#https://}"; HOST="${HOST%.git}" ;;
    *) echo "不支持的 remote 形式: $REMOTE" >&2; exit 1 ;;
esac

# 用临时 URL，不写入 git 配置、不落盘
git push "https://x-access-token:${GITHUB_TOKEN}@${HOST}" "${BRANCH}:${BRANCH}"
