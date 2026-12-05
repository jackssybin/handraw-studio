const PROVIDERS = [
  {
    id: 'agnes',
    name: 'Agnes',
    description: 'Agnes Image，适合手绘、信息图与营销视觉。',
    defaultModel: 'agnes-image-2.1-flash',
    models: ['agnes-image-2.1-flash'],
    keyEnv: 'AGNES_API_KEY',
    keyEnvs: ['AGNES_API_KEY', 'AGNES_TOKEN'],
    baseEnv: 'AGNES_API_BASE',
    defaultBase: 'https://apihub.agnes-ai.com',
    references: 'remote-or-data-url',
    referenceLimit: 4,
    referenceHint: '支持图片 URL。本地 IP 图会尝试以 data URL 发送；若服务端不接受，可改用其他支持参考图的模型。'
  },
  {
    id: 'openai',
    name: 'OpenAI',
    description: 'GPT Image 系列，支持通过图片编辑接口参考 IP 形象。',
    defaultModel: 'gpt-image-2',
    models: ['gpt-image-2', 'gpt-image-1'],
    keyEnv: 'OPENAI_API_KEY',
    keyEnvs: ['OPENAI_API_KEY'],
    baseEnv: 'OPENAI_BASE_URL',
    defaultBase: 'https://api.openai.com/v1',
    references: 'multipart',
    referenceLimit: 4,
    referenceHint: 'GPT Image 模型支持参考图；DALL-E 等旧模型使用纯文字 IP 描述。'
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    description: 'Gemini 多模态图像模型，可直接读取 IP 参考图。',
    defaultModel: 'gemini-3-pro-image',
    models: ['gemini-3-pro-image', 'gemini-3.1-flash-image', 'gemini-2.5-flash-image'],
    keyEnv: 'GEMINI_API_KEY',
    keyEnvs: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    baseEnv: 'GOOGLE_BASE_URL',
    defaultBase: 'https://generativelanguage.googleapis.com/v1beta',
    references: 'inline-data',
    referenceLimit: 4,
    referenceHint: 'Gemini 多模态模型支持内联参考图。'
  },
  {
    id: 'seedream',
    name: '火山 Seedream',
    description: '豆包 Seedream，适合中文营销视觉与多图参考。',
    defaultModel: 'doubao-seedream-5-0-260128',
    models: ['doubao-seedream-5-0-260128', 'doubao-seedream-4-0-250828'],
    keyEnv: 'ARK_API_KEY',
    keyEnvs: ['ARK_API_KEY'],
    baseEnv: 'SEEDREAM_BASE_URL',
    defaultBase: 'https://ark.cn-beijing.volces.com/api/v3',
    references: 'data-url',
    referenceLimit: 4,
    referenceHint: 'Seedream 4.0 及以上支持参考图，也可填写方舟推理接入点 ID。'
  },
  {
    id: 'dashscope',
    name: '阿里通义万相',
    description: 'Qwen Image 与 Wan 图像模型，适合中文信息图和文章配图。',
    defaultModel: 'qwen-image-2.0-pro',
    models: ['qwen-image-2.0-pro', 'wan2.7-image-pro', 'wan2.7-image'],
    keyEnv: 'DASHSCOPE_API_KEY',
    keyEnvs: ['DASHSCOPE_API_KEY'],
    baseEnv: 'DASHSCOPE_BASE_URL',
    defaultBase: 'https://dashscope.aliyuncs.com',
    references: 'wan-only',
    referenceLimit: 4,
    referenceHint: 'Wan 2.7 图像模型支持参考图；Qwen Image 使用 IP 文字设定。'
  }
];

function getProvider(providerId) {
  return PROVIDERS.find(provider => provider.id === providerId) || PROVIDERS[0];
}

function providerStatus(env) {
  return PROVIDERS.map(provider => ({
    id: provider.id,
    name: provider.name,
    description: provider.description,
    defaultModel: provider.defaultModel,
    models: provider.models,
    keyEnv: provider.keyEnv,
    references: provider.references,
    referenceLimit: provider.referenceLimit,
    referenceHint: provider.referenceHint,
    serverKeyConfigured: provider.keyEnvs.some(name => Boolean(env[name]))
  }));
}

