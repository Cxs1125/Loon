#!/usr/bin/env python3
"""QX snippet (.snippet) -> Loon plugin (.plugin) 转换器

输入（QX snippet）:
    #!name = 名称
    #!author = 作者
    #!update = 日期
    host, xxx.com, reject
    ip-cidr, 1.2.3.4/32, reject
    ^https://... url script-response-body <js url>
    ^https://... url jsonjq-response-body '...'
    ^https://... url reject-dict
    hostname = a.com, b.com

输出（Loon plugin）:
    #!name = 名称
    #!desc = 描述
    #!author = 作者
    #!update = 日期

    [Rule]     分流/拦截规则 (HOST, DOMAIN, IP-CIDR ...)   —— Loon 用大写规则类型
    [Rewrite]  URL 重写: reject / 302 / jsonjq / response-body-json-replace
    [Script]   脚本: http-response / http-request + script-path=...
    [MitM]     hostname = ...
"""
import os
import re
import sys

HEADER_FIELDS = ("name", "desc", "author", "update", "version")
RULE_KINDS = {
    "host": "HOST",
    "host-wildcard": "HOST-WILDCARD",
    "host-suffix": "HOST-SUFFIX",
    "host-keyword": "HOST-KEYWORD",
    "ip-cidr": "IP-CIDR",
    "ip6-cidr": "IP-CIDR6",
    "domain": "DOMAIN",
    "domain-suffix": "DOMAIN-SUFFIX",
}
REJECT_ACTIONS = ("reject", "reject-dict", "reject-200", "reject-img", "reject-drop", "reject-no-drop")


def split_url_line(s):
    """把 '^https://... url <action> <rest>' 拆成 (regex, action, rest)。"""
    m = re.match(r"^(\S+)\s+url\s+(\S+)\s*(.*)$", s)
    if m:
        return m.group(1), m.group(2), m.group(3).strip()
    m = re.match(r"^(\S+)\s+(reject\S*)\s*$", s)
    if m:
        return m.group(1), m.group(2), ""
    return None


def parse(fn):
    meta = {}
    hostname = None
    rules = []
    rewrites = []   # (regex, action, rest) for [Rewrite] / [Script]
    comments = []
    with open(fn, encoding="utf-8") as f:
        for raw in f:
            line = raw.rstrip("\n")
            s = line.strip()
            if s.startswith("#!"):
                m = re.match(r"#!\s*([^=:：]+?)\s*[=:：]\s*(.+)$", s)
                if m:
                    k = m.group(1).strip().lower()
                    v = m.group(2).strip()
                    if k in HEADER_FIELDS:
                        meta[k] = v
                continue
            if s.startswith("//") or s.startswith("#") or s.startswith(";"):
                if s.startswith("//") or s.startswith("#"):
                    comments.append(s)
                continue
            if not s:
                continue
            if s.startswith("hostname"):
                hostname = re.sub(r"^hostname\s*=\s*", "", s)
                continue
            if re.match(r"^(host|host-wildcard|host-suffix|ip-cidr|ip6-cidr|domain|domain-suffix)[ ,]", s):
                rules.append(s)
                continue
            parts = split_url_line(s)
            if parts:
                rewrites.append(parts)
                continue
            # 未知行按原文保留在 rewrite 区
            rewrites.append((None, None, s))
    return meta, hostname, rules, rewrites, comments


def to_rule(line):
    parts = [p.strip() for p in re.split(r"\s*,\s*", line, maxsplit=2)]
    kind, value = parts[0], parts[1]
    action = (parts[2] if len(parts) > 2 else "reject").strip()
    kind_u = RULE_KINDS.get(kind, kind.upper())
    # QX: host, x, reject -> Loon: HOST, x, REJECT
    out = f"{kind_u},{value},{action.upper() if action in ('reject','reject-200','reject-dict','reject-img','reject-drop') else action}"
    if kind_u in ("IP-CIDR", "IP-CIDR6"):
        out += ",no-resolve"
    return out


def to_rewrite(parts):
    """QX 的 url jsonjq-response-body / reject-dict / 302 -> Loon [Rewrite] 行."""
    regex, action, rest = parts
    if regex is None:
        return rest  # 原样保留
    low = action.lower()
    if low.startswith("reject") or low == "reject-drop":
        return f"{regex} {action}"
    if action == "302":
        return f"{regex} 302 {rest}".rstrip()
    if action == "jsonjq-response-body":
        # Loon 用 response-body-json-replace + JSON 编辑; jsonjq 语法在 Loon 里以 'jsonjq' 形式支持
        return f"{regex} url jsonjq-response-body {rest}".rstrip()
    if action in ("request-header", "response-header", "header-replace"):
        return f"{regex} {action}"
    return f"{regex} url {action} {rest}".rstrip()


def to_script(parts, tag=""):
    """QX 的 url script-request-body / script-response-body -> Loon [Script] 行."""
    regex, action, rest = parts
    low = action.lower()
    if low == "script-request-body":
        kind, requires = "http-request", "true"
    elif low == "script-request-header":
        kind, requires = "http-request", "false"
    elif low == "script-response-body":
        kind, requires = "http-response", "true"
    elif low == "script-response-header":
        kind, requires = "http-response", "false"
    elif low == "script-echo-response":
        kind, requires = "http-response", "false"
    else:
        return None
    url = rest.strip()
    if not url:
        return None
    line = f"{kind} {regex} script-path={url}, requires-body={requires}"
    if tag:
        line += f", tag={tag}"
    return line


def build_plugin(fn, meta, hostname, rules, rewrites, comments):
    name = meta.get("name") or os.path.basename(fn).replace(".snippet", "")
    out = [f"#!name = {name}"]
    if meta.get("desc"):
        out.append(f"#!desc = {meta['desc']}")
    if meta.get("author"):
        out.append(f"#!author = {meta['author']}")
    if meta.get("update"):
        out.append(f"#!update = {meta['update']}")
    out.append("")

    rule_lines, rewrite_lines, script_lines = [], [], []
    for line in rules:
        rule_lines.append(to_rule(line))
    for parts in rewrites:
        regex, action, rest = parts
        if regex is None:
            rewrite_lines.append(rest)
            continue
        low = action.lower()
        if low.startswith("script-"):
            sl = to_script(parts, tag=name)
            if sl:
                script_lines.append(sl)
            continue
        rewrite_lines.append(to_rewrite(parts))

    if rule_lines:
        out.append("[Rule]")
        out.extend(rule_lines)
        out.append("")
    if rewrite_lines:
        out.append("[Rewrite]")
        out.extend(rewrite_lines)
        out.append("")
    if script_lines:
        out.append("[Script]")
        out.extend(script_lines)
        out.append("")
    if hostname:
        out.append("[MitM]")
        out.append("hostname = " + ", ".join(x.strip() for x in hostname.split(",") if x.strip()))
        out.append("")
    return "\n".join(out).rstrip() + "\n"


def main():
    src_dirs = sys.argv[1:-1]
    dst = sys.argv[-1]
    os.makedirs(dst, exist_ok=True)
    n = 0
    for d in src_dirs:
        for fn in sorted(os.listdir(d)):
            if not fn.endswith(".snippet"):
                continue
            p = os.path.join(d, fn)
            meta, hostname, rules, rewrites, comments = parse(p)
            text = build_plugin(p, meta, hostname, rules, rewrites, comments)
            with open(os.path.join(dst, fn.replace(".snippet", ".plugin")), "w", encoding="utf-8") as f:
                f.write(text)
            n += 1
    print("converted:", n, "->", dst)


if __name__ == "__main__":
    main()
