# fnOS 开机动画（飞牛大肥鱼）完整备份 + 声音默认开启补丁

飞牛 fnOS 桌面 / 影视 / 音乐 / 照片 / 分享链接 页面的**开机动画（Boot Animation）**整套素材，
以及一份把「声音」从**默认静音**改成**默认开启**的补丁。

---

## 一、这套动画是怎么来的

fnOS 上的开机动画由第三方应用 **Fndesk（飞牛桌面管理工具）** 提供：

| 项目 | 值 |
|---|---|
| 应用目录 | `/var/apps/fndesk` → `/vol3/@appcenter/fndesk` |
| 后端 | Go 静态编译二进制 `server/fndesk-go`，监听 **9990** |
| 注入方式 | 用正则 `(?s)<!--FN_BOOT_ANIM_START-->.*?<!--FN_BOOT_ANIM_END-->` 替换 HTML 注入块 |
| 官方脚本 | `https://fndesk.imcq.top/fndesk/BootAnimation/boot-overlay.min.js` |
| 官方视频 | `https://fndesk.imcq.top/fndesk/BootAnimation/whale-fantasy-boot.mp4` |

注入点共 **6 个页面**：

```
/usr/trim/www/index.html                              桌面
/usr/trim/www/access-code/index.html                  登录验证页
/usr/trim/www/modules/trim_sharelink/index.html       分享链接
/usr/local/apps/@appcenter/trim.media/static/index.html    影视
/usr/local/apps/@appcenter/trim.music/static/index.html    音乐
/usr/local/apps/@appcenter/trim.photos/static/index.html   照片
```

---

## 二、为什么原版永远没有声音

原版 `boot-overlay.min.js` 里有三处硬编码的「静音」行为：

1. **`<video>` 标签自带 `muted` 属性** —— `autoplay muted preload="auto"`
2. **`function V(){p.muted=!0; ...}`** —— 每次 `play()` 之前都强制静音
3. **声音按钮初始文案 = `soundOff`（"Sound Off"）**

而 Chrome / Edge 的自动播放策略规定：**带声音的自动播放必须有用户手势**，否则 `play()` 直接抛
`NotAllowedError`。原版第 1、2 条把视频锁死在静音态，所以「有声自动播放」永远不会生效 ——
表现就是：动画自动播，但全程无声，必须手动点右下角的声音按钮。

> 补充：原版的 `Z()`（页面任意处点击）其实已经带了解静音逻辑，只是动画会自动播放，
> 用户往往直接等它播完就走了，根本没触发过点击。

---

## 三、补丁做了什么

`patch-boot-overlay.js` 对 minified 源码做 **6 处精确字符串替换**（每处断言命中数必须为 1）：

| # | 位置 | 改动 |
|---|---|---|
| P1 | `<video>` 标签 | `autoplay muted preload="auto"` → `autoplay preload="auto"`（摘掉 `muted`） |
| P2 | `function V()` | 改为**有声优先**；若被浏览器策略拦截（`NotAllowedError`）则退回静音播放并打上 `__sndBlocked` 标记 |
| P3 | 声音按钮模板 | 初始文案 `soundOff` → `soundOn`（反映默认状态） |
| P4 | `function Z()`（点击） | 清除 `__sndBlocked`，让**用户手势内**可以重试有声播放 |
| P5 | `function K()`（touchstart） | 同上，并在移动端触摸时直接解除静音 |
| P6 | 声音按钮 click | 同步 `__sndBlocked`，避免残留阻塞标记 |

### 效果

* 浏览器允许有声自动播放时（该域名已有交互记录 / MEI 达标）→ **动画一开场就有声**
* 浏览器仍在拦截时 → 先静音播，随后用户**第一次点击/触摸**即自动转为有声（无需再找那个小按钮）

### 生成 / 校验

```bash
node patch-boot-overlay.js boot-overlay.min.js boot-overlay.sound-on.js
node --check boot-overlay.sound-on.js
```

产物：`boot-overlay.sound-on.js`（19157 字节，md5 `97d8c9bcfdcf288b8fd56248e6cea121`）

---

## 四、部署到 NAS

### 为什么用「内联」而不是「外链本地文件」

fnOS 的 nginx 在 **server 级**挂了 `auth_request /_access_code_check` 鉴权网关
（`/usr/trim/nginx/conf/conf.d/safe_code_access.conf`）：

* 未登录时，**任何**路径（含 `/assets/`、`/static/`）都会被 `auth_request_unauthorized_redirect`
  打到 `location = /_access_code_page`，返回 HTML（内容是 `/usr/trim/www/access-code/index.html`）
* 而开机动画**在登录验证页也会出现** —— 外链脚本在那一页根本取不到

所以唯一的可靠方案是：**把补丁脚本直接内联进 HTML 注入块**。
（脚本自带 `document.body ? … : document.addEventListener("DOMContentLoaded", t)` 就绪判断，
内联到 `<head>` 完全安全；且脚本内不含 `</script` / `<script` / `<!--`，可安全内嵌。）

### 部署步骤

