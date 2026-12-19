#!/usr/bin/env python3
"""给 Qx→Loon 仓库里的脚本逐个注入 Loon 兼容层 (shim)。

改动很小：
  - 在文件顶部 (第一个语句之前) 插入 tools/loon-shim.js 的内容
  - shim 内部只对 Loon 生效 (typeof $loon !== "undefined")，QX / Node 下原样不动
  - 幂等：已有 LOON_SHIM 标记的文件不重复插入

用法: python3 tools/inject_loon_shim.py <repo_root>
"""
import os
import re
import sys

MARK = "LOON_SHIM"

SHIM = open(os.path.join(os.path.dirname(__file__), "loon-shim.js"), encoding="utf-8").read()
SHIM_BLOB = "/* " + MARK + " */\n" + SHIM

# 需要注入的脚本：所有根目录 *.js
SKIP = {"loon-shim.js"}


def header_block_end(text):
    """找到文件开头 '/* ... */' 注释块的结束位置，返回插入点。"""
    s = text
    # 跳过开头的空行/单行注释 // ...
    i = 0
    while True:
        m = re.match(r"\s*(?://[^\n]*\n|/\*.*?\*/\s*)", s[i:], re.S)
        if not m:
            break
        i += m.end()
    return i


def inject(path):
    s = open(path, encoding="utf-8").read()
    if MARK in s:
        return "skip"
    # 若无开头的注释块，就在最前面插
    pos = header_block_end(s)
    out = s[:pos] + "\n" + SHIM_BLOB + "\n" + s[pos:]
    open(path, "w", encoding="utf-8").write(out)
    return "injected"


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else "."
    done = skip = 0
    for fn in sorted(os.listdir(root)):
        if not fn.endswith(".js") or fn in SKIP:
            continue
        r = inject(os.path.join(root, fn))
        done += r == "injected"
        skip += r == "skip"
    print(f"injected={done} skipped={skip}")


if __name__ == "__main__":
    main()
