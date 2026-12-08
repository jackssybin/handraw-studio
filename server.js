// [IPv4 出站修复] 本机无 IPv6 出口，但 Agnes 等 API 同时有 AAAA 记录，
// Node 默认 happy-eyeballs 会先尝试 IPv6 导致 fetch ETIMEDOUT（表现为 502）。
// 关闭自动地址族选择并强制 IPv4 优先，使 fetch 只走可达的 A 记录。
require('node:net').setDefaultAutoSelectFamily(false);
require('node:dns').setDefaultResultOrder('ipv4first');

const http = require('node:http');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const { loadCatalog, RATIOS } = require('./lib/catalog');
const { compilePrompt, withCharacterInstruction } = require('./lib/prompt');
const { analyzeContent, planArticle, planXhs } = require('./lib/planner');
const {
  getProvider,
  providerStatus,
  providerApiKey,
  providerBase,
  normalizeModel,
  modelSupportsReferences,
  generate: generateWithProvider
} = require('./lib/providers');
const { createArticleExport } = require('./lib/exporter');

const APP_ROOT = __dirname;
const WORKSPACE_ROOT = path.dirname(APP_ROOT);

function loadDotEnv() {
  const envPath = path.join(APP_ROOT, '.env');
  if (!fsSync.existsSync(envPath)) return;
  const lines = fsSync.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const separator = trimmed.indexOf('=');
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

function loadWindowsAgnesKey() {
  if (process.platform !== 'win32' || process.env.AGNES_API_KEY || process.env.AGNES_TOKEN) return;
  for (const scope of ['Machine', 'User']) {
    try {
      const result = cp.spawnSync('powershell.exe', [
        '-NoProfile',
        '-Command',
        "[Environment]::GetEnvironmentVariable('AGNES_API_KEY','" + scope + "')"
      ], { encoding: 'utf8', timeout: 10000, windowsHide: true });
      const value = String(result.stdout || '').trim();
      if (value) {
        process.env.AGNES_API_KEY = value;
        return;
      }
    } catch {
      // The browser can provide a key per request when server configuration is absent.
    }
  }
}

loadDotEnv();
loadWindowsAgnesKey();

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';
const HANDRAW_ROOT = path.resolve(APP_ROOT, process.env.HANDRAW_ROOT || path.join(WORKSPACE_ROOT, 'handraw-style'));
const PUBLIC_ROOT = path.join(APP_ROOT, 'public');
const STORAGE_ROOT = path.join(APP_ROOT, 'storage');
const IMAGE_ROOT = path.join(STORAGE_ROOT, 'images');
const CHARACTER_ROOT = path.join(STORAGE_ROOT, 'characters');
const EXPORT_ROOT = path.join(STORAGE_ROOT, 'exports');
const HISTORY_FILE = path.join(STORAGE_ROOT, 'history.json');
const CHARACTERS_FILE = path.join(STORAGE_ROOT, 'characters.json');
let catalog;
let historyWriteChain = Promise.resolve();
let characterWriteChain = Promise.resolve();

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(body);
}

function sendError(response, error) {
  const status = Number(error.status || 500);
  let message = String(error.message || '服务器处理失败');
  const secret = process.env.AGNES_API_KEY || process.env.AGNES_TOKEN;
  if (secret) message = message.split(secret).join('[hidden]');
  if (status >= 500) console.error('[handraw-studio]', error);
  sendJson(response, status, { error: message });
}

function readBody(request, limit) {
  const maximum = limit || 2 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on('data', chunk => {
      size += chunk.length;
      if (size > maximum) {
        const error = new Error('请求内容过大');
        error.status = 413;
        reject(error);
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        const error = new Error('请求 JSON 格式无效');
        error.status = 400;
        reject(error);
      }
    });
    request.on('error', reject);
  });
}

function resolveInside(base, requestPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(requestPath);
  } catch {
    return null;
  }
  const target = path.resolve(base, '.' + decoded);
  if (target === base || target.startsWith(base + path.sep)) return target;
  return null;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.zip': 'application/zip',
  '.md': 'text/markdown; charset=utf-8'
};

