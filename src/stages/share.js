// 收尾阶段：贺卡（打字机动画）→ 成品动图（雪花 + 旋转）→ 导出 GIF / 视频。
import { ui } from '../ui.js';
import { sfx } from '../core/audio.js';
import { RATIOS, CARD_STYLES, LOOP_SEC, GIF_FPS, GIF_FRAMES } from '../share/showcase.js';
import { encodeGIF, encodeVideo, recordVideo, downloadBlob, pickVideoMime } from '../share/exporter.js';
import { attachCard, captureApple, addToCollection, saveCardAnim } from '../collection.js';

const CPS = 14; // 打字速度：字 / 秒

// 把当前定稿的贺卡（样式 + 文字 + 背景角度 / 大小）合成一张清晰的小图，挂到图鉴里这颗苹果糖的收藏上
// （动图还在生成或浏览器不支持时，先用它垫着 / 兜底）
export function saveCardSnapshot(g) {
  try {
    if (!g.collectionId || !g.showcase) return null;
    const sc = g.showcase;
    sc.frame(0, { fullText: true });
    const src = g.canvas2d;
    const k = Math.min(1, 1080 / Math.max(src.width, src.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(src.width * k));
    c.height = Math.max(1, Math.round(src.height * k));
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/webp', 0.9);
    attachCard(g.collectionId, url);
    return url;
  } catch (err) {
    console.error(err);
    return null;
  }
}

// 把图鉴里的贺卡做成循环动图（和导出的 GIF 同一套画面，分辨率更高）：逐帧渲染编码后存进 IndexedDB。
// 编码期间当前阶段的实时预览会停一下（g.cardAnimPromise 为真时 update 不抢画布），编完接着播
export function startCardAnim(g) {
  if (!g || !g.collectionId || !g.showcase) return Promise.resolve(null);
  if (g.cardAnimPromise) return g.cardAnimPromise;
  const id = g.collectionId;
  const sc = g.showcase;
  const R = sc.ratio;
  const width = Math.round((R.gifW * 1.5) / 2) * 2; // 9:16 → 540×960，比导出的 GIF 更清晰
  const height = Math.round((R.gifH * 1.5) / 2) * 2;
  g.cardAnimPromise = (async () => {
    try {
      await new Promise((r) => setTimeout(r, 80)); // 先让界面切到导出页 / 提示弹出来
      const blob = await encodeGIF({
        source: g.canvas2d,
        width,
        height,
        frames: GIF_FRAMES,
        fps: GIF_FPS,
        renderFrame: async (i) => sc.frame(i / GIF_FPS, { fullText: true }),
      });
      await saveCardAnim(id, blob);
      return blob;
    } catch (err) {
      console.error('[图鉴] 生成贺卡动图失败', err);
      return null;
    } finally {
      g.cardAnimPromise = null;
      // 动图编完，实时预览从「全文已显示」接着播，不再重新打字
      const ex = g.stages && g.stages.export;
      if (ex) ex.typed = 999;
      sc.t0 = g.time;
    }
  })();
  return g.cardAnimPromise;
}

// 把做好的成品收进图鉴（连同此刻定稿的贺卡图 + 循环动图）：整颗苹果糖和装杯路线都收；
// 同一颗糖只收一次，之后再次调用只更新贺卡图。在「编辑完贺卡、点生成动图进入导出之前」触发
export function collectCurrent(g, withCard = true) {
  try {
    if (!g) return;
    if (g.collectionId) {
      if (withCard && !g.cardAnimPromise) saveCardSnapshot(g);
      return;
    }
    const shot = captureApple(g);
    if (!shot) {
      console.error('[图鉴] 没能渲染出成品缩略图');
      ui.toast('加入图鉴失败：没能截到成品');
      return;
    }
    const id = addToCollection(shot);
    if (!id) {
      console.error('[图鉴] 写入本地存储失败');
      ui.toast('加入图鉴失败：浏览器不允许保存本地数据');
      return;
    }
    g.collectionId = id;
    if (withCard) {
      saveCardSnapshot(g);
      startCardAnim(g); // 后台把贺卡做成循环动图，回首页点开就是会动的
    }
    ui.toast('苹果糖已加入图鉴', 2600);
  } catch (err) {
    console.error(err);
    ui.toast('加入图鉴失败');
  }
}

export function makeShareStages() {
  return {
    // ---------- 7 · 贺卡 ----------
    card: {
      async enter(g) {
        g.busy = true;
        g.setStep('card');
        ui.guide('写一张贺卡');
        g.enterShowcase();
        const sc = g.showcase;
        ui.setPanel(
          `<div class="chips">${CARD_STYLES.map((s) => `<button class="chip${s.id === sc.card.style ? ' on' : ''}" data-style="${s.id}">${s.name}</button>`).join('')}</div>` +
            `<div class="range-row" style="margin-top:10px"><span>背景角度</span><input type="range" id="bg" min="-90" max="90" step="1" value="${Math.round(sc.az)}"></div>` +
            `<div class="range-row" style="margin-top:6px"><span>苹果糖大小</span><input type="range" id="zoom" min="0.6" max="1.9" step="0.02" value="${sc.zoom}"></div>` +
            `<div class="field-row" style="margin-top:10px">` +
            `<div class="field"><label for="f-to">To</label><input id="f-to" type="text" maxlength="12" placeholder="收卡的人"></div>` +
            `<div class="field"><label for="f-from">From</label><input id="f-from" type="text" maxlength="12" placeholder="你的名字"></div></div>` +
            `<div class="field"><label for="f-text">祝福</label><textarea id="f-text" maxlength="48" placeholder="写点什么…"></textarea></div>` +
            `<button class="btn primary block big" id="go">生成动图 →</button>`,
        );
        const to = document.getElementById('f-to');
        const from = document.getElementById('f-from');
        const text = document.getElementById('f-text');
        to.value = sc.card.to;
        from.value = sc.card.from;
        text.value = sc.card.text;
        this.typed = 0;
        to.addEventListener('input', () => {
          sc.card.to = to.value.trim();
          this.typed = 0;
        });
        from.addEventListener('input', () => {
          sc.card.from = from.value.trim();
          this.typed = 0;
        });
        text.addEventListener('input', () => {
          sc.card.text = text.value;
          this.typed = 0;
          sfx.tick();
        });
        ui.all('[data-style]').forEach((b) =>
          b.addEventListener('click', () => {
            sc.card.style = b.dataset.style;
            ui.all('[data-style]').forEach((x) => x.classList.toggle('on', x === b));
            sfx.pop();
          }),
        );
        const bg = document.getElementById('bg');
        bg.addEventListener('input', () => sc.setAz(Number(bg.value)));
        // 镜头拉近 / 拉远：控制苹果糖（或杯子）在画面里的大小
        const zoom = document.getElementById('zoom');
        zoom.addEventListener('input', () => sc.setZoom(Number(zoom.value)));
        this.bindDrag(g, bg);
        ui.on('#go', 'click', () => {
          collectCurrent(g); // 编辑完贺卡、进入导出之前，先把成品和这张贺卡收进图鉴（有文字提示）
          g.goto('export');
        });
        g.layout2d();
      },

      // 在成品照上按住左键左右拖：转背景（触屏上单指拖也可以）
      bindDrag(g, slider) {
        const cv = g.canvas2d;
        let x0 = null;
        cv.addEventListener('contextmenu', (e) => e.preventDefault());
        cv.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return; // 只认左键
          e.preventDefault();
          x0 = e.clientX;
          cv.setPointerCapture(e.pointerId);
        });
        cv.addEventListener('pointermove', (e) => {
          if (x0 == null) return;
          g.showcase.setAz(g.showcase.az - (e.clientX - x0) * 0.4);
          x0 = e.clientX;
          if (slider) slider.value = String(Math.round(g.showcase.az));
        });
        const end = () => (x0 = null);
        cv.addEventListener('pointerup', end);
        cv.addEventListener('pointercancel', end);
      },
      update(g, dt) {
        if (g.cardAnimPromise) return; // 正在编码图鉴动图：画布交给编码器逐帧驱动
        this.typed += dt * CPS;
        g.showcase.frame(g.time - g.showcase.t0, { typed: this.typed });
      },
    },

    // ---------- 8 · 动图导出 ----------
    export: {
      async enter(g) {
        g.setStep('export');
        ui.guide('导出动图，发到社交平台');
        const sc = g.showcase;
        const canVideo = Boolean(window.VideoEncoder) || Boolean(pickVideoMime());
        ui.setPanel(
          ui.seg(Object.entries(RATIOS).map(([id, r]) => ({ v: id, name: r.name })), sc.ratioId) +
            `<div class="row" style="margin-top:10px"><button class="btn primary grow" id="gif">导出 GIF</button>` +
            `<button class="btn red grow" id="mp4"${canVideo ? '' : ' disabled'}>导出视频</button></div>` +
            `<div class="progress" id="prog" hidden><i></i></div><div id="out"></div>` +
            `<div class="row" style="margin-top:10px"><button class="btn ghost block" id="again">再做一个</button></div>` +
            (canVideo ? '' : `<p class="hint">当前浏览器不支持视频录制，只能导出 GIF。</p>`),
        );
        ui.bindSeg((v) => {
          if (this.exporting || g.cardAnimPromise) return; // 编码图鉴动图时别换比例，画面会串
          sc.setRatio(v);
          sfx.pop();
        });
        ui.on('#gif', 'click', () => this.exportGif(g));
        ui.on('#mp4', 'click', () => this.exportVideo(g));
        ui.on('#again', 'click', async () => {
          if (g.cardAnimPromise) {
            ui.toast('正在保存图鉴动图…', 6000);
            await g.cardAnimPromise;
          }
          location.reload();
        });
        this.exporting = false;
        this.encoding = false;
        this.typed = 0;
        sc.t0 = g.time;
        g.layout2d();
        // 准备导出贺卡时收进图鉴：把苹果糖单独渲染成透明底缩略图存进去，并把此刻定稿的贺卡图挂上
        collectCurrent(g);
      },

      update(g, dt) {
        if (this.encoding || g.cardAnimPromise) return; // 导出 / 图鉴动图编码时由编码器逐帧驱动；视频录制要继续实时预览
        this.typed += dt * CPS;
        g.showcase.frame(g.time - g.showcase.t0, { typed: this.typed });
      },

      progress(p) {
        const bar = document.querySelector('#prog i');
        if (bar) bar.style.width = `${Math.round(p * 100)}%`;
      },

      async exportGif(g) {
        if (this.exporting) return;
        if (g.cardAnimPromise) await g.cardAnimPromise; // 图鉴动图编完再导出，别抢同一张画布
        if (this.exporting) return;
        this.exporting = this.encoding = true;
        const sc = g.showcase;
        const R = sc.ratio;
        const prog = document.getElementById('prog');
        prog.hidden = false;
        this.progress(0);
        sfx.sparkle();
        try {
          const blob = await encodeGIF({
            source: g.canvas2d,
            width: R.gifW,
            height: R.gifH,
            frames: GIF_FRAMES,
            fps: GIF_FPS,
            renderFrame: async (i) => sc.frame(i / GIF_FPS, { fullText: true }),
            onProgress: (p) => this.progress(p),
          });
          this.showResult(g, blob, `apple-candy-${sc.ratioId.replace(':', 'x')}.gif`, 'GIF');
          sfx.ding();
        } catch (err) {
          console.error(err);
          ui.toast('导出失败：' + (err && err.message ? err.message : err));
        }
        prog.hidden = true;
        this.exporting = this.encoding = false;
      },

      // 视频：逐帧编码 MP4（打字机 + 一圈旋转）；不支持 WebCodecs 的浏览器回退到实时录制
      async exportVideo(g) {
        if (this.exporting) return;
        if (g.cardAnimPromise) await g.cardAnimPromise; // 同上
        if (this.exporting) return;
        const sc = g.showcase;
        const R = sc.ratio;
        const prog = document.getElementById('prog');
        const fps = 30;
        const live = !(window.VideoEncoder && window.VideoFrame); // 没有 WebCodecs 就实时录制
        this.exporting = true;
        this.encoding = !live;
        prog.hidden = false;
        this.progress(0);
        sfx.sparkle();
        try {
          let blob, ext;
          if (!live) {
            blob = await encodeVideo({
              source: g.canvas2d,
              width: R.w,
              height: R.h,
              frames: Math.round(LOOP_SEC * fps),
              fps,
              renderFrame: async (i) => sc.frame(i / fps, { typed: (i / fps) * CPS }),
              onProgress: (p) => this.progress(p),
            });
            ext = 'mp4';
          } else {
            sc.t0 = g.time;
            this.typed = 0;
            const timer = setInterval(() => this.progress(Math.min(1, (g.time - sc.t0) / LOOP_SEC)), 100);
            const rec = await recordVideo(g.canvas2d, { fps, seconds: LOOP_SEC });
            clearInterval(timer);
            blob = rec.blob;
            ext = rec.mime.includes('mp4') ? 'mp4' : 'webm';
          }
          this.showResult(g, blob, `apple-candy-${sc.ratioId.replace(':', 'x')}.${ext}`, ext.toUpperCase());
          sfx.ding();
        } catch (err) {
          console.error(err);
          ui.toast('导出失败：' + (err && err.message ? err.message : err));
        }
        prog.hidden = true;
        this.exporting = this.encoding = false;
      },

      // 贺卡上的祝福文案，复制 / 分享时一起带上
      shareText(g) {
        const c = (g.showcase && g.showcase.card) || {};
        const to = (c.to || '').trim();
        const text = (c.text || '').trim() || '圣诞快乐，愿你甜一整年';
        const from = (c.from || '').trim();
        return `${to ? `To: ${to}\n` : ''}${text}${from ? `\nFrom: ${from}` : ''}`;
      },

      showResult(g, blob, name, label) {
        const url = downloadBlob(blob, name); // 先自动下载一次
        const out = document.getElementById('out');
        out.textContent = '';
        const row = document.createElement('div');
        row.className = 'result';
        if (label === 'GIF') {
          const img = new Image();
          img.src = url;
          img.alt = '导出的动图预览';
          row.appendChild(img);
        }
        const meta = document.createElement('div');
        meta.className = 'meta';
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.textContent = `保存 ${label}（${(blob.size / 1048576).toFixed(1)} MB）`;
        meta.append(a);

        // 分享：手机上调起系统分享面板（里面能选微信好友、小红书等）；不支持的浏览器只给保存
        const shareText = this.shareText(g);
        const file = new File([blob], name, { type: blob.type || (label === 'GIF' ? 'image/gif' : 'video/mp4') });
        let canShare = false;
        try {
          canShare = typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
        } catch (err) {
          canShare = false;
        }
        const actions = document.createElement('div');
        actions.className = 'row wrap';
        actions.style.marginTop = '6px';
        if (canShare) {
          const shareBtn = document.createElement('button');
          shareBtn.className = 'btn primary sm';
          shareBtn.type = 'button';
          shareBtn.textContent = '分享给微信好友 / 小红书';
          shareBtn.addEventListener('click', async () => {
            try {
              await navigator.share({ files: [file], title: '圣诞苹果糖贺卡', text: shareText });
              sfx.pop();
            } catch (err) {
              if (err && err.name !== 'AbortError') ui.toast('分享失败：' + (err && err.message ? err.message : err)); // 用户自己取消不算失败
            }
          });
          actions.appendChild(shareBtn);
        } else {
          const saveBtn = document.createElement('button');
          saveBtn.className = 'btn primary sm';
          saveBtn.type = 'button';
          saveBtn.textContent = '保存到本地';
          saveBtn.addEventListener('click', () => {
            downloadBlob(blob, name);
            ui.toast('已保存，去微信或小红书里发吧');
          });
          actions.appendChild(saveBtn);
        }
        const copyBtn = document.createElement('button');
        copyBtn.className = 'btn ghost sm';
        copyBtn.type = 'button';
        copyBtn.textContent = '复制祝福文案';
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(shareText);
            ui.toast('祝福文案已复制，去聊天或笔记里粘贴吧');
            sfx.pop();
          } catch (err) {
            ui.toast('复制失败，请手动长按选择');
          }
        });
        actions.appendChild(copyBtn);
        meta.append(actions, document.createElement('br'), document.createTextNode('已自动下载一次；手机上也可以长按图片保存。'));
        row.appendChild(meta);
        out.appendChild(row);
      },
    },
  };
}
