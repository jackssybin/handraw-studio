const state = {
  catalog: null,
  library: 'styles',
  query: '',
  category: '',
  favoritesOnly: false,
  visibleCount: 36,
  favorites: new Set(),
  view: 'gallery',
  scene: 'free',
  selectedStyleId: '',
  resolvedStyle: null,
  colorIds: [],
  colorMode: 'auto',
  compiled: null,
  promptDirty: false,
  currentImage: null,
  currentExport: null,
  providers: [],
  providerId: 'agnes',
  characters: [],
  characterId: '',
  characterDraftHistoryId: '',
  plan: null,
  planItems: [],
  generating: false,
  batchGenerating: false,
  promptTimer: null,
  loadingTimer: null
};

const COLOR_HEX = {
  'C-01': '#002fa7', 'C-02': '#2a52be', 'C-03': '#003153', 'C-04': '#0047ab', 'C-05': '#120a8f', 'C-06': '#00a693',
  'C-07': '#0abab5', 'C-08': '#2e86ab', 'C-09': '#3eb489', 'C-10': '#9caf88', 'C-11': '#50c878', 'C-12': '#708238',
  'C-13': '#438a5e', 'C-14': '#228b22', 'C-15': '#e34234', 'C-16': '#de2910', 'C-17': '#701c1c', 'C-18': '#c34a36',
  'C-19': '#e32636', 'C-20': '#c21e56', 'C-21': '#f88379', 'C-22': '#d8a7a7', 'C-23': '#967bb6', 'C-24': '#6a0dad',
  'C-25': '#ff7f00', 'C-26': '#ec5800', 'C-27': '#f4d03f', 'C-28': '#d4a017', 'C-29': '#9c661f', 'C-30': '#fffff0',
  'C-31': '#536878', 'C-32': '#242424', 'C-33': '#8c8780', 'C-34': '#fffdd0', 'C-35': '#708090', 'C-36': '#b8a088'
};

const SCENE_CONFIG = {
  free: { ratio: '1:1', mode: 'pure-image', theme: true, article: false, title: true, summary: true, audience: false, plan: false, themeLabel: '画面主题', titleLabel: '画面文字（可选）' },
  'xhs-cover': { ratio: '3:4', mode: 'graphic-text', theme: true, article: true, title: true, summary: true, audience: true, plan: false, themeLabel: '封面创意 / 画面主题', titleLabel: '封面主标题' },
  'wechat-cover': { ratio: '2.35:1', mode: 'graphic-text', theme: true, article: true, title: true, summary: true, audience: true, plan: false, themeLabel: '封面创意 / 核心隐喻（可选）', titleLabel: '公众号封面主标题' },
  article: { ratio: '4:3', mode: 'graphic-text', theme: false, article: true, title: true, summary: false, audience: true, plan: true, themeLabel: '文章主题', titleLabel: '文章标题（可选）' },
  'xhs-set': { ratio: '3:4', mode: 'graphic-text', theme: true, article: true, title: true, summary: false, audience: true, plan: true, themeLabel: '组图主题', titleLabel: '封面主标题' }
};

function byId(id) { return document.getElementById(id); }

function escapeHtml(value) {
  return String(value === undefined || value === null ? '' : value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function favoriteKey(kind, id) { return kind + ':' + id; }

function readStorage(key, fallback) {
  try { return window.localStorage.getItem(key) || fallback; } catch { return fallback; }
}

function writeStorage(key, value) {
  try { window.localStorage.setItem(key, value); } catch { /* Storage can be unavailable in private contexts. */ }
}

function getProviderKey(providerId, storageKind) {
  const id = providerId || state.providerId || 'agnes';
  const prefix = storageKind === 'local' ? 'handraw_provider_local_' : 'handraw_provider_session_';
  try {
    if (storageKind === 'local') return localStorage.getItem(prefix + id) || (id === 'agnes' ? localStorage.getItem('handraw_agnes_key') || '' : '');
    if (storageKind === 'session') return sessionStorage.getItem(prefix + id) || (id === 'agnes' ? sessionStorage.getItem('handraw_agnes_key') || '' : '');
    return sessionStorage.getItem(prefix + id) || localStorage.getItem(prefix + id) ||
      (id === 'agnes' ? sessionStorage.getItem('handraw_agnes_key') || localStorage.getItem('handraw_agnes_key') || '' : '');
  } catch { return ''; }
}

function setProviderKey(providerId, key, remember) {
  const sessionKey = 'handraw_provider_session_' + providerId;
  const localKey = 'handraw_provider_local_' + providerId;
  try {
    sessionStorage.removeItem(sessionKey);
    localStorage.removeItem(localKey);
    if (key) {
      if (remember) localStorage.setItem(localKey, key);
      else sessionStorage.setItem(sessionKey, key);
    }
    if (providerId === 'agnes') {
      sessionStorage.removeItem('handraw_agnes_key');
      localStorage.removeItem('handraw_agnes_key');
      if (key) {
        if (remember) localStorage.setItem('handraw_agnes_key', key);
        else sessionStorage.setItem('handraw_agnes_key', key);
      }
    }
  } catch { /* Storage can be unavailable. */ }
}

async function api(path, options) {
  const requestOptions = options || {};
  const headers = Object.assign({ 'Content-Type': 'application/json' }, requestOptions.headers || {});
  const providerId = requestOptions.providerId || state.providerId || 'agnes';
  const providerKey = getProviderKey(providerId);
  if (providerKey) {
    headers['x-provider-key'] = providerKey;
    if (providerId === 'agnes') headers['x-agnes-key'] = providerKey;
  }
  const response = await fetch(path, {
    method: requestOptions.method || 'GET',
    headers,
    body: requestOptions.body ? JSON.stringify(requestOptions.body) : undefined
  });
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text || '服务器响应无效' }; }
  if (!response.ok) {
    const error = new Error(data.error || ('请求失败 HTTP ' + response.status));
    error.status = response.status;
    throw error;
  }
  return data;
}

function toast(message, type) {
  const element = document.createElement('div');
  element.className = 'toast' + (type ? ' ' + type : '');
  element.textContent = message;
  byId('toastContainer').appendChild(element);
  setTimeout(() => element.remove(), 3600);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    textarea.remove();
  }
  toast('已复制到剪贴板', 'success');
}


function getProviderDefinition(providerId) {
  const id = providerId || state.providerId || 'agnes';
  const fallbackModels = {
    agnes: ['agnes-image-2.1-flash'],
    openai: ['gpt-image-2', 'gpt-image-1'],
    gemini: ['gemini-3-pro-image', 'gemini-3.1-flash-image', 'gemini-2.5-flash-image'],
    seedream: ['doubao-seedream-5-0-260128', 'doubao-seedream-4-0-250828'],
    dashscope: ['qwen-image-2.0-pro', 'wan2.7-image-pro', 'wan2.7-image']
  };
  const names = { agnes: 'Agnes', openai: 'OpenAI', gemini: 'Google Gemini', seedream: '火山 Seedream', dashscope: '阿里通义万相' };
  const models = fallbackModels[id] || fallbackModels.agnes;
  return state.providers.find(provider => provider.id === id) || {
    id: id,
    name: names[id] || id,
    defaultModel: models[0],
    models: models,
    keyEnv: 'API Key',
    referenceHint: ''
  };
}

function updateApiStatusText() {
  const provider = getProviderDefinition(state.providerId);
  const serverConfigured = Boolean(provider.serverKeyConfigured);
  const ready = serverConfigured || Boolean(getProviderKey(state.providerId));
  const statusElement = byId('apiStatus');
  statusElement.className = 'api-status ' + (ready ? 'ready' : 'missing');
  byId('apiStatusText').textContent = ready ? provider.name + ' 已配置' : provider.name + ' 需要 Key';
}

function renderProviderSelectors() {
  const providers = state.providers.length ? state.providers : [getProviderDefinition(state.providerId)];
  for (const select of [byId('providerSelect'), byId('settingsProviderSelect')]) {
    const previous = select.value || state.providerId;
    select.innerHTML = providers.map(provider => '<option value="' + provider.id + '">' + escapeHtml(provider.name) + '</option>').join('');
    select.value = providers.some(provider => provider.id === previous) ? previous : providers[0].id;
  }
  const datalist = byId('modelOptions');
  const provider = getProviderDefinition(state.providerId);
  datalist.innerHTML = (provider.models || []).map(model => '<option value="' + escapeHtml(model) + '"></option>').join('');
}

function updateProviderHint() {
  const provider = getProviderDefinition(state.providerId);
  byId('providerHint').textContent = provider.referenceHint || '';
}

