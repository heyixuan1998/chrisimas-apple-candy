// 导出：GIF（gifenc 编码）与视频（WebCodecs 逐帧编码 MP4；旧浏览器回退到 MediaRecorder 实时录制）。
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { makeCanvas } from '../core/util.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

// renderFrame(i): 把第 i 帧画到 source 画布上
export async function encodeGIF({ source, width, height, frames, fps, renderFrame, onProgress }) {
  const small = makeCanvas(width, height);
  const sg = small.getContext('2d', { willReadFrequently: true });
  const snap = async (i) => {
    await renderFrame(i);
    sg.drawImage(source, 0, 0, width, height);
    return sg.getImageData(0, 0, width, height).data;
  };

  // 先抽几帧算一张全局调色板，避免逐帧换色导致的闪烁
  const samples = [];
  const step = Math.max(1, Math.floor(frames / 6));
  for (let i = 0; i < frames; i += step) {
    const d = await snap(i);
    for (let j = 0; j < d.length; j += 4 * 5) samples.push(d[j], d[j + 1], d[j + 2]);
    await tick();
  }
  const palette = quantize(new Uint8Array(samples), 256, { format: 'rgb565' });

  const enc = GIFEncoder();
  for (let i = 0; i < frames; i++) {
    const data = await snap(i);
    const index = applyPalette(data, palette, 'rgb565');
    enc.writeFrame(index, width, height, { palette, delay: 1000 / fps, repeat: 0 });
    if (onProgress) onProgress((i + 1) / frames);
    await tick();
  }
  enc.finish();
  return new Blob([enc.bytes()], { type: 'image/gif' });
}

export function pickVideoMime() {
  if (!window.MediaRecorder) return null;
  const types = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return types.find((t) => MediaRecorder.isTypeSupported(t)) || null;
}

// 逐帧编码 H.264 MP4：不依赖实时帧率，慢设备上也是稳定的 30fps
export async function encodeVideo({ source, width, height, frames, fps, renderFrame, onProgress }) {
  let config = null;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.420028']) {
    const c = { codec, width, height, bitrate: 8e6, framerate: fps };
    if ((await VideoEncoder.isConfigSupported(c)).supported) {
      config = c;
      break;
    }
  }
  if (!config) throw new Error('当前浏览器不支持 H.264 编码');
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width, height }, fastStart: 'in-memory' });
  let failure = null;
  const enc = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => (failure = e),
  });
  enc.configure(config);
  const us = 1e6 / fps;
  for (let i = 0; i < frames; i++) {
    if (failure) throw failure;
    await renderFrame(i);
    const frame = new VideoFrame(source, { timestamp: Math.round(i * us), duration: Math.round(us) });
    enc.encode(frame, { keyFrame: i % fps === 0 });
    frame.close();
    while (enc.encodeQueueSize > 4) await tick();
    if (onProgress) onProgress((i + 1) / frames);
    await tick();
  }
  await enc.flush();
  if (failure) throw failure;
  muxer.finalize();
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}

// 实时录制 canvas 一段时长（需要预览循环持续往 canvas 上画）
export function recordVideo(canvas, { fps = 30, seconds = 5 } = {}) {
  return new Promise((resolve, reject) => {
    const mime = pickVideoMime();
    if (!mime || !canvas.captureStream) {
      reject(new Error('当前浏览器不支持视频录制'));
      return;
    }
    const stream = canvas.captureStream(fps);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8e6 });
    const chunks = [];
    rec.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
    rec.onerror = () => reject(new Error('录制失败'));
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      resolve({ blob: new Blob(chunks, { type: mime.split(';')[0] }), mime: mime.split(';')[0] });
    };
    rec.start();
    setTimeout(() => rec.stop(), seconds * 1000);
  });
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return url;
}
