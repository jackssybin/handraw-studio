const GRAPHIC_TEXT_SUFFIX = '【如果主题直白包含画面元素那就按主题出图，文案由你来升华，但是不要直接描述画面。 如果主题比较概念化，那么文案和主题尽量保持一致，如果文案较长由你提炼，由你先设计画面隐喻（人类和非人类都行）再出图   。    文字参与构图，图文一体】';

function normalizeStyleId(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^\d+$/.test(raw)) return String(Number(raw)).padStart(3, '0');
  const match = raw.match(/^([a-z]{2})[-_]?(\d+)$/i);
  if (match) return match[1].toUpperCase() + '-' + String(Number(match[2])).padStart(3, '0');
  return raw.toUpperCase();
}

function resolveStyle(catalog, value) {
  const id = normalizeStyleId(value);
  if (!id) return null;
  return catalog.styles.find(style => style.id === id || style.legacy === id) || null;
}

function resolveLayout(catalog, value) {
  const id = String(value || '').trim().toUpperCase();
  if (!id) return null;
  return catalog.layouts.find(layout => layout.id === id) || null;
}

function resolveColor(catalog, value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const idMatch = raw.match(/^c[-_]?(\d+)$/i);
  if (idMatch) {
    const id = 'C-' + String(Number(idMatch[1])).padStart(2, '0');
    return catalog.colors.find(color => color.id === id) || null;
  }
  const lower = raw.toLowerCase();
  return catalog.colors.find(color =>
    color.nameZh.includes(raw) ||
    color.nameEn.toLowerCase().includes(lower)
  ) || null;
}

function positiveTraits(traits) {
  return String(traits || '')
    .split(/[；;。]/)
    .map(part => part.trim())
    .filter(Boolean)
    .filter(part => !/避免|不要|不准|禁止/.test(part))
    .join('；');
}

function hashText(text) {
  let hash = 2166136261;
  for (const char of String(text)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0);
}

function queryNgrams(text) {
  const normalized = String(text || '').toLowerCase();
  const runs = normalized.match(/[\u4e00-\u9fa5]+/g) || [];
  const ngrams = new Set();
  for (const run of runs) {
    for (let size = 2; size <= 4; size += 1) {
      for (let index = 0; index <= run.length - size; index += 1) {
        ngrams.add(run.slice(index, index + size));
      }
    }
  }
  const words = normalized.match(/[a-z0-9][a-z0-9-]{2,}/g) || [];
  for (const word of words) ngrams.add(word);
  return [...ngrams];
}