function applyProvider(providerId, modelId) {
  const provider = getProviderDefinition(providerId || state.providerId);
  state.providerId = provider.id;
  const storedModel = readStorage('handraw_model_' + provider.id, '');
  state.modelId = modelId || storedModel || provider.defaultModel;
  byId('providerSelect').value = provider.id;
  byId('settingsProviderSelect').value = provider.id;
  byId('modelInput').value = state.modelId;
  const datalist = byId('modelOptions');
  datalist.innerHTML = (provider.models || []).map(model => '<option value="' + escapeHtml(model) + '"></option>').join('');
  writeStorage('handraw_provider', provider.id);
  writeStorage('handraw_model_' + provider.id, state.modelId);
  updateProviderHint();
  updateApiStatusText();
  updateCharacterHint();
}

function isKeyError(error) {
  return error && (error.status === 401 || /api\s*key|api_key|密钥|尚未配置/i.test(error.message || ''));
}


function selectedCharacter() {
  return state.characters.find(character => character.id === state.characterId) || null;
}

function updateCharacterHint() {
  const character = selectedCharacter();
  if (!character) {
    byId('characterHint').textContent = '可上传固定角色参考图，让封面、文章插图和小红书卡片保持同一形象。';
    return;
  }
  byId('characterHint').textContent = '已选择「' + character.name + '」。IP 设定会写入提示词，参考图按当前模型能力发送。';
}

function renderCharacterOptions() {
  const select = byId('characterSelect');
  const options = ['<option value="">不加入 IP 形象</option>'];
  for (const character of state.characters) {
    options.push('<option value="' + character.id + '">' + escapeHtml(character.name) + '</option>');
  }
  select.innerHTML = options.join('');
  if (!state.characters.some(character => character.id === state.characterId)) state.characterId = '';
  select.value = state.characterId;
  updateCharacterHint();
}

function renderCharacterList() {
  const container = byId('characterList');
  if (!state.characters.length) {
    container.innerHTML = '<div class="character-empty">还没有保存的 IP 形象。上传一张参考图并填写固定特征后即可使用。</div>';
    return;
  }
  container.innerHTML = state.characters.map(character => '<article class="character-card">' +
    '<img src="' + character.referenceUrl + '" alt="' + escapeHtml(character.name) + '">' +
    '<div class="character-card-copy"><h4>' + escapeHtml(character.name) + '</h4>' +
    '<p>' + escapeHtml(character.description || '未填写详细设定，生成时主要依赖参考图。') + '</p>' +
    '<div class="character-card-actions"><button class="text-btn" data-character-use="' + character.id + '">用于创作</button>' +
    '<button class="text-btn danger-text" data-character-delete="' + character.id + '">删除</button></div></div></article>').join('');
}

async function loadCharacters() {
  try {
    const result = await api('/api/characters');
    state.characters = result.items || [];
    renderCharacterOptions();
    renderCharacterList();
  } catch (error) {
    toast(error.message, 'error');
  }
}

function previewCharacterImage(sourceUrl) {
  const image = byId('characterPreview');
  const placeholder = byId('characterPreviewPlaceholder');
  if (sourceUrl) {
    image.src = sourceUrl;
    image.classList.remove('hidden');
    placeholder.classList.add('hidden');
  } else {
    image.removeAttribute('src');
    image.classList.add('hidden');
    placeholder.classList.remove('hidden');
  }
}

function resetCharacterForm() {
  state.characterDraftHistoryId = '';
  byId('characterNameInput').value = '';
  byId('characterDescriptionInput').value = '';
  byId('characterFileInput').value = '';
  previewCharacterImage('');
}

function openCharactersDialog() {
  renderCharacterList();
  if (!byId('charactersDialog').open) byId('charactersDialog').showModal();
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(file);
  });
}

async function createCharacter() {
  const name = byId('characterNameInput').value.trim();
  const description = byId('characterDescriptionInput').value.trim();
  const file = byId('characterFileInput').files[0];
  if (!name) {
    toast('请填写 IP 名称', 'error');
    return;
  }
  if (!file && !state.characterDraftHistoryId) {
    toast('请上传参考图，或点击“使用当前生成结果”', 'error');
    return;
  }
  if (file && file.size > 12 * 1024 * 1024) {
    toast('参考图请控制在 12MB 以内', 'error');
    return;
  }
  const button = byId('createCharacterBtn');
  button.disabled = true;
  button.textContent = '保存中…';
  try {
    let referenceDataUrl = '';
    if (file) referenceDataUrl = await fileToDataUrl(file);
    const result = await api('/api/characters', {
      method: 'POST',
      body: {
        name: name,
        description: description,
        referenceDataUrl: referenceDataUrl,
        sourceHistoryId: state.characterDraftHistoryId
      }
    });
    state.characterId = result.character.id;
    writeStorage('handraw_character_id', state.characterId);
    await loadCharacters();
    byId('charactersDialog').close();
    resetCharacterForm();
    refreshPrompt(true);
    toast('IP 形象已保存并用于当前创作', 'success');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = '保存 IP 形象';
  }
}

async function deleteCharacter(character) {
  if (!character) return;
  if (!window.confirm('删除 IP 形象「' + character.name + '」？参考图也会移除，历史作品中的角色记录会保留。')) return;
  try {
    await api('/api/characters/' + encodeURIComponent(character.id), { method: 'DELETE' });
    if (state.characterId === character.id) {
      state.characterId = '';
      writeStorage('handraw_character_id', '');
    }
    await loadCharacters();
    refreshPrompt(true);
    toast('IP 形象已删除');
  } catch (error) {
    toast(error.message, 'error');
  }
}

function switchView(view) {
  state.view = view;
  for (const name of ['gallery', 'studio', 'history']) {
    byId(name + 'View').classList.toggle('hidden', name !== view);
  }
  document.querySelectorAll('.nav-btn').forEach(button => {
    button.classList.toggle('active', button.dataset.view === view);
  });
  if (view === 'history') loadHistory();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setupCatalog() {
  const catalog = state.catalog;
  byId('statStyles').textContent = catalog.source.styleCount;
  byId('statLayouts').textContent = catalog.source.layoutCount;
  byId('statColors').textContent = catalog.source.colorCount;
  byId('tabStyleCount').textContent = catalog.source.styleCount;
  byId('tabLayoutCount').textContent = catalog.source.layoutCount;
  byId('tabColorCount').textContent = catalog.source.colorCount;

  const layoutSelect = byId('layoutSelect');
  for (const category of catalog.categories) {
    const group = document.createElement('optgroup');
    group.label = category.label;
    for (const layout of catalog.layouts.filter(item => item.category === category.id)) {
      const option = document.createElement('option');
      option.value = layout.id;
      option.textContent = layout.id + ' · ' + layout.name;
      group.appendChild(option);
    }
    layoutSelect.appendChild(group);
  }

  const ratioSelect = byId('ratioSelect');
  for (const [id, ratio] of Object.entries(catalog.ratios)) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = id + ' · ' + ratio.label;
    ratioSelect.appendChild(option);
  }
  ratioSelect.value = '1:1';
  renderColorOptions();
}

function renderColorOptions() {
  const container = byId('colorOptions');
  container.innerHTML = state.catalog.colors.map(color => {
    const active = state.colorIds.includes(color.id);
    return '<button type="button" class="color-chip' + (active ? ' active' : '') + '" data-color-id="' + color.id + '">' +
      '<span class="color-dot" style="background:' + (COLOR_HEX[color.id] || '#999') + '"></span>' +
      escapeHtml(color.nameZh) + '</button>';
  }).join('');
  const disabled = state.colorMode !== 'manual';
  container.style.opacity = disabled ? '.45' : '1';
  container.style.pointerEvents = disabled ? 'none' : 'auto';
}

function setLibrary(library) {
  state.library = library;
  state.category = '';
  state.visibleCount = 36;
  document.querySelectorAll('.library-tab').forEach(button => {
    button.classList.toggle('active', button.dataset.library === library);
  });
  const titles = { styles: '全部风格', layouts: '全部排版图型', colors: '经典主题配色' };
  byId('libraryTitle').textContent = titles[library];
  const select = byId('categorySelect');
  select.innerHTML = '<option value="">全部分类</option>';
  let options = [];
  if (library === 'styles') {
    options = state.catalog.groups.map(group => ({ value: group.code, label: group.code + ' · ' + group.name + ' (' + group.count + ')' }));
  } else if (library === 'layouts') {
    options = state.catalog.categories.map(category => ({ value: category.id, label: category.label + ' (' + category.count + ')' }));
  } else {
    const seen = new Set();
    for (const color of state.catalog.colors) {
      if (seen.has(color.category)) continue;
      seen.add(color.category);
      options.push({ value: color.category, label: color.categoryZh });
    }
  }
  for (const optionData of options) {
    const option = document.createElement('option');
    option.value = optionData.value;
    option.textContent = optionData.label;
    select.appendChild(option);
  }
  renderGallery();
}

