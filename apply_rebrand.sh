#!/bin/sh
# 本地已生成的仓库 /var/minis/workspace/Qx 内的占位符一键替换：
#   YOUR_GITHUB    -> 你的 GitHub 用户名（用于 github.com/<用户>/Qx、raw.githubusercontent.com/<用户>/Qx、<用户>.github.io/Qx、作者署名）
#   YOUR_NICKNAME  -> 你想显示的中文/英文昵称（README 标题、脚本 @Author 注释）
#   YOUR_TELEGRAM  -> 你的 Telegram 用户名（不带 @，可留空则只保留昵称）
#
# 用法（在仓库根目录执行）：
#   ./apply_rebrand.sh <github用户名> [昵称] [telegram用户名]
# 示例：
#   ./apply_rebrand.sh yourname 你的昵称 your_tg
PYTHON=${PYTHON:-python3}

if [ -z "$1" ]; then
    echo "用法: $0 <github用户名> [昵称] [telegram用户名]" >&2
    exit 1
fi

GH="$1"
NICK="${2:-$1}"
TG="${3:-$1}"

find . -path ./.git -prune -o -type f -print | while read -r f; do
    case "$f" in
        *.png|*.webp|*.jpg|*.jpeg|*.gif|*.ico) continue ;;
    esac
    "$PYTHON" - "$f" "$GH" "$NICK" "$TG" <<'PY'
import sys
p, gh, nick, tg = sys.argv[1:5]
try:
    s = open(p, encoding="utf-8").read()
except (UnicodeDecodeError, IsADirectoryError):
    sys.exit(0)
n = s.replace("YOUR_GITHUB", gh).replace("YOUR_NICKNAME", nick).replace("YOUR_TELEGRAM", tg)
if n != s:
    open(p, "w", encoding="utf-8").write(n)
    print("updated", p)
PY
done

echo "完成。检查占位符残留： rg -n 'YOUR_(GITHUB|NICKNAME|TELEGRAM)' ."