function providerApiKey(provider, headers, env) {
  const browserKey = String(headers['x-provider-key'] || '').trim();
  if (browserKey) return browserKey;
  if (provider.id === 'agnes') {
    const legacyKey = String(headers['x-agnes-key'] || '').trim();
    if (legacyKey) return legacyKey;
  }
  for (const name of provider.keyEnvs) {
    if (env[name]) return env[name];
  }
  return '';
}

function providerBase(provider, env) {
  return String(env[provider.baseEnv] || provider.defaultBase).replace(/\/+$/, '');
}

function normalizeModel(provider, requestedModel) {
  const model = String(requestedModel || provider.defaultModel).trim();
  if (!model || model.length > 180 || !/^[a-zA-Z0-9._:/-]+$/.test(model)) {
    const error = new Error('模型 ID 无效，可填写服务商提供的准确模型或接入点 ID');
    error.status = 400;
    throw error;
  }
  return model.replace(/^models\//, '');
}

function ratioValue(ratio, size) {
  const match = String(ratio || '').match(/^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/);
  if (match) return Number(match[1]) / Number(match[2]);
  const dimensions = String(size || '').match(/^(\d+)x(\d+)$/i);
  if (dimensions) return Number(dimensions[1]) / Number(dimensions[2]);
  return 1;
}

function roundToMultiple(value, multiple) {
  return Math.max(multiple, Math.round(value / multiple) * multiple);
}

function openAISize(model, ratio, size) {
  const value = ratioValue(ratio, size);
  if (model.includes('gpt-image-2')) {
    const limited = Math.max(1 / 3, Math.min(3, value));
    if (Math.abs(limited - 1) < 0.08) return '1024x1024';
    const landscape = limited >= 1;
    let width = landscape ? 1024 : roundToMultiple(1024 * limited, 16);
    let height = landscape ? roundToMultiple(1024 / limited, 16) : 1024;
    while (width * height < 655360) {
      if (landscape) {
        width += 16;
        height = roundToMultiple(width / limited, 16);
      } else {
        height += 16;
        width = roundToMultiple(height * limited, 16);
      }
    }
    return width + 'x' + height;
  }
  if (model.includes('dall-e-3')) {
    if (value > 1.2) return '1792x1024';
    if (value < 0.83) return '1024x1792';
    return '1024x1024';
  }
  if (value > 1.2) return '1536x1024';
  if (value < 0.83) return '1024x1536';
  return '1024x1024';
}

const QWEN_RATIO_SIZES = {
  '1:1': '1024*1024', '2:3': '768*1152', '3:2': '1152*768',
  '3:4': '960*1280', '4:3': '1280*960', '9:16': '720*1280',
  '16:9': '1280*720', '21:9': '1344*576'
};

function nearestAspectRatio(ratio) {
  const supported = ['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9'];
  const value = ratioValue(ratio, '');
  let best = '1:1';
  let bestDistance = Infinity;
  for (const candidate of supported) {
    const parts = candidate.split(':').map(Number);
    const distance = Math.abs(Math.log((parts[0] / parts[1]) / value));
    if (distance < bestDistance) {
      bestDistance = distance;
      best = candidate;
    }
  }
  return best;
}

function dashscopeSize(model, ratio, size) {
  if (model.includes('qwen-image-2.0')) {
    return QWEN_RATIO_SIZES[nearestAspectRatio(ratio || size)] || '1024*1024';
  }
  return String(size || '1024x1024').replace(/x/i, '*');
}

function safeProviderMessage(providerName, status, payload, responseText, apiKey) {
  let message = '';
  if (payload && typeof payload === 'object') {
    const error = payload.error;
    if (error && typeof error === 'object') message = String(error.message || error.type || error.code || '');
    else if (typeof error === 'string') message = error;
    if (!message && payload.message) message = String(payload.message);
    if (!message && payload.output && payload.output.message) message = String(payload.output.message);
  }
  if (!message) message = String(responseText || '').slice(0, 700);
  message = message.split(apiKey || '___no_key___').join('[hidden]');
  return providerName + ' 请求失败（HTTP ' + status + '）：' + message.slice(0, 900);
}

async function requestJson(url, options, context) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 190000);
  let response;
  let responseText = '';
  try {
    response = await fetch(url, {
      method: options.method || 'POST',
      headers: options.headers || {},
      body: options.body,
      signal: controller.signal
    });
    responseText = await response.text();
  } catch (error) {
    const message = error.name === 'AbortError'
      ? context.provider.name + ' 生成超时，请稍后重试'
      : '无法连接 ' + context.provider.name + ' 服务：' + error.message;
    const wrapped = new Error(message);
    wrapped.status = 502;
    throw wrapped;
  } finally {
    clearTimeout(timeout);
  }
  let payload = null;
  try { payload = JSON.parse(responseText); } catch { payload = null; }
  if (!response.ok || (payload && payload.error)) {
    const error = new Error(safeProviderMessage(
      context.provider.name,
      response.status,
      payload,
      responseText,
      context.apiKey
    ));
    error.status = response.status >= 400 && response.status < 500 ? response.status : 502;
    throw error;
  }
  if (!payload) {
    const error = new Error(context.provider.name + ' 返回了无法解析的响应');
    error.status = 502;
    throw error;
  }
  return payload;
}

