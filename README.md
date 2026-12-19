<div align="center">

# Cxs1125 / Loon

**Loon 插件合集**

签到打卡 · 去广告净化 · 会员解锁 · 视频增强

[![Stars](https://img.shields.io/github/stars/Cxs1125/Loon?style=flat-square)](https://github.com/Cxs1125/Loon/stargazers)
[![Forks](https://img.shields.io/github/forks/Cxs1125/Loon?style=flat-square)](https://github.com/Cxs1125/Loon/network/members)
[![Last Commit](https://img.shields.io/github/last-commit/Cxs1125/Loon?style=flat-square&label=last%20commit)](https://github.com/Cxs1125/Loon/commits/main)
[![License](https://img.shields.io/badge/license-Personal%20Use-lightgrey?style=flat-square)](#说明)

[使用方式](#使用方式) · [脚本目录](#脚本目录) · [近期更新](#近期更新) · [常见问题](#常见问题)

</div>

---

## 简介

这里收录了一套自用的 Loon 插件，覆盖每日签到打卡、App 去广告与页面净化、会员功能解锁以及 YouTube 增强等场景。插件已从 QX 规则逐条转写为 Loon 的 `.plugin` 格式（`[Rule]` / `[Rewrite]` / `[Script]` / `[MitM]`）。

规则以实际使用为目标持续维护。每个插件头部都带 `#!name` / `#!author` / `#!update`，并已按 Loon 的语法分区整理，可直接作为远程插件添加。

所有 `.js` 脚本都内置了一段 **Loon 兼容层**：在 Loon 环境下自动补齐 `$prefs` / `$notify` / `$task.fetch` / `$request.bodyBytes` / `$response.statusCode`，并把 `$done({bodyBytes})` 折算成 Loon 的 `$done({body})`；在 Quantumult X 下原样走 QX 分支，两端同一份脚本可用。带定时任务的脚本已在插件的 `[Script]` 区写好 `cron` 行。

⚡ **在线一键导入**：<https://Cxs1125.github.io/Loon/> —— 选插件点一下即可添加到 Loon；带定时任务的脚本会自动复制 cron 行。

## 使用方式

1. **安装证书**：Loon → 配置 → 证书，安装并信任 MitM 证书。
2. **开启重写与 MITM**：确认「重写」总开关与 MITM 均已开启。
3. **导入插件**：在「插件」页点右上角 ➕，选择「添加远程插件」，粘贴下方示例中的 `.plugin` 地址；或下载 `docs/loon/*.plugin` 后本地导入。
4. **首次授权**：签到类脚本先按文件注释打开一次对应的 App 或小程序，捕获 Cookie / Token 后即可交由 [Script] 里的 cron 任务自动运行。

远程引用示例：

```
插件（Loon → 插件 → 添加远程插件）：
https://raw.githubusercontent.com/Cxs1125/Loon/main/docs/loon/TxvideoAD.plugin

脚本（Loon → 脚本 → 添加 Remote 脚本）：
https://raw.githubusercontent.com/Cxs1125/Loon/main/NIO.js
```

> 部分脚本依赖抓取登录态，首次使用请先完成一次手动访问；App 升级后接口可能变化，失效时以最新抓包结果为准。

## 脚本目录

### 签到与自动化

| 项目 | 文件 | 说明 |
|---|---|---|
| CalShot | [CalShot.js](CalShot.js) | CalShot 每日自动打卡 |
| 洪泽论坛 | [hongze.js](hongze.js) | 每日签到，支持多账号 |
| NodeSeek | [Nodeseek_NsCheckin.js](Nodeseek_NsCheckin.js) | NS 论坛每日签到 |
| 一点万象 | [mixc_signin.js](mixc_signin.js) | App 自动签到 |
| PingMe | [pingme.js](pingme.js) | 每日签到 + 5 次视频奖励，自动获取 CK |
| WeTalk | [wetalk.js](wetalk.js) | 每日签到 + 5 次视频奖励，自动获取 CK |
| QQ 音乐 | [qqmusic.js](qqmusic.js) · [qqmusic.plugin](docs/loon/qqmusic.plugin) | 每日签到、续期、抽奖；复查并领取已达标奖励。听歌、收藏、看视频等需在客户端完成，累计视频合并显示进度 |
| 老百姓大药房 | [LKXDYF.js](LKXDYF.js) | 小程序每日签到 |
| 随乐游 | [SLY.js](SLY.js) | 公众号每日签到 |
| 莱充 | [LaiChong.js](LaiChong.js) | 小程序签到 + 视频任务 + 分享任务，自动获取与刷新登录态 |
| 锅圈食汇 | [GQSH.js](GQSH.js) | 每日签到与积分任务，加密接口自动处理 |
| 蔚来 | [NIO.js](NIO.js) | 签到 + 惊喜商城浏览任务 |
| 皖小能 / 芜湖充换电 | [wxnwhchd.js](wxnwhchd.js) | 双小程序自动签到，自动获取与刷新 CK |
| 星星充电 | [XXCD.js](XXCD.js) | 星积分每日签到、自动领取任务与奖励，自动获取与刷新 CK |
| 芜优停车 | [wytc.js](wytc.js) | 芜优停车小程序每日签到与积分任务，自动获取与刷新 CK |
| 老娘舅中式快餐 | [laoniangjiu.js](laoniangjiu.js) | 小程序每日签到与积分商城查询，自动获取 CK |
| 拼多多 | [pdddk.js](pdddk.js) · [插件](docs/loon/pdddk.plugin) | 每日打卡，自动获取与刷新 CK |
| B 站星榜 | [TaskHotBiliVideo.js](TaskHotBiliVideo.js) | 定时获取 B 站星榜全网热播 |

### 去广告与页面净化

#### 视频与媒体

| 项目 | 文件 | 说明 |
|---|---|---|
| 腾讯视频 | [TxvideoAD.plugin](docs/loon/TxvideoAD.plugin) · [Txvideoad.js](Txvideoad.js) | 去除开屏、播放前贴片、暂停广告、多余底栏入口与「我的」页广告、美化我的页面 |
| 腾讯体育 | [txsports-ad-clean.plugin](docs/loon/txsports-ad-clean.plugin) · [txsports-ad-clean.js](txsports-ad-clean.js) | 去除开屏、底栏会员入口、搜索热词，优化首页与我的页 |
| 哔哩哔哩 | [bili_view_ad_rewrite.plugin](docs/loon/bili_view_ad_rewrite.plugin) · [bili_view_ad.js](bili_view_ad.js) | gRPC 数据包净化：推荐、搜索、热门、关注页广告与会员推广 |
| YouTube | [Youtube.plugin](docs/loon/Youtube.plugin) · [yt-auto-header.js](yt-auto-header.js) · [yt-auto-request.js](yt-auto-request.js) · [yt-auto-response.js](yt-auto-response.js) | 去广告、自动最高画质、Shorts 与首页推荐过滤、原生简体字幕与独立翻译 |
| 瓜子影视 | [TilingSales_ad_remove.plugin](docs/loon/TilingSales_ad_remove.plugin) · [TilingSales_getNav.js](TilingSales_getNav.js) | 开屏、弹窗、横幅、播放前广告净化，导航与播放接口处理 |
| 黑料不打烊 | [hlwxx_remove_ads.plugin](docs/loon/hlwxx_remove_ads.plugin) · [hlwxx_remove_ads.js](hlwxx_remove_ads.js) | 网页与播放器广告净化 |

#### 购物与生活

| 项目 | 文件 | 说明 |
|---|---|---|
| 美团 App 12.67.403 | [MT.plugin](docs/loon/MT.plugin) · [MT.js](MT.js) | 隐藏底栏「视频 / 小团」，净化购物车推荐流与横幅、开屏图与搜索热词 |
| 拼多多 8.29.0 | [Pinduoduo.plugin](docs/loon/Pinduoduo.plugin) · [Pinduoduo.js](Pinduoduo.js) | 底栏精简为首页 / 聊天 / 我的，净化弹窗与推荐 |
| 今日水印相机 | [xhey-ad-clean.plugin](docs/loon/xhey-ad-clean.plugin) · [xhey-ad-clean.js](xhey-ad-clean.js) | 3.0.186 广告开关关闭 + TopOn / 百度 / 快手等广告请求拦截 |
| 中国移动 App | [cmcc-ad-clean.plugin](docs/loon/cmcc-ad-clean.plugin) · [cmcc-ad-clean.js](cmcc-ad-clean.js) | 去除开屏广告、首页弹窗与悬浮广告、推荐区块，精简底部导航与我的页，清除红点角标、推送、Toast 与搜索热词 |
| 什么值得买 | [Smzdm.plugin](docs/loon/Smzdm.plugin) | 广告拦截、开屏 loading、好价列表横幅与挂件净化 |
| 顺丰 | [SF.plugin](docs/loon/SF.plugin) | 视频标签、积分商城推荐、信息流广告与推荐净化 |
| 途虎养车 | [TH.plugin](docs/loon/TH.plugin) | 营销弹窗、横幅、超级会员、推荐与搜索热词净化 |
| 哈啰 | [helloobike.plugin](docs/loon/helloobike.plugin) · [easybike-ad.js](easybike-ad.js) | 净化弹窗、首页推荐、借钱入口、会员横条，精简我的页与车主接单列表推广 |
| 滴滴出行 | [Didichuxing.plugin](docs/loon/Didichuxing.plugin) | 广告与运营域名、接口拦截 |
| T3 出行 | [T3.plugin](docs/loon/T3.plugin) | 广告弹窗、推送、负一屏、活动与资源位净化 |
| Keep | [Keep.plugin](docs/loon/Keep.plugin) | 广告、未读消息、搜索热词净化 |
| 微信小程序合集 | [WxPureDominion.plugin](docs/loon/WxPureDominion.plugin) · [MeiTuanNoAd.js](MeiTuanNoAd.js) | 小桔充电、云快充、美团小程序等页面净化 |

#### 社交与社区

| 项目 | 文件 | 说明 |
|---|---|---|
| 微博 | [WB.plugin](docs/loon/WB.plugin) | 开屏、信息流、热搜等净化 |
| 贴吧 | [TB.plugin](docs/loon/TB.plugin) | 广告分流、聊天订阅、搜索发现与直播 Feed 净化 |
| 虎扑 | [HP.plugin](docs/loon/HP.plugin) | 图库、红点、热搜标签与排行榜净化 |
| Soul | [Soul.plugin](docs/loon/Soul.plugin) | 广告、开屏与聊天菜单、礼物列表净化 |
| 酷安 | [KuAn.plugin](docs/loon/KuAn.plugin) | 首页、搜索、话题、我的页卡片净化与资料展示增强 |
| X 网页版 | [XClean.plugin](docs/loon/XClean.plugin) · [XClean.js](XClean.js) | 去广告、复读水评、引流与高仿账号过滤；外文帖自动翻译（优先官方翻译按钮，无按钮时调用 Grok 翻译显示在原文下方） |

### 会员与功能解锁

| 项目 | 文件 | 说明 |
|---|---|---|
| 表盘专辑 | [BPZJ.js](BPZJ.js) | iTunes 收据解锁会员，打开重写后进软件恢复购买 |
| 磨题帮 | [MTB.js](MTB.js) | 解锁会员，退出登录后重新登录生效 |
| 芒果 TV | [mgtv_vip.plugin](docs/loon/mgtv_vip.plugin) · [mgtv_vip.js](mgtv_vip.js) | 解锁会员 |
| 咪咕视频 | [migu_vip_share.plugin](docs/loon/migu_vip_share.plugin) · [migu_vip.js](migu_vip.js) | 解锁会员 |
| GyrfalconVPN | [gyrfalcon_unlock.js](gyrfalcon_unlock.js) | 解锁全部 VIP 节点 |
| X 字幕 | [xzimu-unlock.plugin](docs/loon/xzimu-unlock.plugin) · [xzimu-unlock.js](xzimu-unlock.js) | 无限翻译次数 |
| 畅玩空间 | [Cwkj.plugin](docs/loon/Cwkj.plugin) | 修改等级 / VIP 展示 |
| xTerm256 | [xTerm256.plugin](docs/loon/xTerm256.plugin) | 调试解锁会员，打开重写后恢复购买 |

## 近期更新

- `2026-12-19` 新增 [拼多多打卡](pdddk.js) · [插件](docs/loon/pdddk.plugin) · [鲸屿导入](https://Cxs1125.github.io/Loon/?v=1.0.0#rule/pdddk)：每日自动打卡，进入百亿补贴会员打卡页一次自动获取或刷新 CK。
- `2026-12-19` 新增 [cmcc-ad-clean.plugin](docs/loon/cmcc-ad-clean.plugin) 与 [cmcc-ad-clean.js](cmcc-ad-clean.js)，中国移动 App 净化：去除开屏广告、首页弹窗与悬浮广告、推荐区块，精简底部导航与我的页，清除红点角标、推送、Toast 与搜索热词
- `2026-12-19` 更新 [QQ 音乐 2.0.1](qqmusic.js) · [插件](docs/loon/qqmusic.plugin) · [鲸屿导入](https://Cxs1125.github.io/Loon/?v=2.0.1#rule/qqmusic)：移除引发 `100002` 的两组无效活动查询。累计视频进度缺失时显示「未知」，不再当作 0；保留 2 秒间隔。
- `2026-12-19` 更新 [QQ 音乐 2.0.0](qqmusic.js) · [插件](docs/loon/qqmusic.plugin) · [鲸屿导入](https://Cxs1125.github.io/Loon/#rule/qqmusic)：每轮启动和每次签到、领奖、抽奖前等待 2 秒。只领可领取的奖励，未达标不再报错；同轮去重，累计视频合并展示。旧用户请同时更新重写与定时任务地址，勿重复添加。
- `2026-12-18` 更新 [XClean.js](XClean.js) 至 1.3.0，X 自动翻译恢复：无原生翻译按钮的帖子复用当前页面请求头调用官方 Grok 翻译，译文显示在原文下方（仅内存复用，只发往 X 官方接口）
- `2026-12-18` 新增 [XClean.plugin](docs/loon/XClean.plugin) 与 [XClean.js](XClean.js)，X 网页版去广告与自动翻译：净化广告、复读水评、引流、币圈与高仿账号，外文帖优先点按官方翻译按钮
- `2026-12-18` 修复 [wxnwhchd.js](wxnwhchd.js)，适配皖小能 / 芜湖充换电新接口域名与路径
- `2026-12-17` 新增 [laoniangjiu.js](laoniangjiu.js)，老娘舅中式快餐签到与积分商城，自动获取 CK
- `2026-12-17` 修复 [Didichuxing.plugin](docs/loon/Didichuxing.plugin)，首页 fast/slow 改为字段级净化，修复滴滴搜索页报错
- `2026-12-17` 更新 [wetalk.js](wetalk.js) 与 [pingme.js](pingme.js)，WeTalk / PingMe 每日签到与 5 次视频奖励，自动获取 CK
- `2026-12-17` 更新 [qqmusic.js](qqmusic.js)，QQ音乐签到与全部金币任务，自动获取与刷新 Cookie
- `2026-12-17` 新增 [wytc.js](wytc.js)，芜优停车签到与积分任务，自动获取与刷新 CK
- `2026-12-16` 新增 [XXCD.js](XXCD.js)，星星充电签到与任务，自动获取与刷新 CK
- `2026-12-16` 更新 [Youtube.plugin](docs/loon/Youtube.plugin) 与 yt-auto 三脚本，替换旧版 YouTube 去广告与字幕规则
- `2026-12-15` 新增 [wxnwhchd.js](wxnwhchd.js)，皖小能 / 芜湖充换电自动签到，支持自动获取与刷新 CK
- `2026-12-15` 新增 [LaiChong.js](LaiChong.js)，莱充签到 + 视频 + 分享任务
- `2026-12-14` 新增 [NIO.js](NIO.js)，蔚来签到与惊喜商城
- `2026-12-13` 新增 [GQSH.js](GQSH.js)，锅圈食汇签到与积分任务

## 订阅示例

将 `<文件名>` 替换为上表中的实际文件名：

```text
https://raw.githubusercontent.com/Cxs1125/Loon/main/CalShot.js
https://raw.githubusercontent.com/Cxs1125/Loon/main/TxvideoAD.plugin
```

## 常见问题

**规则不生效？**  
检查 Loon 的 MitM 证书与「重写」开关是否已开启，并确认插件里的 hostname 已加入 MITM；部分 App 使用私有通道或 HTTPDNS，需要配合对应的域名拦截规则。

**签到提示未获取到登录态？**  
首次使用时先关闭再打开对应的 App 或小程序，进入脚本注释指定的页面触发请求即可捕获；成功后凭证保存在本机，之后可关闭抓包。

**更新 App 后脚本失效？**  
App 接口或字段变更可能导致规则失效，以仓库最新版本为准，必要时重新抓包更新。

**会上传账号信息吗？**  
脚本仅在本机 Loon 内运行，登录态保存在本地持久化存储中，不会发送给脚本作者。

## 说明

- 仅供学习与自用，请勿用于商业用途或传播
- 接口变更可能导致脚本失效，失效时以最新抓包结果为准
- 使用前请确认 Loon 已正确配置 MITM、重写与脚本任务

## 相关仓库

- [Reject-AD](https://github.com/Cxs1125/Reject-AD) — 通用广告拦截规则
- [Forward](https://github.com/Cxs1125/Forward) — Forward 播放器榜单组件

## Author

[@Cxs1125](https://github.com/Cxs1125)