```bash
# 1. 上传
scp boot-overlay.sound-on.js  root@<NAS>:/tmp/
scp deploy_boot_sound.py     root@<NAS>:/tmp/

# 2. 打补丁（自动备份为 <file>.bak-sound）
python3 /tmp/deploy_boot_sound.py /tmp/boot-overlay.sound-on.js \
  /usr/trim/www/index.html \
  /usr/trim/www/access-code/index.html \
  /usr/trim/www/modules/trim_sharelink/index.html \
  /usr/trim/share/.restore/tow/index.html \
  /usr/trim/share/.restore/tow/access-code/index.html \
  /usr/trim/share/.restore/tow/modules/trim_sharelink/index.html \
  /usr/local/apps/@appcenter/trim.media/static/index.html \
  /usr/local/apps/@appcenter/trim.music/static/index.html \
  /usr/local/apps/@appcenter/trim.photos/static/index.html

# 3. 同步恢复包（关键！见下）
cd /usr/trim/share/.restore/tow
/usr/trim/bin/7zz u ../www.zip index.html access-code/index.html modules/trim_sharelink/index.html
```

### ★ 最容易踩的坑：`/usr/trim/www` 会被自动还原

`/usr/trim/www` 是**开机恢复出来的运行时副本**，来源是 `/usr/trim/share/.restore/`：

```
/usr/trim/share/.restore/tow/     ← 还原源目录
/usr/trim/share/.restore/www.zip  ← 打包副本（开机时解到 www）
```

**只改 `www` 会在几秒内被自动还原回未打补丁的内容。**
必须三处同步：`www`（运行时）、`tow`（还原源）、`www.zip`（打包副本）。

> 实测：改完 `www` 后 2 秒即被覆盖（mtime 倒退回旧值）。
> 正确顺序是 **先更新 `www.zip`，再回填 `www`**。

### 验证

```bash
grep -c BOOT_OVERLAY_SOUND_ON /usr/trim/www/index.html        # 期望 1
curl -s http://127.0.0.1:5666/ -o /tmp/s && wc -c /tmp/s       # 期望 35001（打补丁后的 access-code 页）
```

---

## 五、回滚

```bash
# 单文件回滚
cp <file>.bak-sound <file>

# 恢复包回滚
cp /usr/trim/share/.restore/www.zip.bak-sound /usr/trim/share/.restore/www.zip
```

> ⚠ `/usr/trim/www` 下那 3 份 `.bak-sound` 是从 `www.zip.bak-sound` 里解出来的原始版本
> （www 目录被自动还原时会连带清掉同目录的备份文件）。若它们也丢了，重新执行：
>
> ```bash
> cd /tmp && /usr/trim/bin/7zz x /usr/trim/share/.restore/www.zip.bak-sound \
>   index.html access-code/index.html modules/trim_sharelink/index.html -y
> install -m 644 /tmp/index.html /usr/trim/www/index.html.bak-sound
> install -m 644 /tmp/access-code/index.html /usr/trim/www/access-code/index.html.bak-sound
> install -m 644 /tmp/modules/trim_sharelink/index.html \
>   /usr/trim/www/modules/trim_sharelink/index.html.bak-sound
> ```
>
> 回滚后同样要**重新回填 `www`**（www 会被自动还原源覆盖）。

---

## 六、注意事项

* **在 Fndesk 设置里改动开机动画会重新注入**，从而覆盖本补丁。
  重新注入后重新执行一次「四、部署步骤」即可。
* fnOS 系统升级 / Fndesk 应用升级可能覆盖 `www.zip` 与应用静态文件，同理需重跑部署。
* 视频素材 `whale-fantasy-boot.mp4` 仍从 fndesk 官方 CDN 加载（`fndesk.imcq.top` 解析到阿里云 `47.107.111.255`），
  本仓库已留一份本地副本，可自行改为本地托管。
* 声音能否在一开始就响，取决于浏览器的自动播放策略：
  用户在该域名下有过交互 / 媒体参与度达标时才会直接有声，否则首次点击/触摸后自动转有声。

---

## 七、文件清单

| 文件 | 说明 |
|---|---|
| `boot-overlay.min.js` | Fndesk 官方原版渲染脚本（18811 字节，md5 `437226cf72ac093930410330cfcd0a21`） |
| `boot-overlay.sound-on.js` | 声音默认开启补丁版（19157 字节，md5 `97d8c9bcfdcf288b8fd56248e6cea121`） |
| `patch-boot-overlay.js` | 补丁生成器（6 处精确替换，带命中数断言） |
| `deploy_boot_sound.py` | NAS 部署脚本（自动备份、幂等、可重复执行） |
| `whale-fantasy-boot.mp4` | 开机动画视频素材（8391471 字节，含音轨） |
| `examples/index.original.html` | 注入块原始 HTML 样例（未打补丁） |

---

## 八、致谢与许可

原版 `boot-overlay.min.js` 与 `whale-fantasy-boot.mp4` 版权归 **Fndesk（飞牛桌面管理工具）** 作者所有，
本仓库仅作个人备份与二次修改使用。补丁部分（`patch-boot-overlay.js` / `deploy_boot_sound.py`）
为自行编写。
