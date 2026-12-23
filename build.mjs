// 打包脚本：把 src/ 打成单个 dist/index.html（双击即可运行，无需服务器）。
//   node build.mjs           生产构建
//   node build.mjs --serve   本地调试：http://localhost:5173 （每次刷新自动重新打包）
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const serve = process.argv.includes('--serve');
const port = Number(process.env.PORT) || 5173;

async function bundle() {
  const res = await build({
    entryPoints: [path.join(root, 'src/main.js')],
    bundle: true,
    format: 'iife',
    minify: !serve,
    write: false,
    target: ['es2020'],
    loader: { '.jpg': 'dataurl', '.webp': 'dataurl', '.mp3': 'dataurl', '.mp4': 'dataurl' }, // 选项栏缩略图、贴纸素材、背景音乐、首页背景视频直接打进单文件
    legalComments: 'none',
    logLevel: 'warning',
  });
  const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const css = await readFile(path.join(root, 'src/style.css'), 'utf8');
  const tpl = await readFile(path.join(root, 'src/index.html'), 'utf8');
  // 主屏幕 / 标签页图标：直接内联成 data URL，单文件也能用
  const icon = `data:image/png;base64,${(await readFile(path.join(root, 'src/assets/icon.png'))).toString('base64')}`;
  const html = tpl
    .replaceAll('__ICON__', () => icon)
    .replace('/*__CSS__*/', () => css)
    .replace('/*__JS__*/', () => js);
  await mkdir(path.join(root, 'dist'), { recursive: true });
  await writeFile(path.join(root, 'dist/index.html'), html);
  return html;
}

if (serve) {
  createServer(async (req, res) => {
    try {
      const html = await bundle();
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(html);
    } catch (err) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(String(err && err.stack ? err.stack : err));
    }
  }).listen(port, () => console.log(`dev server: http://localhost:${port}`));
} else {
  await bundle();
  console.log('built -> dist/index.html');
}
