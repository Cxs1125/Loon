#!/bin/sh
# 用环境变量里的 GITHUB_TOKEN 推送 Qx 仓库（Minis 私有环境变量，一次配置长期有效）
#
# 用法：
#   ./push.sh                 # push origin main
#   ./push.sh origin main
#   ./push.sh --check         # 只检查 token 有没有设置（不打印值）
#
# 前提：Settings → Environment Variables 里创建 GITHUB_TOKEN
#       （GitHub Personal Access Token，权限至少 repo；Fine-grained 选 Cxs1125/Qx 的 Contents: Read and write）
set -e
cd "$(dirname "$0")"

if [ "$1" = "--check" ]; then
    if [ -n "$GITHUB_TOKEN" ]; then echo "GITHUB_TOKEN: 已设置"; else echo "GITHUB_TOKEN: 未设置"; fi
    exit 0
fi

if [ -z "$GITHUB_TOKEN" ]; then
    echo "GITHUB_TOKEN 未设置。" >&2
    echo "打开: minis://settings/environments?create_key=GITHUB_TOKEN&create_value=" >&2
    exit 1
fi

TARGET="${1:-origin}"
BRANCH="${2:-main}"
REMOTE="$(git remote get-url "$TARGET" 2>/dev/null || echo "https://github.com/Cxs1125/Qx.git")"
URL_NO_SCHEME="${REMOTE#https://}"
URL_NO_SCHEME="${URL_NO_SCHEME#http://}"
HOST="${URL_NO_SCHEME#*/github.com/}"

# 用户名固定 x-access-token，口令用 token；--force-… 不需要，普通推即可
git push "https://x-access-token:${GITHUB_TOKEN}@github.com/${HOST}" "${BRANCH}:${BRANCH}"
