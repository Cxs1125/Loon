#!/bin/sh
# Qx 仓库本地署名的维护脚本（当前仓库: github.com/Cxs1125/Loon，Telegram: t.me/ios929）
#
# 用法：
#   ./apply_rebrand.sh                          # 仅检查/展示当前状态
#   ./apply_rebrand.sh --gh <GitHub用户名>      # 改 GitHub 用户名（链接、徽章、Author）
#   ./apply_rebrand.sh --nick <昵称>            # 改显示昵称
#   ./apply_rebrand.sh --tg <Telegram用户名>    # 改 TG 链接与 TG@ 署名
#
# 修改后会全文替换（跳过 .git / 二进制），并提示你重新提交。
set -e

OLD_GH="${OLD_GH:-Cxs1125}"
OLD_NICK="${OLD_NICK:-Cxs1125}"
OLD_TG="${OLD_TG:-ios929}"

NEW_GH="$1"
NEW_NICK="$2"
if [ "$1" = "--gh" ]; then NEW_GH="$2"; NEW_NICK="$OLD_NICK"; NEW_TG="${3:-$OLD_TG}"; fi
if [ "$1" = "--tg" ]; then NEW_TG="$2"; NEW_GH="$OLD_GH"; NEW_NICK="$OLD_NICK"; fi
if [ "$1" = "--nick" ]; then NEW_NICK="$2"; NEW_GH="$OLD_GH"; NEW_TG="$OLD_TG"; fi

if [ -z "$NEW_GH" ]; then
  echo "当前 GitHub: $OLD_GH | Telegram: $OLD_TG"
  echo "用法: $0 --gh <用户名> [昵称] [tg] | --tg <tg> | --nick <昵称>"
  exit 0
fi
: "${NEW_NICK:=$NEW_GH}"
: "${NEW_TG:=$OLD_TG}"

python3 - "$OLD_GH" "$NEW_GH" "$NEW_NICK" "$OLD_TG" "$NEW_TG" <<'PY'
import os, sys
old_gh, new_gh, new_nick, old_tg, new_tg = sys.argv[1:6]
pairs = [
    (f"TG@{old_tg}", f"TG@{new_tg}"),
    (f"t.me/{old_tg}", f"t.me/{new_tg}"),
    (f"Telegram · {old_tg}", f"Telegram · {new_tg}"),
    (old_tg, new_tg),
    (old_nick, new_nick),
    (old_gh, new_gh),
]
for root, dirs, files in os.walk("."):
    dirs[:] = [d for d in dirs if d != ".git"]
    for fn in files:
        if fn.endswith((".png", ".webp", ".jpg", ".jpeg", ".gif", ".ico")):
            continue
        p = os.path.join(root, fn)
        try:
            s = open(p, encoding="utf-8").read()
        except (UnicodeDecodeError, IsADirectoryError, PermissionError):
            continue
        n = s
        for a, b in pairs:
            if a and a != b:
                n = n.replace(a, b)
        if n != s:
            open(p, "w", encoding="utf-8").write(n)
            print("updated", p)
PY

echo "完成。检查残留： rg -n '$( [ "$NEW_GH" = "$OLD_GH" ] && echo "$OLD_GH" || echo "$NEW_GH" )|$(echo "$OLD_TG")' . | head"
echo "别忘： git add -A && git commit && git remote set-url origin https://github.com/<用户名>/Qx.git"