function filteredAssets() {
  const query = state.query.trim().toLowerCase();
  let source = [];
  if (state.library === 'styles') source = state.catalog.styles;
  if (state.library === 'layouts') source = state.catalog.layouts;
  if (state.library === 'colors') source = state.catalog.colors;
  return source.filter(item => {
    if (state.favoritesOnly && !state.favorites.has(favoriteKey(state.library, item.id))) return false;
    if (state.category) {
      if (state.library === 'styles' && item.code !== state.category) return false;
      if (state.library === 'layouts' && item.category !== state.category) return false;
      if (state.library === 'colors' && item.category !== state.category) return false;
    }
    if (!query) return true;
    let haystack = '';
    if (state.library === 'styles') {
      haystack = [item.id, item.legacy, item.name, item.reference, item.traits, item.groupZh, item.groupEn].join(' ');
    } else if (state.library === 'layouts') {
      haystack = [item.id, item.name, item.nameEn, item.keywords.join(' '), item.promptZh, item.promptEn].join(' ');
    } else {
      haystack = [item.id, item.nameZh, item.nameEn, item.categoryZh, item.quoteZh, item.quoteEn].join(' ');
    }
    return haystack.toLowerCase().includes(query);
  });
}

function assetCard(item) {
  const kind = state.library;
  const fav = state.favorites.has(favoriteKey(kind, item.id));
  let title = '';
  let subtitle = '';
  let meta = '';
  let tag = '';
  if (kind === 'styles') {
    title = item.name;
    subtitle = item.reference + ' · ' + item.traits;
    meta = item.id + ' / #' + item.legacy;
    tag = item.code;
  } else if (kind === 'layouts') {
    title = item.name;
    subtitle = item.promptZh;
    meta = item.id;
    const category = state.catalog.categories.find(entry => entry.id === item.category);
    tag = category ? category.label : item.category;
  } else {
    title = item.nameZh + ' · ' + item.nameEn;
    subtitle = item.quoteZh;
    meta = item.id;
    tag = item.categoryZh;
  }
  return '<article class="asset-card ' + (kind === 'styles' ? 'style' : kind === 'layouts' ? 'layout' : 'color') + '">' +
    '<button class="favorite-btn' + (fav ? ' active' : '') + '" data-fav-kind="' + kind + '" data-fav-id="' + item.id + '" aria-label="收藏">' + (fav ? '♥' : '♡') + '</button>' +
    '<button class="asset-open" data-open-kind="' + kind + '" data-open-id="' + item.id + '">' +
      '<span class="asset-thumb"><img src="' + item.image + '" alt="' + escapeHtml(title) + '" loading="lazy"></span>' +
      '<span class="asset-body"><span class="asset-id">' + escapeHtml(meta) + '</span>' +
      '<span class="asset-title">' + escapeHtml(title) + '</span>' +
      '<span class="asset-subtitle">' + escapeHtml(subtitle) + '</span>' +
      '<span class="asset-tags"><span class="asset-tag">' + escapeHtml(tag) + '</span></span></span>' +
    '</button></article>';
}

function renderGallery() {
  if (!state.catalog) return;
  const items = filteredAssets();
  const visible = items.slice(0, state.visibleCount);
  byId('galleryGrid').innerHTML = visible.map(assetCard).join('');
  byId('resultCount').textContent = '显示 ' + visible.length + ' / ' + items.length + ' 项';
  byId('galleryEmpty').classList.toggle('hidden', items.length !== 0);
  const loadMore = byId('loadMore');
  loadMore.classList.toggle('hidden', state.visibleCount >= items.length);
  loadMore.textContent = '再加载 ' + Math.min(36, items.length - state.visibleCount) + ' 项';
}

function toggleFavorite(kind, id) {
  const key = favoriteKey(kind, id);
  if (state.favorites.has(key)) state.favorites.delete(key);
  else state.favorites.add(key);
  writeStorage('handraw_favorites', JSON.stringify([...state.favorites]));
  renderGallery();
}

let detailRequest = 0;
async function openDetail(kind, id) {
  let item;
  if (kind === 'styles') item = state.catalog.styles.find(entry => entry.id === id);
  if (kind === 'layouts') item = state.catalog.layouts.find(entry => entry.id === id);
  if (kind === 'colors') item = state.catalog.colors.find(entry => entry.id === id);
  if (!item) return;
  const requestToken = ++detailRequest;
  let title = '';
  let kicker = id;
  let reference = '';
  let traits = '';
  let prompt = '';
  let action = '';
  if (kind === 'styles') {
    title = item.name;
    reference = '参考：' + item.reference + ' · 旧编号 #' + item.legacy;
    traits = item.traits;
    prompt = '正在整理完整提示词…';
    action = '使用此风格';
  } else if (kind === 'layouts') {
    title = item.name;
    const category = state.catalog.categories.find(entry => entry.id === item.category);
    reference = (category ? category.label : item.category) + ' · ' + item.nameEn;
    traits = item.keywords.join(' / ');
    prompt = item.promptZh;
    action = '使用此版式';
  } else {
    title = item.nameZh + ' · ' + item.nameEn;
    reference = item.categoryZh + ' · ' + item.quoteZh;
    traits = item.quoteEn;
    prompt = item.promptZh + '\n' + item.promptEn;
    action = '使用此配色';
  }
  byId('detailContent').innerHTML = '<div class="detail-layout">' +
    '<div class="detail-media"><img src="' + item.image + '" alt="' + escapeHtml(title) + '"></div>' +
    '<div class="detail-copy"><div class="detail-kicker">' + escapeHtml(kicker) + '</div>' +
    '<h2>' + escapeHtml(title) + '</h2><p class="detail-reference">' + escapeHtml(reference) + '</p>' +
    (traits ? '<div class="detail-section"><h3>视觉特征 / 标签</h3><p>' + escapeHtml(traits) + '</p></div>' : '') +
    '<div class="detail-section"><h3>提示词</h3><div class="detail-prompt-box" id="detailPromptPreview">' + escapeHtml(prompt) + '</div></div>' +
    '<div class="detail-actions"><button class="primary-btn" data-use-kind="' + kind + '" data-use-id="' + item.id + '">' + action + '</button>' +
    '<button class="secondary-btn" id="copyDetailPrompt">复制提示词</button></div></div></div>';
  byId('detailDialog').showModal();

  if (kind === 'styles') {
    try {
      const result = await api('/api/prompt', {
        method: 'POST',
        body: { scene: 'free', theme: '【请输入画面主题】', styleId: id, colorMode: 'none', mode: 'pure-image', ratio: '' }
      });
      if (requestToken !== detailRequest) return;
      const preview = byId('detailPromptPreview');
      if (preview) preview.textContent = result.prompt;
    } catch {
      const preview = byId('detailPromptPreview');
      if (preview) preview.textContent = '风格名称：' + item.name + '。\n参考作者与风格名称：' + item.reference + '。\n核心风格特征：' + item.traits;
    }
  }
}

function useAsset(kind, id) {
  byId('detailDialog').close();
  if (kind === 'styles') {
    state.selectedStyleId = id;
    updateSelectedStyleDisplay();
    switchView('studio');
    refreshPrompt(true);
  } else if (kind === 'layouts') {
    byId('layoutSelect').value = id;
    switchView('studio');
    refreshPrompt(true);
  } else if (kind === 'colors') {
    state.colorMode = 'manual';
    state.colorIds = [id];
    byId('colorMode').value = 'manual';
    renderColorOptions();
    switchView('studio');
    refreshPrompt(true);
  }
}

function updateSelectedStyleDisplay(styleOverride) {
  const style = styleOverride || (state.catalog && state.catalog.styles.find(item => item.id === state.selectedStyleId));
  state.resolvedStyle = style || null;
  const image = byId('selectedStyleImage');
  if (style) {
    image.src = style.image;
    image.alt = style.name;
    byId('selectedStyleName').textContent = style.id + ' · ' + style.name;
    byId('selectedStyleMeta').textContent = style.reference + ' / #' + style.legacy;
    byId('clearStyleBtn').classList.toggle('hidden', !state.selectedStyleId);
  } else if (state.selectedStyleId === 'none') {
    image.removeAttribute('src');
    image.alt = '';
    byId('selectedStyleName').textContent = '不使用固定风格';
    byId('selectedStyleMeta').textContent = '仅保留主题、配色和版式要求';
    byId('clearStyleBtn').textContent = '恢复智能匹配';
    byId('clearStyleBtn').classList.remove('hidden');
  } else {
    image.removeAttribute('src');
    image.alt = '';
    byId('selectedStyleName').textContent = '自动匹配';
    byId('selectedStyleMeta').textContent = '根据主题从全库选择';
    byId('clearStyleBtn').textContent = '清除风格，仅使用主题色与版式';
    byId('clearStyleBtn').classList.add('hidden');
  }
}