async function serveFile(response, filePath, cacheControl) {
  let stat;
  try {
    stat = await fs.stat(filePath);
  } catch {
    sendJson(response, 404, { error: '文件不存在' });
    return;
  }
  if (!stat.isFile()) {
    sendJson(response, 404, { error: '文件不存在' });
    return;
  }
  response.writeHead(200, {
    'Content-Type': MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': cacheControl || 'no-cache',
    'X-Content-Type-Options': 'nosniff'
  });
  fsSync.createReadStream(filePath).pipe(response);
}

async function readHistory() {
  try {
    const raw = await fs.readFile(HISTORY_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function addHistory(records) {
  historyWriteChain = historyWriteChain.then(async () => {
    const current = await readHistory();
    const next = [...records, ...current].slice(0, 500);
    const temp = HISTORY_FILE + '.tmp';
    await fs.writeFile(temp, JSON.stringify(next, null, 2), 'utf8');
    await fs.rename(temp, HISTORY_FILE);
  }).catch(error => {
    console.error('[handraw-studio] history save failed', error.message);
  });
  return historyWriteChain;
}


async function readCharacters() {
  try {
    const raw = await fs.readFile(CHARACTERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function publicCharacter(character) {
  return {
    id: character.id,
    name: character.name,
    description: character.description,
    referenceFilename: character.referenceFilename,
    referenceUrl: character.referenceUrl,
    createdAt: character.createdAt
  };
}

function updateCharacters(mutator) {
  const operation = characterWriteChain.catch(() => {}).then(async () => {
    const current = await readCharacters();
    const outcome = await mutator(current);
    const temp = CHARACTERS_FILE + '.tmp';
    await fs.writeFile(temp, JSON.stringify(outcome.next, null, 2), 'utf8');
    await fs.rename(temp, CHARACTERS_FILE);
    return outcome.result;
  });
  characterWriteChain = operation.catch(() => {});
  return operation;
}

async function resolveCharacter(characterId) {
  const id = String(characterId || '').trim();
  if (!id) return null;
  const characters = await readCharacters();
  const character = characters.find(item => item.id === id);
  if (!character) {
    const error = new Error('选择的 IP 形象不存在，请重新选择');
    error.status = 400;
    throw error;
  }
  return character;
}

async function createCharacterFromBody(body) {
  const name = String(body.name || '').trim();
  const description = String(body.description || '').trim();
  if (name.length < 1 || name.length > 40) {
    const error = new Error('IP 名称需为 1–40 个字');
    error.status = 400;
    throw error;
  }
  if (description.length > 2000) {
    const error = new Error('IP 形象设定请控制在 2000 字以内');
    error.status = 400;
    throw error;
  }

  let stored = null;
  let remoteUrl = null;
  const historyId = String(body.sourceHistoryId || '').trim();
  if (historyId) {
    const history = await readHistory();
    const sourceRecord = history.find(item => item.id === historyId);
    if (!sourceRecord || !sourceRecord.filename) {
      const error = new Error('用于参考的历史图片不存在');
      error.status = 400;
      throw error;
    }
    const sourcePath = path.join(IMAGE_ROOT, path.basename(sourceRecord.filename));
    const extension = path.extname(sourceRecord.filename).toLowerCase() || '.png';
    const filename = Date.now() + '-' + crypto.randomUUID().slice(0, 8) + extension;
    await fs.copyFile(sourcePath, path.join(CHARACTER_ROOT, filename));
    stored = { filename: filename, url: '/character-images/' + filename };
    remoteUrl = sourceRecord.remoteUrl || null;
  } else if (body.referenceDataUrl) {
    stored = await storeBase64Image(body.referenceDataUrl, CHARACTER_ROOT, '/character-images/');
  } else {
    const error = new Error('请上传一张 IP 参考图，或使用当前生成的图片');
    error.status = 400;
    throw error;
  }

  const character = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    name: name,
    description: description,
    referenceFilename: stored.filename,
    referenceUrl: stored.url,
    remoteUrl: remoteUrl
  };
  await updateCharacters(current => ({ next: [character, ...current].slice(0, 100), result: character }));
  return publicCharacter(character);
}

async function characterReferences(character) {
  if (!character) return [];
  const filename = path.basename(character.referenceFilename || '');
  if (!filename) return [];
  try {
    const buffer = await fs.readFile(path.join(CHARACTER_ROOT, filename));
    const extension = path.extname(filename).toLowerCase();
    const mimeType = extension === '.jpg' || extension === '.jpeg'
      ? 'image/jpeg'
      : extension === '.webp' ? 'image/webp' : 'image/png';
    return [{
      dataUrl: 'data:' + mimeType + ';base64,' + buffer.toString('base64'),
      remoteUrl: character.remoteUrl || null
    }];
  } catch {
    const error = new Error('IP 参考图文件缺失，请重新上传');
    error.status = 400;
    throw error;
  }
}

function extensionFromContentType(contentType, fallback) {
  const value = String(contentType || '').toLowerCase();
  if (value.includes('png')) return 'png';
  if (value.includes('jpeg') || value.includes('jpg')) return 'jpg';
  if (value.includes('webp')) return 'webp';
  if (value.includes('gif')) return 'gif';
  return fallback || 'png';
}

async function storeRemoteImage(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error('图片下载失败 HTTP ' + response.status);
    const contentType = response.headers.get('content-type') || '';
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > 25 * 1024 * 1024) throw new Error('图片超过 25MB');
    const extension = extensionFromContentType(contentType, 'png');
    const filename = Date.now() + '-' + crypto.randomUUID().slice(0, 8) + '.' + extension;
    await fs.writeFile(path.join(IMAGE_ROOT, filename), buffer);
    return { filename, url: '/generated/' + filename };
  } finally {
    clearTimeout(timeout);
  }
}

async function storeBase64Image(value, directory, publicPrefix) {
  const raw = String(value).replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
  const buffer = Buffer.from(raw, 'base64');
  if (buffer.length > 25 * 1024 * 1024) throw new Error('图片超过 25MB');
  let extension = 'png';
  if (buffer.subarray(0, 4).toString('hex') === '52494646') extension = 'webp';
  else if (buffer[0] === 0xff && buffer[1] === 0xd8) extension = 'jpg';
  const filename = Date.now() + '-' + crypto.randomUUID().slice(0, 8) + '.' + extension;
  await fs.writeFile(path.join(directory || IMAGE_ROOT, filename), buffer);
  return { filename, url: (publicPrefix || '/generated/') + filename };
}

function historyRecord(input, stored, size, remoteUrl) {
  return {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    prompt: input.prompt,
    provider: input.provider || 'agnes',
    model: input.model || null,
    character: input.character ? { id: input.character.id, name: input.character.name } : null,
    referencesUsed: Boolean(input.referencesUsed),
    scene: input.scene || 'free',
    title: input.title || '',
    ratio: input.ratio || '',
    size,
    style: input.style ? { id: input.style.id, name: input.style.name } : null,
    layout: input.layout ? { id: input.layout.id, name: input.layout.name } : null,
    colors: Array.isArray(input.colors) ? input.colors.map(color => ({ id: color.id, nameZh: color.nameZh })) : [],
    filename: stored ? stored.filename : null,
    url: stored ? stored.url : remoteUrl,
    remoteUrl: remoteUrl || null,
    favorite: false
  };
}

async function handleGenerate(request, response) {
  const body = await readBody(request, 2 * 1024 * 1024);
  const originalPrompt = String(body.prompt || '').trim();
  if (originalPrompt.length < 2) {
    const error = new Error('提示词不能为空');
    error.status = 400;
    throw error;
  }

  const provider = getProvider(String(body.provider || 'agnes'));
  const apiKey = providerApiKey(provider, request.headers, process.env);
  if (!apiKey) {
    const error = new Error('尚未配置 ' + provider.name + ' API 密钥。请在右上角“API 设置”中填写。');
    error.status = 401;
    throw error;
  }
  const model = normalizeModel(provider, body.model || process.env[provider.id.toUpperCase() + '_IMAGE_MODEL']);
  const ratioConfig = RATIOS[body.ratio];
  const size = String(body.size || (ratioConfig ? ratioConfig.size : '1024x1024'));
  if (!/^[1-9]\d{2,4}x[1-9]\d{2,4}$/.test(size)) {
    const error = new Error('图片尺寸格式无效，应类似 1080x1440');
    error.status = 400;
    throw error;
  }

  const character = await resolveCharacter(body.characterId);
  const prompt = withCharacterInstruction(originalPrompt, character, body.scene);
  if (prompt.length > 18000) {
    const error = new Error('提示词与 IP 设定过长，请控制在 18000 字以内');
    error.status = 400;
    throw error;
  }

  const references = await characterReferences(character);
  if (Array.isArray(body.referenceUrls)) {
    for (const url of body.referenceUrls) {
      if (/^https?:\/\//i.test(String(url))) references.push({ remoteUrl: String(url) });
    }
  }

  const result = await generateWithProvider({
    provider: provider,
    model: model,
    apiKey: apiKey,
    base: providerBase(provider, process.env),
    prompt: prompt,
    size: size,
    ratio: body.ratio || '',
    references: references.slice(0, provider.referenceLimit)
  });
  const sources = result.sources || [];
  if (!sources.length) {
    const error = new Error(provider.name + ' 返回中没有找到图片，请检查模型 ID 或接口权限');
    error.status = 502;
    throw error;
  }

  const effectiveInput = Object.assign({}, body, {
    prompt: prompt,
    provider: provider.id,
    model: model,
    character: character,
    referencesUsed: result.referencesUsed
  });
  const records = [];
  for (const source of sources.slice(0, 4)) {
    let stored = null;
    if (source.kind === 'url') {
      try {
        stored = await storeRemoteImage(source.value);
      } catch (error) {
        console.warn('[handraw-studio] remote image was not cached:', error.message);
      }
    } else {
      stored = await storeBase64Image(source.value);
    }
    const record = historyRecord(effectiveInput, stored, size, source.kind === 'url' ? source.value : null);
    records.push(record);
  }
  await addHistory(records);
  let referenceWarning = '';
  if (character && !result.referencesUsed) {
    referenceWarning = '当前模型不支持 IP 参考图，已加入文字角色设定；如需更强的形象一致性，请切换到支持参考图的模型。';
  }
  sendJson(response, 200, {
    image: records[0],
    images: records,
    provider: provider.id,
    model: model,
    referencesUsed: result.referencesUsed,
    referenceWarning: referenceWarning
  });
}


async function handleExportArticle(request, response) {
  const body = await readBody(request, 10 * 1024 * 1024);
  const article = String(body.article || '').trim();
  if (article.length < 30) {
    const error = new Error('文章内容不足，无法导出');
    error.status = 400;
    throw error;
  }
  if (!Array.isArray(body.items)) {
    const error = new Error('导出缺少图片规划');
    error.status = 400;
    throw error;
  }
  await historyWriteChain.catch(() => {});
  const history = await readHistory();
  const images = [];
  const missing = [];
  for (const item of body.items.slice(0, 20)) {
    const imageId = String(item.imageId || (item.image && item.image.id) || '').trim();
    const record = history.find(entry => entry.id === imageId);
    if (!record || !record.filename) {
      if (imageId) missing.push(item.title || '未命名图片');
      continue;
    }
    const sourcePath = path.join(IMAGE_ROOT, path.basename(record.filename));
    try {
      await fs.access(sourcePath);
    } catch {
      missing.push(item.title || '未命名图片');
      continue;
    }
    images.push({
      kind: item.kind || (Number(item.blockIndex) === -1 ? 'cover' : 'illustration'),
      number: Number(item.number) || images.length + 1,
      blockIndex: Number.isInteger(item.blockIndex) ? item.blockIndex : Number(item.blockIndex),
      title: item.title || record.title || '文章配图',
      purpose: item.purpose || '',
      sourceFilename: record.filename,
      sourcePath: sourcePath
    });
  }
  if (!images.length) {
    const error = new Error('请先生成至少一张本地图片，再导出图文包');
    error.status = 400;
    throw error;
  }
  const result = await createArticleExport({
    exportRoot: EXPORT_ROOT,
    article: article,
    title: String(body.title || '').slice(0, 120),
    images: images
  });
  sendJson(response, 200, {
    ok: true,
    exportId: result.exportId,
    imageCount: result.imageCount,
    missing: missing,
    zipUrl: '/exports/' + result.zipFilename,
    markdownUrl: '/exports/' + result.exportId + '/article.md'
  });
}

async function handleApi(request, response, pathname) {
  if (request.method === 'GET' && pathname === '/api/catalog') {
    sendJson(response, 200, catalog);
    return;
  }
  if (request.method === 'GET' && pathname === '/api/status') {
    const providers = providerStatus(process.env);
    const agnes = providers.find(provider => provider.id === 'agnes');
    sendJson(response, 200, {
      serverKeyConfigured: Boolean(agnes && agnes.serverKeyConfigured),
      model: agnes ? agnes.defaultModel : '',
      providers: providers,
      repository: catalog.source.repository
    });
    return;
  }
  if (request.method === 'GET' && pathname === '/api/history') {
    sendJson(response, 200, { items: await readHistory() });
    return;
  }
  if (request.method === 'GET' && pathname === '/api/characters') {
    sendJson(response, 200, { items: (await readCharacters()).map(publicCharacter) });
    return;
  }
  if (request.method === 'POST' && pathname === '/api/characters') {
    const body = await readBody(request, 15 * 1024 * 1024);
    const character = await createCharacterFromBody(body);
    sendJson(response, 200, { character: character });
    return;
  }
  if (request.method === 'POST' && pathname === '/api/export-article') {
    await handleExportArticle(request, response);
    return;
  }
  if (request.method === 'POST' && pathname === '/api/analyze') {
    const body = await readBody(request, 5 * 1024 * 1024);
    sendJson(response, 200, analyzeContent(body));
    return;
  }
  if (request.method === 'POST' && pathname === '/api/prompt') {
    const body = await readBody(request);
    const character = await resolveCharacter(body.characterId);
    const input = Object.assign({}, body, { character: character });
    sendJson(response, 200, compilePrompt(input, catalog));
    return;
  }
  if (request.method === 'POST' && pathname === '/api/plan') {
    const body = await readBody(request, 5 * 1024 * 1024);
    const character = await resolveCharacter(body.characterId);
    const input = Object.assign({}, body, { character: character });
    const result = body.kind === 'xhs' ? planXhs(input, catalog) : planArticle(input, catalog);
    sendJson(response, 200, result);
    return;
  }
  if (request.method === 'POST' && pathname === '/api/generate') {
    await handleGenerate(request, response);
    return;
  }
  if (request.method === 'POST' && pathname === '/api/save-image') {
    const body = await readBody(request, 20 * 1024 * 1024);
    const dataUrl = String(body.dataUrl || '');
    if (!/^data:image\/(png|jpeg|webp);base64,/i.test(dataUrl)) {
      const error = new Error('仅支持 PNG、JPEG 或 WebP 图片');
      error.status = 400;
      throw error;
    }
    const stored = await storeBase64Image(dataUrl);
    const record = historyRecord(body, stored, body.size || '', null);
    record.title = body.title || '平台尺寸导出';
    await addHistory([record]);
    sendJson(response, 200, { image: record });
    return;
  }


  if (request.method === 'DELETE' && pathname.startsWith('/api/characters/')) {
    const id = decodeURIComponent(pathname.slice('/api/characters/'.length));
    const removed = await updateCharacters(current => {
      const record = current.find(item => item.id === id);
      if (!record) {
        const error = new Error('IP 形象不存在');
        error.status = 404;
        throw error;
      }
      return { next: current.filter(item => item.id !== id), result: record };
    });
    if (removed && removed.referenceFilename) {
      await fs.unlink(path.join(CHARACTER_ROOT, path.basename(removed.referenceFilename))).catch(() => {});
    }
    sendJson(response, 200, { ok: true });
    return;
  }

  if (request.method === 'DELETE' && pathname.startsWith('/api/history/')) {
    const id = decodeURIComponent(pathname.slice('/api/history/'.length));
    const operation = historyWriteChain.catch(() => {}).then(async () => {
      const current = await readHistory();
      const record = current.find(item => item.id === id);
      if (!record) {
        const error = new Error('作品不存在');
        error.status = 404;
        throw error;
      }
      const next = current.filter(item => item.id !== id);
      const temp = HISTORY_FILE + '.tmp';
      await fs.writeFile(temp, JSON.stringify(next, null, 2), 'utf8');
      await fs.rename(temp, HISTORY_FILE);
      if (record.filename) {
        const filename = path.basename(record.filename);
        await fs.unlink(path.join(IMAGE_ROOT, filename)).catch(() => {});
      }
    });
    historyWriteChain = operation.catch(() => {});
    await operation;
    sendJson(response, 200, { ok: true });
    return;
  }
  sendJson(response, 404, { error: 'API 不存在' });
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://' + (request.headers.host || 'localhost'));
    const pathname = url.pathname;
    if (pathname.startsWith('/api/')) {
      await handleApi(request, response, pathname);
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      sendJson(response, 405, { error: '请求方法不允许' });
      return;
    }
    if (pathname.startsWith('/library-images/')) {
      const relative = pathname.slice('/library-images'.length);
      const filePath = resolveInside(path.join(HANDRAW_ROOT, 'images'), relative);
      if (!filePath) {
        sendJson(response, 403, { error: '路径无效' });
        return;
      }
      await serveFile(response, filePath, 'public, max-age=604800');
      return;
    }
    if (pathname.startsWith('/generated/')) {
      const relative = pathname.slice('/generated'.length);
      const filePath = resolveInside(IMAGE_ROOT, relative);
      if (!filePath) {
        sendJson(response, 403, { error: '路径无效' });
        return;
      }
      await serveFile(response, filePath, 'public, max-age=86400');
      return;
    }

    if (pathname.startsWith('/character-images/')) {
      const relative = pathname.slice('/character-images'.length);
      const filePath = resolveInside(CHARACTER_ROOT, relative);
      if (!filePath) {
        sendJson(response, 403, { error: '路径无效' });
        return;
      }
      await serveFile(response, filePath, 'public, max-age=86400');
      return;
    }
    if (pathname.startsWith('/exports/')) {
      const relative = pathname.slice('/exports'.length);
      const filePath = resolveInside(EXPORT_ROOT, relative);
      if (!filePath) {
        sendJson(response, 403, { error: '路径无效' });
        return;
      }
      await serveFile(response, filePath, 'no-cache');
      return;
    }
    if (pathname === '/favicon.ico') {
      response.writeHead(204);
      response.end();
      return;
    }
    // 静默 204：浏览器/插件自动探测但应用并不提供的静态资源（如 /assets/icon-check-*.svg）。
    // 这类请求不来自应用代码，返回 204 No Content 避免 404 噪声；
    // 仅匹配带扩展名的文件路径，HTML 导航（无扩展名）仍走正常兜底。
    if (path.extname(pathname) && path.extname(pathname) !== '.html') {
      const probe = resolveInside(PUBLIC_ROOT, pathname);
      if (probe) {
        let exists = false;
        try { exists = (await fs.stat(probe)).isFile(); } catch { exists = false; }
        if (!exists) {
          response.writeHead(204, { 'Cache-Control': 'no-store' });
          response.end();
          return;
        }
      }
    }
    const relative = pathname === '/' ? '/index.html' : pathname;
    const filePath = resolveInside(PUBLIC_ROOT, relative);
    if (!filePath) {
      sendJson(response, 403, { error: '路径无效' });
      return;
    }
    await serveFile(response, filePath);
  } catch (error) {
    if (!response.headersSent) sendError(response, error);
    else response.destroy();
  }
});

(async () => {
  await Promise.all([
    fs.mkdir(IMAGE_ROOT, { recursive: true }),
    fs.mkdir(CHARACTER_ROOT, { recursive: true }),
    fs.mkdir(EXPORT_ROOT, { recursive: true })
  ]);
  catalog = await loadCatalog(HANDRAW_ROOT);
  server.listen(PORT, HOST, () => {
    console.log('Handraw Studio running at http://' + HOST + ':' + PORT);
    console.log('Catalog: ' + catalog.styles.length + ' styles, ' + catalog.layouts.length + ' layouts, ' + catalog.colors.length + ' colors');
    const configuredProviders = providerStatus(process.env).filter(provider => provider.serverKeyConfigured).map(provider => provider.name);
  console.log('Configured image providers: ' + (configuredProviders.join(', ') || 'none'));
  });
})().catch(error => {
  console.error('Failed to start Handraw Studio:', error);
  process.exit(1);
});
