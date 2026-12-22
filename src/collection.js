// 图鉴：把做好的苹果糖单独渲染成透明底缩略图（去掉背景），存到本地，首页图鉴面板里按格子展示。
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const KEY = 'apple-candy-collection';
const SLOTS = 9; // 图鉴面板里 3×3 个格子
const RENDER = 420; // 离屏渲染的边长（像素）
const MAX_SIDE = 256; // 存下来的缩略图最长边

// 读已收藏的苹果糖：每条是 { id, apple, card }，apple 是抠好背景的苹果糖缩略图，
// card 是当时定稿的贺卡图（导出前存进来，点图鉴里的苹果糖就能看回那张贺卡）；最早的在最前
export function loadCollection() {
  try {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch (e) {
      /* 本地存储被禁用时看 sessionStorage 兜底 */
    }
    if (!raw) {
      try {
        raw = sessionStorage.getItem(KEY);
      } catch (e) {
        /* 两种存储都读不到就当没有收藏 */
      }
    }
    const list = JSON.parse(raw || '[]');
    if (!Array.isArray(list)) return [];
    return list
      .map((it) => (typeof it === 'string' ? { id: null, apple: it, card: null } : it)) // 兼容旧版只存了缩略图字符串的数据
      .filter((it) => it && typeof it.apple === 'string');
  } catch (e) {
    return [];
  }
}

// 写进 localStorage（图鉴的主存储）；写不进去返回 false
function writeLocal(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch (e) {
    return false; // 配额满 / 隐私模式 / 被禁用
  }
}

// 写回收藏：localStorage 为主，同时镜像一份到 sessionStorage 兜底；都写不进去返回 false
function saveCollection(list) {
  const raw = JSON.stringify(list);
  let ok = false;
  try {
    localStorage.setItem(KEY, raw);
    ok = true;
  } catch (e) {
    /* 下面再试 sessionStorage */
  }
  try {
    sessionStorage.setItem(KEY, raw);
    ok = true;
  } catch (e) {
    /* 两种存储都写不进去 */
  }
  return ok;
}

// 收一张新图进图鉴：格子满了就把最早的那张挤掉；返回这条收藏的 id，之后用来挂上贺卡图。
// 存不进去（配额满等）时继续挤掉更早的再试，全失败返回 null 让调用方给提示
export function addToCollection(appleUrl) {
  const id = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const list = loadCollection();
  list.push({ id, apple: appleUrl, card: null });
  while (list.length > SLOTS) list.shift();
  while (list.length && !writeLocal(list)) list.shift();
  if (!list.some((it) => it.id === id)) return null;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(list));
  } catch (e) {
    /* 镜像失败不影响主存储 */
  }
  pruneCardAnims(list.map((it) => it.id).filter(Boolean)); // 被挤掉的旧收藏，顺带清掉它的贺卡动图
  return id;
}

// 把定稿的贺卡图挂到这条收藏上（找不到 id 就挂到最新的一条）
export function attachCard(id, cardUrl) {
  if (!id || !cardUrl) return false;
  const list = loadCollection();
  const entry = list.find((it) => it.id === id) || list[list.length - 1];
  if (!entry) return false;
  entry.card = cardUrl;
  return saveCollection(list);
}

// ---------- 贺卡动图（GIF）存在 IndexedDB：体积大，不占 localStorage 配额 ----------
const DB_NAME = 'apple-candy-media';
const STORE = 'cards';
let dbPromise = null;

function openDB() {
  if (!window.indexedDB) return Promise.reject(new Error('no indexedDB'));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

// 存一条收藏的贺卡动图（blob）；存不了返回 false（不影响静态贺卡）
export async function saveCardAnim(id, blob) {
  if (!id || !blob) return false;
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ id, blob });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return true;
  } catch (e) {
    return false;
  }
}

// 读一条收藏的贺卡动图；没有返回 null
export async function loadCardAnim(id) {
  if (!id) return null;
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(id);
      req.onsuccess = () => resolve((req.result && req.result.blob) || null);
      req.onerror = () => resolve(null);
    });
  } catch (e) {
    return null;
  }
}