function applyScene(scene, shouldCompile) {
  const config = SCENE_CONFIG[scene] || SCENE_CONFIG.free;
  state.scene = scene;
  state.promptDirty = false;
  document.querySelectorAll('.scene-tab').forEach(button => {
    button.classList.toggle('active', button.dataset.scene === scene);
  });
  byId('themeField').classList.toggle('hidden', !config.theme);
  byId('articleField').classList.toggle('hidden', !config.article);
  byId('titleField').classList.toggle('hidden', !config.title);
  byId('summaryField').classList.toggle('hidden', !config.summary);
  byId('audienceField').classList.toggle('hidden', !config.audience);
  byId('articleCoverField').classList.toggle('hidden', scene !== 'article');
  byId('articleCoverRatio').disabled = !byId('includeArticleCover').checked;
  byId('planBtn').classList.toggle('hidden', !config.plan);
  byId('themeLabel').textContent = config.themeLabel;
  byId('titleLabel').textContent = config.titleLabel;
  byId('planBtn').textContent = scene === 'xhs-set' ? '生成小红书组图方案' : '规划文章插图';
  byId('ratioSelect').value = config.ratio;
  byId('modeSelect').value = config.mode;
  byId('planSection').classList.add('hidden');
  byId('planGrid').innerHTML = '';
  byId('exportPackageBtn').classList.add('hidden');
  byId('exportMarkdownBtn').classList.remove('hidden');
  state.plan = null;
  state.planItems = [];
  updateResultSize();
  if (shouldCompile && state.catalog) refreshPrompt(true);
}

function currentSceneForPrompt() {
  if (state.scene === 'article') return 'article-illustration';
  if (state.scene === 'xhs-set') return 'xhs-card';
  return state.scene;
}

function collectPromptInput() {
  const article = byId('articleInput').value.trim();
  let theme = byId('themeInput').value.trim();
  if (state.scene === 'article' && !theme) {
    theme = byId('summaryInput').value.trim() || article.slice(0, 900);
  }
  return {
    scene: currentSceneForPrompt(),
    theme,
    article,
    title: byId('titleInput').value.trim(),
    summary: byId('summaryInput').value.trim(),
    audience: byId('audienceInput').value.trim(),
    styleId: state.selectedStyleId || 'auto',
    layoutId: byId('layoutSelect').value,
    colorMode: state.colorMode,
    colorIds: state.colorMode === 'manual' ? state.colorIds : [],
    ratio: byId('ratioSelect').value,
    mode: byId('modeSelect').value,
    characterId: state.characterId,
    additionalInstructions: byId('additionalInput').value.trim()
  };
}

function updatePromptCount() {
  byId('promptCharCount').textContent = byId('promptInput').value.length + ' 字';
}

function updateResultSize() {
  if (!state.catalog) return;
  const ratio = byId('ratioSelect').value;
  const config = state.catalog.ratios[ratio];
  byId('resultSize').textContent = config ? ratio + ' · ' + config.size : '';
}

function schedulePromptCompile() {
  clearTimeout(state.promptTimer);
  if (state.promptDirty) return;
  state.promptTimer = setTimeout(() => refreshPrompt(false), 650);
}

async function refreshPrompt(force) {
  if (!state.catalog) return null;
  if (state.promptDirty && !force) return null;
  const input = collectPromptInput();
  const requestId = (state.promptRequestId || 0) + 1;
  state.promptRequestId = requestId;
  try {
    const result = await api('/api/prompt', { method: 'POST', body: input });
    if (requestId !== state.promptRequestId) return null;
    state.compiled = result;
    if (!state.selectedStyleId && result.style) updateSelectedStyleDisplay(result.style);
    const metaParts = [];
    if (result.style) metaParts.push(result.style.id + ' ' + result.style.name);
    if (result.layout) metaParts.push(result.layout.id + ' ' + result.layout.name);
    if (result.colors.length) metaParts.push(result.colors.map(color => color.nameZh).join(' + '));
    byId('promptMeta').textContent = metaParts.join(' / ') || '仅主题与补充要求';
    if (force || !state.promptDirty) {
      byId('promptInput').value = result.prompt;
      state.promptDirty = false;
      updatePromptCount();
    }
    return result;
  } catch (error) {
    if (force) toast(error.message, 'error');
    byId('promptMeta').textContent = '提示词编译失败';
    return null;
  }
}

async function recommendStyleNow() {
  state.selectedStyleId = '';
  const result = await refreshPrompt(true);
  if (result && result.recommendation) toast(result.recommendation.reason, 'success');
}

async function analyzeArticleNow() {
  const article = byId('articleInput').value.trim();
  if (article.length < 30) {
    toast('请先粘贴至少 30 个字的正文', 'error');
    return;
  }
  const button = byId('analyzeArticleBtn');
  button.disabled = true;
  try {
    const result = await api('/api/analyze', {
      method: 'POST',
      body: { article, title: byId('titleInput').value.trim() }
    });
    if (result.title && !byId('titleInput').value.trim()) byId('titleInput').value = result.title;
    if (result.summary) byId('summaryInput').value = result.summary;
    if (result.audience) byId('audienceInput').value = result.audience;
    toast('已提取正文要点，可继续手动修改', 'success');
    refreshPrompt(true);
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
  }
}

function stopLoadingTimer() {
  clearInterval(state.loadingTimer);
  state.loadingTimer = null;
}

function startLoadingTimer() {
  stopLoadingTimer();
  const started = Date.now();
  const providerName = getProviderDefinition(state.providerId).name;
  byId('loadingText').textContent = providerName + ' 正在生成，已等待 0 秒…';
  state.loadingTimer = setInterval(() => {
    const seconds = Math.floor((Date.now() - started) / 1000);
    byId('loadingText').textContent = providerName + ' 正在生成，已等待 ' + seconds + ' 秒。请保持页面打开…';
  }, 1000);
}

function setResultState(mode) {
  byId('resultEmpty').classList.toggle('hidden', mode !== 'empty');
  byId('resultLoading').classList.toggle('hidden', mode !== 'loading');
  byId('resultError').classList.toggle('hidden', mode !== 'error');
  byId('resultImageWrap').classList.toggle('hidden', mode !== 'image');
  byId('resultActions').classList.toggle('hidden', mode !== 'image');
  if (mode !== 'loading') stopLoadingTimer();
}

function generationRequest(prompt, extra) {
  const input = collectPromptInput();
  const compiled = state.compiled || {};
  return Object.assign({}, input, {
    prompt,
    provider: state.providerId,
    model: byId('modelInput').value.trim() || state.modelId,
    characterId: state.characterId,
    style: compiled.style || null,
    layout: compiled.layout || null,
    colors: compiled.colors || []
  }, extra || {});
}

async function generateCurrentImage() {
  if (state.generating) return;
  const prompt = byId('promptInput').value.trim();
  if (!prompt) {
    toast('提示词不能为空', 'error');
    return;
  }
  state.generating = true;
  state.currentExport = null;
  byId('generateBtn').disabled = true;
  byId('generateBtn').textContent = '生成中…';
  setResultState('loading');
  startLoadingTimer();
  try {
    const payload = generationRequest(prompt);
    const result = await api('/api/generate', { method: 'POST', body: payload });
    if (result.image.prompt && result.image.prompt !== prompt) {
      byId('promptInput').value = result.image.prompt;
      state.promptDirty = true;
      updatePromptCount();
    }
    showResultImage(result.image);
    toast('图片已生成并保存到本机', 'success');
  } catch (error) {
    setResultState('error');
    byId('resultErrorText').textContent = error.message;
    if (isKeyError(error)) openSettingsDialog();
  } finally {
    state.generating = false;
    byId('generateBtn').disabled = false;
    byId('generateBtn').textContent = '生成图片';
  }
}

function showResultImage(record) {
  state.currentImage = record;
  state.currentExport = null;
  byId('saveExportBtn').disabled = true;
  byId('resultImage').src = record.url;
  byId('dialogImage').src = record.url;
  const download = byId('downloadImage');
  download.href = record.url;
  const extension = String(record.url).split('?')[0].split('.').pop() || 'png';
  download.download = 'handraw-' + (record.ratio || 'image').replace(':', '-') + '-' + Date.now() + '.' + extension;
  const meta = [];
  if (record.ratio) meta.push(record.ratio);
  if (record.size) meta.push(record.size);
  if (record.style) meta.push(record.style.id + ' ' + record.style.name);
  if (record.layout) meta.push(record.layout.id + ' ' + record.layout.name);
  if (record.character) meta.push('IP · ' + record.character.name);
  if (record.provider) meta.push(getProviderDefinition(record.provider).name + (record.model ? ' / ' + record.model : ''));
  meta.push(formatDate(record.createdAt));
  byId('resultMeta').textContent = meta.join(' · ');
  setResultState('image');
}