function collectImages(value, output) {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) collectImages(item, output);
    return;
  }
  for (const [key, nested] of Object.entries(value)) {
    if ((key === 'url' || key === 'image_url') && typeof nested === 'string' && /^https?:\/\//i.test(nested)) {
      output.push({ kind: 'url', value: nested });
    } else if (['b64_json', 'imageBytes', 'bytesBase64Encoded', 'result_image'].includes(key) && typeof nested === 'string') {
      if (/^https?:\/\//i.test(nested)) output.push({ kind: 'url', value: nested });
      else if (nested.length > 100) output.push({ kind: 'b64', value: nested });
    } else if (nested && typeof nested === 'object') {
      collectImages(nested, output);
    }
  }
}

function dataUrlParts(dataUrl) {
  const match = String(dataUrl || '').match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  return { mimeType: match[1].toLowerCase(), buffer: Buffer.from(match[2], 'base64') };
}

async function generateAgnes(context) {
  const payload = {
    model: context.model,
    prompt: context.prompt,
    size: context.size,
    extra_body: { response_format: 'url' }
  };
  const references = context.references || [];
  if (references.length) {
    payload.extra_body.image = references
      .map(reference => reference.remoteUrl || reference.dataUrl)
      .filter(Boolean)
      .slice(0, context.provider.referenceLimit);
  }
  const data = await requestJson(context.base + '/v1/images/generations', {
    headers: {
      Authorization: 'Bearer ' + context.apiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  }, context);
  const sources = [];
  collectImages(data, sources);
  return sources;
}

async function generateOpenAI(context) {
  const references = (context.references || []).filter(reference => reference.dataUrl);
  const size = openAISize(context.model, context.ratio, context.size);
  let requestBody;
  const headers = { Authorization: 'Bearer ' + context.apiKey };
  let url = context.base + '/images/generations';
  if (references.length && context.model.includes('gpt-image')) {
    const form = new FormData();
    form.append('model', context.model);
    form.append('prompt', context.prompt);
    form.append('size', size);
    for (const reference of references.slice(0, context.provider.referenceLimit)) {
      const image = dataUrlParts(reference.dataUrl);
      if (!image) continue;
      const extension = image.mimeType === 'image/jpeg' ? 'jpg' : image.mimeType.split('/')[1];
      form.append('image[]', new Blob([image.buffer], { type: image.mimeType }), 'ip-reference.' + extension);
    }
    url = context.base + '/images/edits';
    requestBody = form;
  } else {
    headers['Content-Type'] = 'application/json';
    requestBody = JSON.stringify({ model: context.model, prompt: context.prompt, size: size, n: 1 });
  }
  const data = await requestJson(url, { headers: headers, body: requestBody }, context);
  const sources = [];
  collectImages(data, sources);
  return sources;
}

async function generateGemini(context) {
  const parts = [];
  for (const reference of (context.references || []).slice(0, context.provider.referenceLimit)) {
    const image = dataUrlParts(reference.dataUrl);
    if (image) {
      parts.push({
        inlineData: { mimeType: image.mimeType, data: image.buffer.toString('base64') }
      });
    }
  }
  parts.push({ text: context.prompt });
  const generationConfig = { responseModalities: ['IMAGE'] };
  if (context.model.includes('gemini-3')) {
    generationConfig.imageConfig = {
      aspectRatio: nearestAspectRatio(context.ratio || context.size),
      imageSize: '1K'
    };
  }
  const url = context.base + '/models/' + encodeURIComponent(context.model) + ':generateContent';
  const data = await requestJson(url, {
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': context.apiKey
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: parts }],
      generationConfig: generationConfig
    })
  }, context);
  const sources = [];
  for (const candidate of data.candidates || []) {
    for (const part of (candidate.content && candidate.content.parts) || []) {
      const inlineData = part.inlineData || part.inline_data;
      if (inlineData && inlineData.data) sources.push({ kind: 'b64', value: inlineData.data });
    }
  }
  return sources;
}