function recommendStyle(catalog, theme) {
  const text = String(theme || '').trim();
  if (!text) {
    return {
      item: resolveStyle(catalog, 'FA-018') || catalog.styles[0],
      reason: '未输入主题时，先用克制、留白清楚的冷面漫画风格作为起点。'
    };
  }
  const ngrams = queryNgrams(text);
  let best = null;
  let bestScore = -1;
  for (const style of catalog.styles) {
    const name = (style.name + ' ' + style.reference).toLowerCase();
    const traits = style.traits.toLowerCase();
    const group = style.group.toLowerCase();
    let score = 0;
    for (const gram of ngrams) {
      if (name.includes(gram)) score += 8;
      if (traits.includes(gram)) score += 3;
      if (group.includes(gram)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = style;
    }
  }
  if (bestScore <= 0) {
    best = catalog.styles[hashText(text) % catalog.styles.length];
  }
  const firstTrait = positiveTraits(best.traits).split('；')[0] || best.name;
  return {
    item: best,
    reason: '根据主题语义与全库风格特征匹配，' + firstTrait + '可作为画面的主要视觉语言。'
  };
}

function recommendColor(catalog, theme, style) {
  const text = String(theme || '') + ' ' + String(style ? style.traits : '');
  const ngrams = queryNgrams(text);
  let best = catalog.colors[0];
  let bestScore = -1;
  for (const color of catalog.colors) {
    const haystack = (color.nameZh + ' ' + color.nameEn + ' ' + color.categoryZh + ' ' + color.quoteZh).toLowerCase();
    let score = 0;
    for (const gram of ngrams) {
      if (haystack.includes(gram)) score += 5;
    }
    if (style) {
      const styleText = style.traits;
      const colorWords = [color.nameZh, color.categoryZh];
      for (const word of ['蓝', '绿', '红', '橙', '黄', '紫', '粉', '黑', '白', '灰', '墨', '暖', '冷', '自然', '科技']) {
        if (styleText.includes(word) && colorWords.some(item => item.includes(word))) score += 4;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = color;
    }
  }
  if (bestScore <= 0) best = catalog.colors[hashText(theme) % catalog.colors.length];
  return best;
}

function ratioInstruction(scene, ratio) {
  if (!ratio) return '';
  if (ratio === '2.35:1') {
    return '画幅为 2.35:1 超宽横版。所有视觉隐喻和主标题集中在中央水平安全带内，上下保留至少 12% 的安全留白，避免平台裁切。';
  }
  if (ratio === '3:4') {
    return '画幅为 3:4 竖版。主体与标题完整放在画面中央安全区，顶部和底部保留呼吸空间，适配小红书与移动端阅读。';
  }
  if (scene === 'wechat-cover') {
    return '画幅为 ' + ratio + '，主体与标题避开边缘裁切区域。';
  }
  return '画幅为 ' + ratio + '，构图完整，主体和文字不要贴边。';
}


function characterInstruction(character, scene) {
  if (!character || !character.name) return '';
  const name = String(character.name).trim().slice(0, 40);
  const description = String(character.description || '').trim().slice(0, 1400);
  const sceneNote = scene === 'article-illustration'
    ? '若当前是信息图或文章插图，让 IP 作为自然的讲解者、陪伴者或视觉锚点，不得遮挡标题、关键数字和逻辑结构。'
    : '让 IP 自然融入当前场景与构图，不突兀地拼贴在画面角落。';
  return '【个人 IP 形象一致性要求】画面中的固定角色为「' + name + '」。' +
    (description ? '角色设定：' + description + '。' : '') +
    '必须保持参考形象的脸型、发型、五官、气质、服装配色和标志性特征一致，让读者能认出这是同一个人。' +
    sceneNote +
    '不要把角色画成无关人物，不要随意更改核心识别特征；如果画面需要多个角色，只有这个固定角色使用上述设定。';
}

function withCharacterInstruction(prompt, character, scene) {
  const withoutExisting = String(prompt || '')
    .replace(/\n?【个人 IP 形象一致性要求】[^\n]*/g, '')
    .trim();
  const instruction = characterInstruction(character, scene);
  if (!instruction) return withoutExisting;
  return withoutExisting + '\n' + instruction;
}

function compilePrompt(input, catalog) {
  const theme = String(input.theme || input.title || '【请在此输入画面主题】').trim();
  const scene = input.scene || 'free';
  const requestedLayout = resolveLayout(catalog, input.layoutId);
  const isEcommerce = requestedLayout && requestedLayout.category === 'ecommerce';
  let styleRecommendation = null;
  const noStyle = input.styleId === 'none';
  let style = resolveStyle(catalog, input.styleId);
  if (!style && !noStyle && !(isEcommerce && (!input.styleId || input.styleId === 'auto'))) {
    styleRecommendation = recommendStyle(catalog, theme + ' ' + String(input.summary || ''));
    style = styleRecommendation.item;
  }
  if (isEcommerce && (!input.styleId || input.styleId === 'auto')) style = null;

  let colors = [];
  if (input.colorMode !== 'none') {
    const requested = Array.isArray(input.colorIds) ? input.colorIds : [];
    colors = requested.map(id => resolveColor(catalog, id)).filter(Boolean);
    if (!colors.length && input.colorMode !== 'manual') {
      colors = [recommendColor(catalog, theme, style)];
    }
  }

  const parts = [];
  if (style) {
    const traits = positiveTraits(style.traits);
    parts.push('风格名称：' + style.name + '。');
    parts.push('参考作者与风格名称：' + style.reference + '。');
    if (traits) parts.push('核心风格特征：' + traits + '。');
  }
  if (colors.length) {
    if (colors.length === 1) {
      parts.push('主题色：' + colors[0].nameZh + '（' + colors[0].nameEn + '）。');
    } else if (colors.length === 2) {
      parts.push('主题色：主色为' + colors[0].nameZh + '（' + colors[0].nameEn + '），点缀色为' + colors[1].nameZh + '（' + colors[1].nameEn + '）。');
    } else {
      parts.push('主题色：' + colors.map(color => color.nameZh + '（' + color.nameEn + '）').join('、') + '。');
    }
  }

  const title = String(input.title || '').trim();
  const summary = String(input.summary || '').trim();
  const audience = String(input.audience || '').trim();
  const purpose = String(input.purpose || '').trim();
  const ipInstruction = characterInstruction(input.character, scene);

  if (scene === 'wechat-cover') {
    parts.push('业务场景：公众号文章头条封面，适配公众号与 X 文章头图。');
    if (title) parts.push('主标题：' + title + '。');
    if (summary) parts.push('文章摘要：' + summary.slice(0, 600) + '。');
    if (audience) parts.push('目标受众：' + audience + '。');
    parts.push('先设计视觉隐喻再出图，主标题明显，小字少或者没有小字。其他排版、场景与细节由你完成。');
  } else if (scene === 'article-cover') {
    parts.push('业务场景：文章头图 / 平台封面，需要清楚表达文章主题，并适配文章列表与分享卡片裁切。');
    if (title) parts.push('封面主标题：' + title + '。');
    if (summary) parts.push('文章核心信息：' + summary.slice(0, 600) + '。');
    if (audience) parts.push('目标读者：' + audience + '。');
    parts.push('先设计能概括全文的视觉隐喻，主标题醒目且字数克制，不堆叠正文小字。');
  } else if (scene === 'xhs-cover') {
    parts.push('业务场景：小红书封面。');
    if (title) parts.push('封面主标题：' + title + '。');
    if (summary) parts.push('内容摘要：' + summary.slice(0, 600) + '。');
    if (audience) parts.push('目标读者：' + audience + '。');
    parts.push('先设计有记忆点的视觉隐喻，主标题醒目，小字少，适合手机端快速阅读。');
  } else if (scene === 'article-illustration') {
    parts.push('文章配图核心内容：' + theme + '。');
    if (title) parts.push('所在章节：' + title + '。');
    if (purpose) parts.push('配图目的：' + purpose + '。');
    if (summary && summary !== theme) parts.push('上下文：' + summary.slice(0, 700) + '。');
    if (input.knowledge) {
      parts.push('画面聚焦信息结构、几何流向、关键文字和数据本身，使用纯净背景与舒适留白，不使用书桌、文具、咖啡杯等无关实物摆拍，不加入无关童话角色。');
    }
  } else if (scene === 'xhs-card') {
    parts.push('小红书图文卡片内容：' + theme + '。');
    if (title) parts.push('卡片标题：' + title + '。');
    if (summary) parts.push('补充信息：' + summary.slice(0, 600) + '。');
  } else {
    parts.push('主题：' + theme + '。');
    if (title && title !== theme) parts.push('画面文字：' + title + '。');
    if (summary) parts.push('补充内容：' + summary + '。');
  }

  if (ipInstruction) parts.push(ipInstruction);

  if (requestedLayout) {
    if (requestedLayout.promptZh) parts.push('排版要求：' + requestedLayout.promptZh);
  }

  const composition = ratioInstruction(scene, input.ratio);
  if (composition) parts.push(composition);

  if (String(input.additionalInstructions || '').trim()) {
    parts.push('补充要求：' + String(input.additionalInstructions).trim());
  }

  const shouldAppendGraphicSuffix = requestedLayout
    ? !isEcommerce
    : input.mode === 'graphic-text';
  const isCoverScene = scene === 'wechat-cover' || scene === 'xhs-cover' || scene === 'article-cover';
  if (shouldAppendGraphicSuffix && (requestedLayout || !isCoverScene)) {
    parts.push(GRAPHIC_TEXT_SUFFIX);
  }

  return {
    prompt: parts.join('\n'),
    style,
    colors,
    layout: requestedLayout,
    recommendation: styleRecommendation
  };
}

module.exports = {
  GRAPHIC_TEXT_SUFFIX,
  characterInstruction,
  withCharacterInstruction,
  normalizeStyleId,
  resolveStyle,
  resolveLayout,
  resolveColor,
  positiveTraits,
  recommendStyle,
  recommendColor,
  compilePrompt
};
