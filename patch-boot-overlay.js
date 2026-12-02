#!/usr/bin/env node
/**
 * fnOS 开机动画 —— 「声音默认开启」补丁生成器
 *
 * 背景：
 *   fndesk-go 把 https://fndesk.imcq.top/fndesk/BootAnimation/boot-overlay.min.js
 *   注入到 6 个 HTML 页面。原版脚本里有三处硬编码「静音」行为：
 *     1) <video ... autoplay muted preload="auto">   —— 标签自带 muted
 *     2) function V(){p.muted=!0; ...}                —— 每次 play() 前强制静音
 *     3) 声音按钮初始文案 = soundOff ("Sound Off")
 *   因此 Chrome/Edge 的「有声自动播放」策略永远不会生效。
 *
 * 本脚本对 minified 源码做 6 处精确字符串替换，每处断言命中数必须为 1。
 *
 * 用法：node patch-boot-overlay.js <输入.min.js> <输出.js>
 */
const fs = require('fs');
const path = require('path');

const IN = process.argv[2];
const OUT = process.argv[3];
if (!IN || !OUT) {
  console.error('用法: node patch-boot-overlay.js <输入.min.js> <输出.js>');
  process.exit(1);
}

let src = fs.readFileSync(IN, 'utf8');

/**
 * @param {string} label 补丁名
 * @param {string} from  原串（必须在源文件中恰好出现 1 次）
 * @param {string} to    新串
 */
function patch(label, from, to) {
  const count = src.split(from).length - 1;
  if (count !== 1) {
    console.error(`✗ [${label}] 命中 ${count} 次（应为 1 次），终止。`);
    console.error(`  原串: ${from.slice(0, 120)}`);
    process.exit(1);
  }
  src = src.replace(from, to);
  console.log(`✓ [${label}] 命中 1 次`);
}

// ─────────────────────────────────────────────────────────────
// P1 移除 <video> 标签上的 muted 属性
//    让浏览器在 HTML 解析阶段就尝试「有声自动播放」
// ─────────────────────────────────────────────────────────────
patch(
  'P1 video 标签去 muted',
  'autoplay muted preload="auto"',
  'autoplay preload="auto"'
);

// ─────────────────────────────────────────────────────────────
// P2 重写播放函数 V()：有声优先，被策略拦截后退回静音
//    __sndBlocked 标记「当前无用户手势、有声播放被拒」
// ─────────────────────────────────────────────────────────────
patch(
  'P2 V() 有声优先',
  'function V(){p.muted=!0;var e=p.play();e&&e.catch&&e.catch(function(){})}',
  'function V(){' +
    'var e;' +
    'if(p.__sndBlocked){' +
      'p.muted=!0;' +
      'e=p.play();' +
      'e&&e.catch&&e.catch(function(){});' +
      'y&&(y.textContent=v);' +
      'return' +
    '}' +
    'p.muted=!1;' +
    'e=p.play();' +
    'e&&e.then&&e.then(function(){y&&(y.textContent=g)}),' +
    'e&&e.catch&&e.catch(function(){' +
      'p.__sndBlocked=!0;' +
      'p.muted=!0;' +
      'var t=p.play();' +
      't&&t.catch&&t.catch(function(){});' +
      'y&&(y.textContent=v)' +
    '})' +
  '}'
);

// ─────────────────────────────────────────────────────────────
// P3 声音按钮初始文案：Sound Off → Sound On（反映默认状态）
// ─────────────────────────────────────────────────────────────
patch(
  'P3 按钮初始文案',
  '\'+r(v)+"</button>"',
  '\'+r(g)+"</button>"'
);

// ─────────────────────────────────────────────────────────────
// P4 Z()：页面点击时清除 __sndBlocked，允许在用户手势内重试有声播放
// ─────────────────────────────────────────────────────────────
patch(
  'P4 Z() 手势重置',
  'function Z(){p.paused&&V(),p.muted&&(p.muted=!1,y&&(y.textContent=g)),U()}',
  'function Z(){p.__sndBlocked=!1,p.paused&&V(),p.muted&&(p.muted=!1,y&&(y.textContent=g)),U()}'
);

// ─────────────────────────────────────────────────────────────
// P5 K()：touchstart 同样清除标记并解除静音（移动端）
// ─────────────────────────────────────────────────────────────
patch(
  'P5 K() 手势解静音',
  'function K(){p.paused&&V()}',
  'function K(){p.__sndBlocked=!1,p.paused&&V(),p.muted&&(p.muted=!1,y&&(y.textContent=g))}'
);

// ─────────────────────────────────────────────────────────────
// P6 手动点声音按钮时同步 __sndBlocked，避免残留阻塞标记
// ─────────────────────────────────────────────────────────────
patch(
  'P6 按钮切换同步',
  'p.muted=!p.muted,y.textContent=p.muted?v:g',
  'p.__sndBlocked=!1,p.muted=!p.muted,y.textContent=p.muted?v:g'
);

fs.writeFileSync(OUT, src, 'utf8');

const md5 = require('crypto').createHash('md5').update(src).digest('hex');
console.log(`\n✓ 已生成 ${OUT}`);
console.log(`  大小 ${src.length} 字节   md5 ${md5}`);
console.log(`  相对源文件 ${src.length - fs.readFileSync(IN).length >= 0 ? '+' : ''}${src.length - fs.readFileSync(IN).length} 字节`);