async function generateSeedream(context) {
  const payload = {
    model: context.model,
    prompt: context.prompt,
    size: context.size,
    response_format: 'url',
    watermark: false
  };
  if (context.model.includes('seedream-5')) payload.output_format = 'png';
  const references = (context.references || [])
    .filter(reference => reference.dataUrl)
    .slice(0, context.provider.referenceLimit);
  if (references.length) {
    const images = references.map(reference => reference.dataUrl);
    payload.image = images.length === 1 ? images[0] : images;
  }
  const data = await requestJson(context.base + '/images/generations', {
    headers: {
      Authorization: 'Bearer ' + context.apiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  }, context);
  const sources = [];
  collectImages(data, sources);
  return sources;
}

async function generateDashscope(context) {
  const isWan = context.model.includes('wan');
  const content = [];
  if (isWan) {
    for (const reference of (context.references || []).slice(0, context.provider.referenceLimit)) {
      if (reference.dataUrl) content.push({ image: reference.dataUrl });
    }
  }
  content.push({ text: context.prompt });
  const parameters = isWan
    ? { size: dashscopeSize(context.model, context.ratio, context.size), n: 1, watermark: false }
    : {
        size: dashscopeSize(context.model, context.ratio, context.size),
        n: 1,
        prompt_extend: false,
        watermark: false
      };
  const data = await requestJson(
    context.base + '/api/v1/services/aigc/multimodal-generation/generation',
    {
      headers: {
        Authorization: 'Bearer ' + context.apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: context.model,
        input: { messages: [{ role: 'user', content: content }] },
        parameters: parameters
      })
    },
    context
  );
  const sources = [];
  collectImages(data, sources);
  return sources;
}

function modelSupportsReferences(provider, model) {
  if (!provider || provider.id === 'dashscope') return provider.id === 'dashscope' && String(model || '').includes('wan');
  if (provider.id === 'openai') return String(model || '').includes('gpt-image');
  return ['agnes', 'gemini', 'seedream'].includes(provider.id);
}

async function generate(context) {
  const provider = context.provider;
  const model = context.model;
  const referencesUsed = modelSupportsReferences(provider, model) &&
    (context.references || []).some(reference => reference.dataUrl || reference.remoteUrl);
  let sources;
  if (provider.id === 'openai') sources = await generateOpenAI(context);
  else if (provider.id === 'gemini') sources = await generateGemini(context);
  else if (provider.id === 'seedream') sources = await generateSeedream(context);
  else if (provider.id === 'dashscope') sources = await generateDashscope(context);
  else sources = await generateAgnes(context);
  return { sources: sources, referencesUsed: referencesUsed };
}

module.exports = {
  PROVIDERS,
  getProvider,
  providerStatus,
  providerApiKey,
  providerBase,
  normalizeModel,
  modelSupportsReferences,
  nearestAspectRatio,
  openAISize,
  dashscopeSize,
  generate,
  collectImages
};
