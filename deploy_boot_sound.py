#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
fnOS 开机动画 —— 「声音默认开启」部署脚本

把 fndesk 注入的外部脚本引用
    <script src="https://fndesk.imcq.top/fndesk/BootAnimation/boot-overlay.min.js">
替换为「内联的补丁版脚本」（boot-overlay.sound-on.js）。

为什么内联而不是外链：
  fnOS 的 nginx 在 server 级挂了 auth_request 鉴权网关，未登录时任何静态资源
  都会被 302 到 /_access_code_page（返回 HTML）。开机动画在「登录验证页」也会
  出现，外链脚本在那一页根本取不到 → 内联是唯一可靠方案。

用法（在 NAS 上以 root 运行）：
    python3 deploy_boot_sound.py <补丁脚本路径> <目标文件...>
"""
import re
import os
import shutil
import sys

START = '<!--FN_BOOT_ANIM_START-->'
END = '<!--FN_BOOT_ANIM_END-->'
MARK = 'BOOT_OVERLAY_SOUND_ON'

# 匹配「创建外部 script 标签」的四行
EXT_RE = re.compile(
    r"[ \t]*var s = document\.createElement\('script'\);[ \t]*\r?\n"
    r"[ \t]*s\.src = \"[^\"]+\";[ \t]*\r?\n"
    r"[ \t]*s\.async = true;[ \t]*\r?\n"
    r"[ \t]*document\.head\.appendChild\(s\);[ \t]*\r?\n?"
)


def patch(path, code):
    """给单个 HTML 文件打补丁，返回 (状态, 说明)。"""
    if not os.path.isfile(path):
        return 'MISS', '文件不存在'

    with open(path, 'r', encoding='utf-8', newline='') as f:
        raw = f.read()

    if MARK in raw:
        return 'SKIP', '已打过补丁'

    i = raw.find(START)
    j = raw.find(END)
    if i == -1 or j == -1 or j < i:
        return 'NOMARK', '未找到注入标记'

    block = raw[i:j + len(END)]

    new_block, n = EXT_RE.subn('', block)
    if n != 1:
        return 'BADEXT', '外部脚本片段命中 %d 次（应为 1）' % n

    # 在注入块内最后一个 </script> 之后插入内联脚本
    k = new_block.rfind('</script>')
    if k == -1:
        return 'BADBLK', '注入块内找不到 </script>'

    inline = ('<script>/*! %s — boot-overlay.sound-on.js (inlined) */' % MARK
              + code + '</script>')
    cut = k + len('</script>')
    new_block = new_block[:cut] + inline + new_block[cut:]

    out = raw[:i] + new_block + raw[j + len(END):]

    backup = path + '.bak-sound'
    if not os.path.exists(backup):
        shutil.copy2(path, backup)

    with open(path, 'w', encoding='utf-8', newline='') as f:
        f.write(out)

    return 'OK', '%d -> %d 字节' % (len(raw), len(out))


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 2

    code_path = sys.argv[1]
    targets = sys.argv[2:]

    with open(code_path, 'r', encoding='utf-8') as f:
        code = f.read()

    if 'BOOT_OVERLAY_SOUND_ON' in code:
        print('! 补丁脚本本身含标记，检查是否误传')
        return 2

    print('补丁脚本 %s（%d 字节）' % (code_path, len(code)))
    print('-' * 78)

    rc = 0
    for t in targets:
        status, msg = patch(t, code)
        print('%-9s %-62s %s' % (status, t, msg))
        if status not in ('OK', 'SKIP'):
            rc = 1

    print('-' * 78)
    print('完成。')
    return rc


if __name__ == '__main__':
    sys.exit(main())