function loadImageForCanvas(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片读取失败。可先下载原图后再裁剪。'));
    image.src = url;
  });
}

function wrapCanvasLines(context, text, maxWidth, maxLines) {
  const tokens = String(text || '').match(/[A-Za-z0-9][A-Za-z0-9'’+./:-]*|\s+|./gu) || [];
  const lines = [];
  let line = '';
  for (const token of tokens) {
    if (/^\s+$/.test(token)) {
      if (line) line += ' ';
      continue;
    }
    const candidate = line + token;
    if (context.measureText(candidate).width > maxWidth && line.trim()) {
      lines.push(line.trim());
      line = token;
    } else {
      line = candidate;
    }
  }
  if (line.trim()) lines.push(line.trim());
  if (lines.length > maxLines) {
    const trimmed = lines.slice(0, maxLines);
    let last = trimmed[maxLines - 1];
    while (last.length > 1 && context.measureText(last + '…').width > maxWidth) {
      last = last.slice(0, -1);
    }
    trimmed[maxLines - 1] = last + '…';
    return trimmed;
  }
  return lines;
}

function drawCoverTitle(context, width, height, ratio) {
  const isZhihu = ratio === '16:9';
  const pad = Math.round(width * 0.064);
  const maxTextWidth = width - pad * 2;
  const title = byId('titleInput').value.trim() || 'Handraw Studio';
  const subtitle = (byId('summaryInput').value.trim() || '372 种视觉风格 · 170 种排版 · 多模型生图').slice(0, 110);
  const eyebrowSize = Math.max(12, Math.round(width * 0.0125));
  const titleSize = Math.round(width * (isZhihu ? 0.046 : 0.074));
  const subtitleSize = Math.max(16, Math.round(width * 0.0175));
  const titleLineHeight = titleSize * 1.22;
  const subtitleLineHeight = subtitleSize * 1.55;

  const shade = context.createLinearGradient(0, height * 0.28, 0, height);
  shade.addColorStop(0, 'rgba(22, 20, 17, 0)');
  shade.addColorStop(0.48, 'rgba(22, 20, 17, 0.48)');
  shade.addColorStop(1, 'rgba(22, 20, 17, 0.88)');
  context.fillStyle = shade;
  context.fillRect(0, 0, width, height);

  context.textBaseline = 'alphabetic';
  context.textAlign = 'left';
  context.font = '600 ' + eyebrowSize + 'px "Bricolage Grotesque", "Microsoft YaHei", sans-serif';
  const eyebrow = 'HANDRAW STUDIO  /  AI 视觉创作台';
  context.font = '700 ' + titleSize + 'px "Microsoft YaHei", "PingFang SC", sans-serif';
  const titleLines = wrapCanvasLines(context, title, maxTextWidth, isZhihu ? 2 : 3);
  context.font = '400 ' + subtitleSize + 'px "Microsoft YaHei", "PingFang SC", sans-serif';
  const subtitleLines = wrapCanvasLines(context, subtitle, maxTextWidth, 2);

  const eyebrowBlock = eyebrowSize + 22;
  const titleBlock = titleLines.length * titleLineHeight;
  const subtitleBlock = subtitleLines.length * subtitleLineHeight;
  const totalHeight = eyebrowBlock + titleBlock + 18 + subtitleBlock;
  let y = height - pad - totalHeight;

  context.fillStyle = '#c84b31';
  context.fillRect(pad, y, Math.round(width * 0.035), 5);
  y += 18;
  context.fillStyle = 'rgba(255, 253, 248, 0.76)';
  context.font = '600 ' + eyebrowSize + 'px "Bricolage Grotesque", "Microsoft YaHei", sans-serif';
  context.fillText(eyebrow, pad, y + eyebrowSize);
  y += eyebrowBlock;

  context.shadowColor = 'rgba(0, 0, 0, 0.22)';
  context.shadowBlur = 16;
  context.shadowOffsetY = 4;
  context.fillStyle = '#fffdf8';
  context.font = '700 ' + titleSize + 'px "Microsoft YaHei", "PingFang SC", sans-serif';
  for (const line of titleLines) {
    context.fillText(line, pad, y + titleSize);
    y += titleLineHeight;
  }
  context.shadowColor = 'transparent';
  context.shadowBlur = 0;
  context.shadowOffsetY = 0;
  y += 12;

  context.fillStyle = 'rgba(255, 253, 248, 0.82)';
  context.font = '400 ' + subtitleSize + 'px "Microsoft YaHei", "PingFang SC", sans-serif';
  for (const line of subtitleLines) {
    context.fillText(line, pad, y + subtitleSize);
    y += subtitleLineHeight;
  }
}

async function exportPlatformImage(withTitle) {
  if (!state.currentImage) return null;
  const ratio = byId('ratioSelect').value;
  const config = state.catalog.ratios[ratio];
  if (!config) return null;
  const button = withTitle ? byId('exportCoverBtn') : byId('exportImageBtn');
  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = '处理中…';
  try {
    const image = await loadImageForCanvas(state.currentImage.url);
    const canvas = document.createElement('canvas');
    canvas.width = config.exportWidth;
    canvas.height = config.exportHeight;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fffdf8';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const sourceAspect = image.naturalWidth / image.naturalHeight;
    const targetAspect = canvas.width / canvas.height;
    let sx = 0;
    let sy = 0;
    let sw = image.naturalWidth;
    let sh = image.naturalHeight;
    if (sourceAspect > targetAspect) {
      sw = image.naturalHeight * targetAspect;
      sx = (image.naturalWidth - sw) / 2;
    } else {
      sh = image.naturalWidth / targetAspect;
      sy = (image.naturalHeight - sh) / 2;
    }
    context.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    if (withTitle) drawCoverTitle(context, canvas.width, canvas.height, ratio);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    state.currentExport = {
      dataUrl,
      size: canvas.width + 'x' + canvas.height,
      ratio,
      title: byId('titleInput').value.trim() || state.currentImage.title || '平台图片导出'
    };
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = 'handraw-' + ratio.replace(':', '-') + '-' + canvas.width + 'x' + canvas.height + (withTitle ? '-cover' : '') + '.jpg';
    document.body.appendChild(link);
    link.click();
    link.remove();
    byId('saveExportBtn').disabled = false;
    toast('已导出 ' + canvas.width + '×' + canvas.height + (withTitle ? ' 封面' : ' 图片'), 'success');
    return state.currentExport;
  } catch (error) {
    toast(error.message, 'error');
    return null;
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

async function saveExportToHistory() {
  if (!state.currentExport) return;
  const button = byId('saveExportBtn');
  button.disabled = true;
  try {
    await api('/api/save-image', {
      method: 'POST',
      body: {
        dataUrl: state.currentExport.dataUrl,
        size: state.currentExport.size,
        ratio: state.currentExport.ratio,
        title: state.currentExport.title,
        prompt: byId('promptInput').value,
        scene: state.scene
      }
    });
    toast('平台尺寸版本已保存到作品历史', 'success');
  } catch (error) {
    toast(error.message, 'error');
    button.disabled = false;
  }
}

async function startPlanning() {
  if (!state.catalog) return;
  const input = collectPromptInput();
  if (state.scene === 'article' && byId('articleInput').value.trim().length < 30) {
    toast('请先粘贴至少 30 个字的文章正文', 'error');
    return;
  }
  if (state.scene === 'xhs-set' && !input.theme && !input.article) {
    toast('请填写小红书主题或要点正文', 'error');
    return;
  }
  const button = byId('planBtn');
  button.disabled = true;
  button.textContent = '正在分析并规划…';
  try {
    const result = await api('/api/plan', {
      method: 'POST',
      body: {
        kind: state.scene === 'xhs-set' ? 'xhs' : 'article',
        article: input.article,
        text: input.article,
        body: input.article,
        topic: input.theme || input.title,
        title: input.title,
        audience: input.audience,
        styleId: input.styleId,
        colorMode: input.colorMode,
        colorIds: input.colorIds,
        ratio: input.ratio,
        characterId: input.characterId,
        includeCover: state.scene !== 'article' || byId('includeArticleCover').checked,
        coverRatio: byId('articleCoverRatio').value
      }
    });
    state.plan = result;
    state.planItems = result.items.map(item => Object.assign({}, item, { status: 'draft', image: null, generating: false }));
    renderPlan();
    byId('planSection').classList.remove('hidden');
    byId('planTitle').textContent = result.kind === 'xhs' ? '小红书组图方案' : '文章封面与插图方案';
    const styleText = result.style ? result.style.id + ' · ' + result.style.name : '不使用固定风格';
    const colorText = result.colors.length ? result.colors.map(color => color.nameZh).join(' + ') : '不使用固定配色';
    const ipText = state.characterId && selectedCharacter() ? '，IP 为「' + selectedCharacter().name + '」' : '';
    const summary = result.kind === 'article'
      ? '判定为' + (result.knowledge ? '知识 / 教程类内容，优先信息图与关键数据保真' : '叙事 / 氛围类内容，优先视觉停顿与隐喻') + '。共 ' + result.items.length + ' 张（' + (result.includeCover ? '1 张封面 + ' : '') + result.illustrationCount + ' 张正文图），统一使用 ' + styleText + '，配色为 ' + colorText + ipText + '。'
      : '共 ' + result.items.length + ' 张，包含 1 张封面与 ' + (result.items.length - 1) + ' 张要点卡片。统一使用 ' + styleText + '，配色为 ' + colorText + ipText + '。';
    byId('planSummary').textContent = summary;
    byId('exportMarkdownBtn').textContent = '导出组图 Markdown';
    byId('exportPackageBtn').classList.toggle('hidden', result.kind !== 'article');
    byId('exportMarkdownBtn').classList.toggle('hidden', result.kind === 'article');
    setTimeout(() => byId('planSection').scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = state.scene === 'xhs-set' ? '生成小红书组图方案' : '规划文章插图';
  }
}

function planCardHtml(item) {
  const status = item.generating ? '生成中…' : item.image ? '已生成' : item.status === 'error' ? '生成失败' : '待生成';
  const kindLabel = item.kind === 'cover' ? '封面' : state.plan.kind === 'xhs' ? '要点卡' : '正文图';
  const errorHtml = item.error ? '<p class="plan-error">' + escapeHtml(item.error) + '</p>' : '';
  const warningHtml = item.warning ? '<p class="plan-warning">' + escapeHtml(item.warning) + '</p>' : '';
  const imageHtml = item.image
    ? '<div class="plan-image"><img src="' + item.image.url + '" alt="' + escapeHtml(item.title) + '"></div>' +
      '<div class="plan-image-actions"><a class="text-btn" href="' + item.image.url + '" download="handraw-plan-' + item.number + '.png">下载这张</a><button class="text-btn" data-plan-copy="' + item.id + '">复制提示词</button></div>'
    : '';
  return '<article class="plan-card" data-plan-card="' + item.id + '">' +
    '<div class="plan-card-head"><span class="plan-number">' + String(item.number).padStart(2, '0') + '</span>' +
      '<div class="plan-card-title"><h3>' + escapeHtml(item.title) + '</h3><p>' + escapeHtml(item.purpose) + '</p></div>' +
      '<span class="plan-layout">' + kindLabel + (item.layoutId ? ' · ' + escapeHtml(item.layoutId) : '') + '</span></div>' +
    '<p class="plan-anchor">锚点：' + escapeHtml(item.anchor) + '</p>' + errorHtml + warningHtml +
    '<textarea class="plan-prompt" data-plan-prompt="' + item.id + '" spellcheck="false">' + escapeHtml(item.prompt) + '</textarea>' +
    '<div class="plan-card-actions"><button class="primary-btn" data-plan-generate="' + item.id + '">' + (item.image ? '重新生成' : '生成这张') + '</button>' +
      '<button class="secondary-btn" data-plan-copy="' + item.id + '">复制</button>' +
      '<span class="plan-status' + (item.image ? ' done' : '') + '">' + status + '</span></div>' +
    '<div class="plan-image-slot">' + imageHtml + '</div></article>';
}

function renderPlan() {
  byId('planGrid').innerHTML = state.planItems.map(planCardHtml).join('');
}

function updatePlanCard(item) {
  const card = document.querySelector('[data-plan-card="' + item.id + '"]');
  if (!card) return;
  const wrapper = document.createElement('div');
  wrapper.innerHTML = planCardHtml(item);
  card.replaceWith(wrapper.firstElementChild);
}

async function generatePlanItem(item) {
  if (item.generating) return false;
  item.generating = true;
  item.status = 'loading';
  item.error = '';
  item.warning = '';
  updatePlanCard(item);
  const layout = state.catalog.layouts.find(entry => entry.id === item.layoutId) || null;
  try {
    let scene = state.plan.kind === 'article' ? 'article-illustration' : 'xhs-card';
    if (item.kind === 'cover') scene = item.ratio === '3:4' ? 'xhs-cover' : 'article-cover';
    const payload = generationRequest(item.prompt, {
      scene: scene,
      title: item.title,
      ratio: item.ratio,
      characterId: state.characterId,
      style: state.plan.style,
      layout: layout,
      colors: state.plan.colors
    });
    const result = await api('/api/generate', { method: 'POST', body: payload });
    item.image = result.image;
    if (result.image.prompt) item.prompt = result.image.prompt;
    item.status = 'done';
    item.warning = result.referenceWarning || '';
    toast('第 ' + item.number + ' 张已生成', 'success');
    return true;
  } catch (error) {
    item.status = 'error';
    item.error = error.message;
    toast('第 ' + item.number + ' 张失败：' + error.message, 'error');
    if (isKeyError(error)) openSettingsDialog();
    return false;
  } finally {
    item.generating = false;
    updatePlanCard(item);
  }
}

async function generateAllPlanItems() {
  if (state.batchGenerating) return;
  const pending = state.planItems.filter(item => !item.image);
  if (!pending.length) {
    toast('全部图片已生成，可在单张卡片上点击重新生成');
    return;
  }
  state.batchGenerating = true;
  const button = byId('generateAllBtn');
  button.disabled = true;
  let completed = 0;
  let failed = 0;
  let stoppedForKey = false;
  for (let index = 0; index < pending.length; index += 1) {
    button.textContent = '正在生成 ' + (index + 1) + ' / ' + pending.length + '…';
    const item = pending[index];
    const ok = await generatePlanItem(item);
    if (ok) completed += 1;
    else {
      failed += 1;
      if (isKeyError({ message: item.error })) {
        stoppedForKey = true;
        break;
      }
    }
  }
  state.batchGenerating = false;
  button.disabled = false;
  button.textContent = '逐张生成全部';
  if (!failed) toast('本组图片已全部生成', 'success');
  else if (stoppedForKey) toast('缺少接口密钥，已暂停后续生成。配置后可继续。', 'error');
  else toast('完成 ' + completed + ' 张，失败 ' + failed + ' 张。可修改提示词后重试失败项。', 'error');
}

function absoluteImageUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  return new URL(url, window.location.origin).href;
}

function triggerFileDownload(url, filename) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

async function exportArticlePackage() {
  if (!state.plan || state.plan.kind !== 'article') return;
  const article = byId('articleInput').value.trim();
  if (article.length < 30) {
    toast('文章正文已变化或内容不足，请检查后重新规划', 'error');
    return;
  }
  const button = byId('exportPackageBtn');
  button.disabled = true;
  button.textContent = '正在打包…';
  try {
    const result = await api('/api/export-article', {
      method: 'POST',
      body: {
        article: article,
        title: byId('titleInput').value.trim() || state.plan.title || '',
        items: state.planItems.map(item => ({
          kind: item.kind,
          number: item.number,
          blockIndex: item.blockIndex,
          title: item.title,
          purpose: item.purpose,
          imageId: item.image ? item.image.id : ''
        }))
      }
    });
    triggerFileDownload(result.zipUrl, 'article-illustrated-' + result.exportId + '.zip');
    if (result.missing.length) {
      toast('已打包 ' + result.imageCount + ' 张图片，另有 ' + result.missing.length + ' 个点位尚未生成', 'error');
    } else {
      toast('图文包已导出，包含 Markdown 和 ' + result.imageCount + ' 张相对路径图片', 'success');
    }
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = '导出图文 ZIP';
  }
}

function exportPlanMarkdown() {
  if (!state.plan) return;
  if (state.plan.kind === 'article') {
    exportArticlePackage();
    return;
  }
  const title = byId('titleInput').value.trim() || byId('themeInput').value.trim() || '小红书图文组图';
  let markdown = '# ' + title + '\n\n';
  if (state.plan.audience) markdown += '目标读者：' + state.plan.audience + '\n\n';
  for (const item of state.planItems) {
    markdown += '## ' + String(item.number).padStart(2, '0') + ' · ' + item.title + '\n\n';
    markdown += item.anchor + '\n\n';
    if (item.image) markdown += '![' + item.title.replace(/\]/g, '') + '](' + absoluteImageUrl(item.image.url) + ')\n\n';
  }
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'xiaohongshu_cards.md';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('小红书组图 Markdown 已导出', 'success');
}

async function loadHistory() {
  const grid = byId('historyGrid');
  grid.innerHTML = '<p class="page-description">正在读取作品…</p>';
  try {
    const data = await api('/api/history');
    state.history = data.items || [];
    byId('historyEmpty').classList.toggle('hidden', state.history.length !== 0);
    grid.innerHTML = state.history.map(record => {
      const title = record.title || (record.style ? record.style.name : '未命名作品');
      const meta = [record.ratio, record.style ? record.style.id : '', record.character ? 'IP ' + record.character.name : '', record.provider ? getProviderDefinition(record.provider).name : '', formatDate(record.createdAt)].filter(Boolean).join(' · ');
      return '<article class="history-card">' +
        '<button class="history-image" data-history-action="open" data-history-id="' + record.id + '"><img src="' + record.url + '" alt="' + escapeHtml(title) + '" loading="lazy"></button>' +
        '<div class="history-body"><h3>' + escapeHtml(title) + '</h3><div class="history-meta">' + escapeHtml(meta) + '</div>' +
        '<p class="history-prompt">' + escapeHtml(record.prompt) + '</p>' +
        '<div class="history-actions"><button class="text-btn" data-history-action="reuse" data-history-id="' + record.id + '">复用提示词</button>' +
        '<button class="text-btn" data-history-action="copy" data-history-id="' + record.id + '">复制</button>' +
        '<a class="text-btn" href="' + record.url + '" download="handraw-history-' + record.id.slice(0, 8) + '">下载</a>' +
        '<button class="text-btn danger-text" data-history-action="delete" data-history-id="' + record.id + '">删除</button></div></div></article>';
    }).join('');
  } catch (error) {
    grid.innerHTML = '';
    toast(error.message, 'error');
  }
}


async function deleteHistoryRecord(record) {
  if (!window.confirm('删除这条作品？对应的本地图片也会移除，此操作不可撤销。')) return;
  try {
    await api('/api/history/' + encodeURIComponent(record.id), { method: 'DELETE' });
    if (state.currentImage && state.currentImage.id === record.id) {
      state.currentImage = null;
      setResultState('empty');
    }
    await loadHistory();
    toast('作品已删除');
  } catch (error) {
    toast(error.message, 'error');
  }
}

function findHistoryRecord(id) {
  return (state.history || []).find(record => record.id === id);
}

function reuseHistoryRecord(record) {
  if (!record) return;
  state.selectedStyleId = record.style ? record.style.id : '';
  updateSelectedStyleDisplay();
  if (record.layout && byId('layoutSelect').querySelector('option[value="' + record.layout.id + '"]')) {
    byId('layoutSelect').value = record.layout.id;
  } else {
    byId('layoutSelect').value = '';
  }
  if (record.colors && record.colors.length) {
    state.colorMode = 'manual';
    state.colorIds = record.colors.map(color => color.id);
    byId('colorMode').value = 'manual';
  }
  renderColorOptions();
  if (record.ratio && state.catalog.ratios[record.ratio]) byId('ratioSelect').value = record.ratio;
  if (record.provider && state.providers.some(provider => provider.id === record.provider)) {
    applyProvider(record.provider, record.model);
  }
  if (record.character && state.characters.some(character => character.id === record.character.id)) {
    state.characterId = record.character.id;
    writeStorage('handraw_character_id', state.characterId);
    renderCharacterOptions();
  }
  byId('promptInput').value = record.prompt;
  state.promptDirty = true;
  updatePromptCount();
  state.compiled = { style: record.style, layout: record.layout, colors: record.colors || [] };
  showResultImage(record);
  switchView('studio');
  toast('提示词和创作参数已载入，可继续修改');
}

function openImageDialog(url) {
  byId('dialogImage').src = url;
  byId('imageDialog').showModal();
}

function updateSettingsKeyState() {
  const providerId = byId('settingsProviderSelect').value || state.providerId;
  const provider = getProviderDefinition(providerId);
  const localKey = getProviderKey(providerId, 'local');
  const sessionKey = getProviderKey(providerId, 'session');
  byId('providerKeyInput').value = localKey || sessionKey;
  byId('rememberKey').checked = Boolean(localKey);
  byId('providerKeyLabel').textContent = '本机 ' + (provider.keyEnv || 'API Key');
  byId('providerKeyInput').placeholder = '输入 ' + (provider.keyEnv || 'API Key');
  const stateBox = byId('serverKeyState');
  if (provider.serverKeyConfigured) {
    stateBox.textContent = '服务器已检测到 ' + provider.keyEnv + '。留空并保存可清除浏览器覆盖，继续使用服务器密钥。';
    stateBox.className = 'server-key-state ready';
  } else {
    stateBox.textContent = '服务器未检测到 ' + (provider.keyEnv || '密钥') + '。可在下方填写本机 API Key。';
    stateBox.className = 'server-key-state';
  }
}

function openSettingsDialog() {
  renderProviderSelectors();
  byId('settingsProviderSelect').value = state.providerId;
  updateSettingsKeyState();
  if (!byId('settingsDialog').open) byId('settingsDialog').showModal();
}

async function refreshApiStatus() {
  try {
    const status = await api('/api/status');
    state.providers = status.providers || [];
    renderProviderSelectors();
    applyProvider(state.providerId, readStorage('handraw_model_' + state.providerId, ''));
    if (byId('settingsDialog').open) updateSettingsKeyState();
  } catch {
    byId('apiStatus').className = 'api-status missing';
    byId('apiStatusText').textContent = '服务未连接';
  }
}

function bindEvents() {
  document.querySelectorAll('[data-view]').forEach(button => {
    button.addEventListener('click', () => switchView(button.dataset.view));
  });
  byId('startCreating').addEventListener('click', () => switchView('studio'));
  byId('browseLayouts').addEventListener('click', () => {
    setLibrary('layouts');
    document.querySelector('.library-shell').scrollIntoView({ behavior: 'smooth' });
  });
  document.querySelectorAll('.library-tab').forEach(button => {
    button.addEventListener('click', () => setLibrary(button.dataset.library));
  });
  byId('librarySearch').addEventListener('input', event => {
    state.query = event.target.value;
    state.visibleCount = 36;
    renderGallery();
  });
  byId('categorySelect').addEventListener('change', event => {
    state.category = event.target.value;
    state.visibleCount = 36;
    renderGallery();
  });
  byId('showFavorites').addEventListener('click', event => {
    state.favoritesOnly = !state.favoritesOnly;
    event.currentTarget.classList.toggle('active', state.favoritesOnly);
    state.visibleCount = 36;
    renderGallery();
  });
  byId('clearFilters').addEventListener('click', () => {
    state.query = '';
    state.category = '';
    state.favoritesOnly = false;
    byId('librarySearch').value = '';
    byId('categorySelect').value = '';
    byId('showFavorites').classList.remove('active');
    state.visibleCount = 36;
    renderGallery();
  });
  byId('loadMore').addEventListener('click', () => {
    state.visibleCount += 36;
    renderGallery();
  });
  byId('galleryGrid').addEventListener('click', event => {
    const favorite = event.target.closest('[data-fav-id]');
    if (favorite) {
      event.stopPropagation();
      toggleFavorite(favorite.dataset.favKind, favorite.dataset.favId);
      return;
    }
    const open = event.target.closest('[data-open-id]');
    if (open) openDetail(open.dataset.openKind, open.dataset.openId);
  });
  byId('detailContent').addEventListener('click', event => {
    const useButton = event.target.closest('[data-use-id]');
    if (useButton) {
      useAsset(useButton.dataset.useKind, useButton.dataset.useId);
      return;
    }
    if (event.target.id === 'copyDetailPrompt') {
      copyText(byId('detailPromptPreview').textContent);
    }
  });
  byId('closeDetail').addEventListener('click', () => byId('detailDialog').close());
  byId('detailDialog').addEventListener('click', event => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  });

  document.querySelectorAll('.scene-tab').forEach(button => {
    button.addEventListener('click', () => applyScene(button.dataset.scene, true));
  });
  for (const id of ['themeInput', 'titleInput', 'summaryInput', 'audienceInput', 'additionalInput']) {
    byId(id).addEventListener('input', schedulePromptCompile);
  }
  byId('articleInput').addEventListener('input', schedulePromptCompile);
  byId('promptInput').addEventListener('input', event => {
    state.promptDirty = true;
    updatePromptCount();
  });
  byId('compilePromptBtn').addEventListener('click', () => {
    state.promptDirty = false;
    refreshPrompt(true);
  });
  byId('copyPromptBtn').addEventListener('click', () => copyText(byId('promptInput').value));
  byId('recommendStyleBtn').addEventListener('click', recommendStyleNow);
  byId('selectedStyle').addEventListener('click', () => {
    setLibrary('styles');
    switchView('gallery');
    setTimeout(() => document.querySelector('.library-shell').scrollIntoView({ behavior: 'smooth' }), 60);
  });
  byId('clearStyleBtn').addEventListener('click', () => {
    state.selectedStyleId = state.selectedStyleId === 'none' ? '' : 'none';
    updateSelectedStyleDisplay();
    refreshPrompt(true);
  });
  byId('layoutSelect').addEventListener('change', () => refreshPrompt(true));
  byId('ratioSelect').addEventListener('change', () => {
    updateResultSize();
    schedulePromptCompile();
  });
  byId('modeSelect').addEventListener('change', () => refreshPrompt(true));
  byId('providerSelect').addEventListener('change', event => applyProvider(event.target.value));
  byId('modelInput').addEventListener('input', event => {
    state.modelId = event.target.value.trim();
    writeStorage('handraw_model_' + state.providerId, state.modelId);
  });
  byId('characterSelect').addEventListener('change', event => {
    state.characterId = event.target.value;
    writeStorage('handraw_character_id', state.characterId);
    updateCharacterHint();
    refreshPrompt(true);
  });
  byId('manageCharactersBtn').addEventListener('click', openCharactersDialog);
  byId('closeCharacters').addEventListener('click', () => byId('charactersDialog').close());
  byId('charactersDialog').addEventListener('click', event => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  });
  byId('characterFileInput').addEventListener('change', event => {
    const file = event.target.files[0];
    state.characterDraftHistoryId = '';
    if (file) previewCharacterImage(URL.createObjectURL(file));
    else previewCharacterImage('');
  });
  byId('useCurrentCharacterImage').addEventListener('click', () => {
    if (!state.currentImage) {
      toast('请先在创作台生成或打开一张图片', 'error');
      return;
    }
    state.characterDraftHistoryId = state.currentImage.id;
    byId('characterFileInput').value = '';
    previewCharacterImage(state.currentImage.url);
    toast('已选用当前生成结果作为参考图');
  });
  byId('createCharacterBtn').addEventListener('click', createCharacter);
  byId('characterList').addEventListener('click', event => {
    const useButton = event.target.closest('[data-character-use]');
    const deleteButton = event.target.closest('[data-character-delete]');
    if (useButton) {
      state.characterId = useButton.dataset.characterUse;
      writeStorage('handraw_character_id', state.characterId);
      renderCharacterOptions();
      byId('charactersDialog').close();
      refreshPrompt(true);
    }
    if (deleteButton) {
      deleteCharacter(state.characters.find(character => character.id === deleteButton.dataset.characterDelete));
    }
  });
  byId('articleCoverRatio').disabled = !byId('includeArticleCover').checked;
  byId('includeArticleCover').addEventListener('change', event => {
    byId('articleCoverRatio').disabled = !event.target.checked;
  });
  byId('colorMode').addEventListener('change', event => {
    state.colorMode = event.target.value;
    if (state.colorMode === 'manual' && !state.colorIds.length && state.catalog.colors.length) {
      state.colorIds = [state.catalog.colors[0].id];
    }
    renderColorOptions();
    refreshPrompt(true);
  });
  byId('colorOptions').addEventListener('click', event => {
    const chip = event.target.closest('[data-color-id]');
    if (!chip || state.colorMode !== 'manual') return;
    const id = chip.dataset.colorId;
    if (state.colorIds.includes(id)) state.colorIds = state.colorIds.filter(item => item !== id);
    else if (state.colorIds.length < 3) state.colorIds.push(id);
    else toast('最多选择 3 种颜色');
    renderColorOptions();
    refreshPrompt(true);
  });
  byId('analyzeArticleBtn').addEventListener('click', analyzeArticleNow);
  byId('planBtn').addEventListener('click', startPlanning);
  byId('generateBtn').addEventListener('click', generateCurrentImage);
  byId('retryGenerateBtn').addEventListener('click', generateCurrentImage);
  byId('openImageModal').addEventListener('click', () => {
    if (state.currentImage) openImageDialog(state.currentImage.url);
  });
  byId('closeImage').addEventListener('click', () => byId('imageDialog').close());
  byId('imageDialog').addEventListener('click', event => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  });
  byId('exportImageBtn').addEventListener('click', () => exportPlatformImage(false));
  byId('exportCoverBtn').addEventListener('click', () => exportPlatformImage(true));
  byId('saveExportBtn').addEventListener('click', saveExportToHistory);
  byId('saveExportBtn').disabled = true;
  byId('resetStudio').addEventListener('click', () => {
    for (const id of ['themeInput', 'articleInput', 'titleInput', 'summaryInput', 'audienceInput', 'additionalInput']) byId(id).value = '';
    state.selectedStyleId = '';
    state.colorIds = [];
    state.colorMode = 'auto';
    byId('colorMode').value = 'auto';
    byId('layoutSelect').value = '';
    updateSelectedStyleDisplay();
    renderColorOptions();
    state.currentImage = null;
    state.currentExport = null;
    setResultState('empty');
    applyScene(state.scene, true);
  });

  byId('planGrid').addEventListener('input', event => {
    const textarea = event.target.closest('[data-plan-prompt]');
    if (!textarea) return;
    const item = state.planItems.find(entry => entry.id === textarea.dataset.planPrompt);
    if (item) item.prompt = textarea.value;
  });
  byId('planGrid').addEventListener('click', event => {
    const generateButton = event.target.closest('[data-plan-generate]');
    if (generateButton) {
      const item = state.planItems.find(entry => entry.id === generateButton.dataset.planGenerate);
      if (item) generatePlanItem(item);
      return;
    }
    const copyButton = event.target.closest('[data-plan-copy]');
    if (copyButton) {
      const item = state.planItems.find(entry => entry.id === copyButton.dataset.planCopy);
      if (item) copyText(item.prompt);
    }
  });
  byId('generateAllBtn').addEventListener('click', generateAllPlanItems);
  byId('exportMarkdownBtn').addEventListener('click', exportPlanMarkdown);
  byId('exportPackageBtn').addEventListener('click', exportArticlePackage);
  byId('refreshHistoryBtn').addEventListener('click', loadHistory);
  byId('historyGrid').addEventListener('click', event => {
    const action = event.target.closest('[data-history-action]');
    if (!action) return;
    const record = findHistoryRecord(action.dataset.historyId);
    if (!record) return;
    if (action.dataset.historyAction === 'open') openImageDialog(record.url);
    if (action.dataset.historyAction === 'reuse') reuseHistoryRecord(record);
    if (action.dataset.historyAction === 'copy') copyText(record.prompt);
    if (action.dataset.historyAction === 'delete') deleteHistoryRecord(record);
  });

  byId('openSettings').addEventListener('click', openSettingsDialog);
  byId('closeSettings').addEventListener('click', () => byId('settingsDialog').close());
  byId('settingsProviderSelect').addEventListener('change', updateSettingsKeyState);
  byId('saveSettingsBtn').addEventListener('click', () => {
    const providerId = byId('settingsProviderSelect').value || state.providerId;
    const key = byId('providerKeyInput').value.trim();
    setProviderKey(providerId, key, byId('rememberKey').checked);
    applyProvider(providerId);
    byId('settingsDialog').close();
    refreshApiStatus();
    toast(key ? '本机 API Key 已保存' : '已清除该服务商的浏览器密钥覆盖', 'success');
  });
  byId('clearKeyBtn').addEventListener('click', () => {
    const providerId = byId('settingsProviderSelect').value || state.providerId;
    setProviderKey(providerId, '', false);
    byId('providerKeyInput').value = '';
    updateSettingsKeyState();
    refreshApiStatus();
    toast('已清除当前服务商的浏览器密钥');
  });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && state.view === 'studio') {
      event.preventDefault();
      generateCurrentImage();
    }
  });
}

async function init() {
  try {
    const favorites = JSON.parse(readStorage('handraw_favorites', '[]'));
    if (Array.isArray(favorites)) state.favorites = new Set(favorites);
  } catch {
    state.favorites = new Set();
  }
  state.providerId = readStorage('handraw_provider', 'agnes') || 'agnes';
  state.characterId = readStorage('handraw_character_id', '') || '';
  bindEvents();
  renderProviderSelectors();
  applyProvider(state.providerId, readStorage('handraw_model_' + state.providerId, ''));
  await refreshApiStatus();
  await loadCharacters();
  updateSelectedStyleDisplay();
  try {
    state.catalog = await api('/api/catalog');
    setupCatalog();
    setLibrary('styles');
    applyScene('free', false);
    updateSelectedStyleDisplay();
    await refreshPrompt(true);
  } catch (error) {
    byId('resultCount').textContent = '图库加载失败：' + error.message;
    toast(error.message, 'error');
  }
}

init();