// 只保留还在图鉴里的收藏的动图，清掉被挤掉的
export async function pruneCardAnims(keepIds) {
  try {
    const db = await openDB();
    const keep = new Set(keepIds);
    await new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      const req = tx.objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) return;
        if (!keep.has(cur.key)) cur.delete();
        cur.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch (e) {
    /* 清理失败不影响使用 */
  }
}

// 离屏渲染器：透明底、和主场景一样的灯光 / 环境，只渲染苹果糖本身
let rig = null;
function getRig() {
  if (rig) return rig;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(RENDER, RENDER, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();
  scene.background = null; // 不画背景 = 抠掉背景
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.85;
  const key = new THREE.DirectionalLight(0xfff0de, 2.3);
  key.position.set(-4.4, 6.5, 4.2);
  const fill = new THREE.HemisphereLight(0xfff6ea, 0xd8c8b0, 0.5);
  const rim = new THREE.DirectionalLight(0xffffff, 0.6);
  rim.position.set(3, 3.5, -4);
  scene.add(key, fill, rim);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  rig = { renderer, scene, camera };
  return rig;
}

// 把当前做好的成品单独渲染一张透明底图：整颗路线画苹果糖主体（不画竹签），装杯路线画整只杯子（不画杯底阴影）；
// 临时移进离屏场景，裁掉透明边，缩到 256 以内
export function captureApple(g) {
  const isCup = g.state.path === 'cup';
  const grp = isCup ? g.cup.group : g.apple.group;
  const parent = grp.parent;
  if (!parent) return null;
  const pos = grp.position.clone();
  const rot = grp.rotation.clone();
  const stick = isCup ? null : g.apple.stick;
  const stickShown = stick ? stick.visible : false;
  const cupShadow = isCup ? g.cupShadow : null;
  const cupShadowShown = cupShadow ? cupShadow.visible : false;
  const { renderer, scene, camera } = getRig();

  parent.remove(grp);
  grp.position.set(0, 0, 0);
  grp.rotation.set(0, 0, 0);
  if (stick) stick.visible = false;
  if (cupShadow) cupShadow.visible = false;
  scene.add(grp);
  let dataUrl = null;
  try {
    scene.updateMatrixWorld(true);
    const sphere = new THREE.Box3().setFromObject(grp).getBoundingSphere(new THREE.Sphere());
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const dist = (sphere.radius / Math.sin(fov / 2)) * 1.03;
    const az = THREE.MathUtils.degToRad(20);
    const el = THREE.MathUtils.degToRad(10);
    camera.position.set(
      sphere.center.x + Math.sin(az) * Math.cos(el) * dist,
      sphere.center.y + Math.sin(el) * dist,
      sphere.center.z + Math.cos(az) * Math.cos(el) * dist
    );
    camera.lookAt(sphere.center);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);

    // 读回像素、按不透明区域裁边、缩小导出
    const src = renderer.domElement;
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(src, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        if (d[(y * c.width + x) * 4 + 3] > 12) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < x0) return null; // 什么都没画出来
    const pad = 6;
    x0 = Math.max(0, x0 - pad);
    y0 = Math.max(0, y0 - pad);
    x1 = Math.min(c.width - 1, x1 + pad);
    y1 = Math.min(c.height - 1, y1 + pad);
    const cw = x1 - x0 + 1;
    const ch = y1 - y0 + 1;
    const k = Math.min(1, MAX_SIDE / Math.max(cw, ch));
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(cw * k));
    out.height = Math.max(1, Math.round(ch * k));
    const octx = out.getContext('2d');
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(c, x0, y0, cw, ch, 0, 0, out.width, out.height);
    dataUrl = out.toDataURL('image/webp', 0.86);
  } finally {
    // 还原：把成品放回主场景原来的位置
    scene.remove(grp);
    parent.add(grp);
    grp.position.copy(pos);
    grp.rotation.copy(rot);
    if (stick) stick.visible = stickShown;
    if (cupShadow) cupShadow.visible = cupShadowShown;
  }
  return dataUrl;
}
