# cosmolee.work — 部署与更新指南

这个文件夹就是完整的网站。日常更新**不需要改代码**：打开 **cosmolee.work/admin**，输入密钥（就是留言板管理用的 ADMIN_TOKEN）即可。

## 后台能做什么

| 栏目 | 内容 |
|---|---|
| 作品项目 | 卡片 → 点进项目：项目图片、在线书图片（分开管理）、阐述（英/俄/中）、设置。拖动卡片调整首页轨道顺序。 |
| 旅途札记 | 原来的 postcards。一张图一张卡，填地点、国家、洲、时间。 |
| 纸上之物 | 首页下方 “printed matter →” 打开的页面：书、明信片等，访客点“写信 / 加微信”来问。 |
| 首页 · 夜间 | 中间的图（白天正面 / 夜间背面）、左下角一句话、致谢。 |
| 关于 · 联系 | 邮箱、微信号、微信二维码、Instagram、小红书、About。 |

- **选了图片就直接上传**：浏览器先压缩到长边 2400px（WebP），4 张同时传，断网会自动重试，失败的图片点一下再传。
- **自动保存**：改完一两秒右上角显示“已保存 ✓”，网站上立刻生效，不需要等重新部署。
- 每次保存都会留一份带日期的旧版本（保存 120 天），需要找回时告诉我。

## 数据放在哪

- 后台上传的图片和保存的内容：Cloudflare **Workers KV** 里的 `cosmo-store`（在 `wrangler.jsonc` 里已经绑定好）。
- `images/` 文件夹和 `content/*.json`：GitHub 里的老图片和最初的内容。后台第一次保存之后，网站以后台保存的内容为准；**之后不要再在 GitHub 里改 `content/*.json`**（改了也不会生效）。

## 改代码时怎么上传

1. 打开 GitHub 仓库 `cosmoolee/cosmo-site`。
2. **Add file → Upload files**，把文件（连同文件夹）拖进去，覆盖同名文件。
3. 点 **Commit changes**。Cloudflare 会自动重新部署，大约 1–2 分钟后生效。

## 密钥

- ADMIN_TOKEN 在 Cloudflare → Workers → cosmo-site → Settings → Variables and Secrets。
- 密钥只自己保存，不要发给任何人。

## 文件说明

| 文件 | 作用 |
|---|---|
| `index.html` 等 `*.html` | 各个页面（shop.html 是“纸上之物”） |
| `assets/site.js` / `assets/style.css` | 网站的动画、夜间模式、文字和样式 |
| `admin/` | 后台 |
| `worker.js` | 服务器：留言板、后台接口、图片防盗链 |
| `wrangler.jsonc` | Cloudflare 设置（KV、D1 数据库） |
