const {
  resolveStyle,
  resolveColor,
  recommendStyle,
  recommendColor,
  compilePrompt
} = require('./prompt');

function cleanText(markdown) {
  return String(markdown || '')
    .replace(/\`\`\`[\s\S]*?\`\`\`/g, match => match.replace(/\`\`\`[a-z]*\n?/gi, ' ').replace(/\`\`\`/g, ' '))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/[*_>~|]/g, ' ')
    .replace(/^\s*[-+]\s+/gm, '')
    .replace(/^\s*\d+[.)、]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitBlocks(markdown) {
  const normalized = String(markdown || '').replace(/\r\n/g, '\n');
  const rawBlocks = normalized.split(/\n\s*\n/);
  const blocks = [];
  let heading = '';
  let position = 0;
  for (const raw of rawBlocks) {
    const text = raw.trim();
    if (!text) continue;
    const headingMatch = text.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      heading = cleanText(headingMatch[1]);
      blocks.push({ index: position, raw: text, heading, plain: cleanText(text), isHeading: true });
    } else {
      blocks.push({ index: position, raw: text, heading, plain: cleanText(text), isHeading: false });
    }
    position += 1;
  }
  return blocks;
}

function extractFacts(text, limit) {
  const maxLength = limit || 420;
  const sentences = String(text || '').split(/(?<=[。！？!?；;])\s*/).filter(Boolean);
  const factual = sentences.filter(sentence =>
    /\d|%|％|×|=|→|权重|公式|阈值|步骤|对比|增长|下降|转化|成本|价格/.test(sentence)
  );
  const selected = (factual.length ? factual : sentences).join(' ');
  return selected.slice(0, maxLength);
}

function inferAudience(text, title) {
  const source = String(text || '') + ' ' + String(title || '');
  if (/AI|人工智能|模型|编程|代码|开发|技术|算法/.test(source)) {
    return '关注 AI、技术效率与具体实践方法的创作者、开发者和职场读者';
  }
  if (/小红书|公众号|内容|运营|涨粉|选题|流量|自媒体/.test(source)) {
    return '正在做内容运营、自媒体增长与创作变现的读者';
  }
  if (/投资|理财|商业|创业|市场|营销|增长/.test(source)) {
    return '关注商业判断、营销方法与实际案例的创业者和职场人';
  }
  if (/育儿|亲子|儿童|教育|学习/.test(source)) {
    return '重视家庭教育、学习方法与亲子陪伴的读者';
  }
  if (/旅行|旅游|城市|美食|生活|穿搭|家居/.test(source)) {
    return '关注生活方式、出行体验与审美灵感的读者';
  }
  return '对' + (title || '这个主题') + '感兴趣，希望快速理解核心观点的读者';
}

function analyzeContent(input) {
  const article = String(input.article || input.text || input.summary || '').trim();
  const blocks = splitBlocks(article).filter(block => !block.isHeading && block.plain.length >= 30);
  const first = blocks.slice(0, 3).map(block => block.plain).join(' ');
  const summary = extractFacts(first || cleanText(article), 220);
  const heading = splitBlocks(article).find(block => block.isHeading);
  return {
    title: String(input.title || '').trim() || (heading ? heading.heading : summary.slice(0, 28)),
    summary,
    audience: inferAudience(article, input.title)
  };
}

function isKnowledgeArticle(text) {
  const matches = String(text || '').match(/步骤|方法|流程|教程|策略|指标|数据|公式|权重|对比|复盘|运营|增长|转化|技巧|清单|原则|框架|系统|SOP/g) || [];
  return matches.length >= 3 || /\d+%|\d+\s*倍|公式|步骤一|第一步/.test(text);
}

function chooseLayout(catalog, text, knowledge) {
  if (!knowledge) return null;
  const rules = [
    { pattern: /公式|权重|评分|占比|构成|比例|份额/, terms: ['比例构成', '金字塔', '数字大字'] },
    { pattern: /漏斗|转化|流失|曝光.*点击|点击.*阅读/, terms: ['漏斗转化', '漏斗'] },
    { pattern: /步骤|流程|SOP|第一|第二|阶段|路径/, terms: ['流程步骤', '阶段等级', '时间轴'] },
    { pattern: /对比|区别|vs|VS|前后|优势|劣势/, terms: ['对比', '前后变化'] },
    { pattern: /结构|组成|模块|拆解|架构|系统/, terms: ['分层结构', '中心主图', '分类树'] },
    { pattern: /数据|增长|下降|趋势|指标|排行榜/, terms: ['数字大字', '排行榜', '坐标散点'] },
    { pattern: /清单|分类|类型|矩阵|象限/, terms: ['四象限', '分类树', '标签小图卡'] }
  ];
  const rule = rules.find(item => item.pattern.test(text)) || rules[2];
  const candidates = catalog.layouts.filter(layout => layout.category === 'infographic' || layout.category === 'social-card');
  let best = null;
  let bestScore = -1;
  for (const layout of candidates) {
    const haystack = (layout.name + ' ' + layout.keywords.join(' ') + ' ' + layout.promptZh).toLowerCase();
    let score = 0;
    for (const term of rule.terms) {
      if (haystack.includes(term.toLowerCase())) score += 10;
    }
    if (layout.category === 'infographic') score += 1;
    if (score > bestScore) {
      bestScore = score;
      best = layout;
    }
  }
  return best || catalog.layouts.find(layout => layout.id === 'IG-008') || null;
}

function chooseCardLayout(catalog, index, hasNumbers) {
  const preferred = hasNumbers && index % 2 === 0
    ? ['IG-022', 'IG-007', 'IG-024', 'SC-010']
    : ['SC-010', 'SC-004', 'SC-017', 'SC-018'];
  for (const id of preferred) {
    const layout = catalog.layouts.find(item => item.id === id);
    if (layout) return layout;
  }
  return catalog.layouts.find(item => item.category === 'social-card') || null;
}

function choosePositions(length, requestedCount) {
  let count = requestedCount;
  if (!count) {
    if (length < 900) count = 2;
    else if (length < 2200) count = 3;
    else if (length < 4500) count = 4;
    else if (length < 7500) count = 5;
    else count = 6;
  }
  return Math.max(1, Math.min(6, Number(count) || 3));
}

function prepareVisualSettings(input, catalog, article) {
  let style = resolveStyle(catalog, input.styleId);
  let recommendation = null;
  if (!style && input.styleId !== 'none') {
    recommendation = recommendStyle(catalog, article);
    style = recommendation.item;
  }
  let colors = [];
  if (input.colorMode !== 'none') {
    const requested = Array.isArray(input.colorIds) ? input.colorIds : [];
    colors = requested.map(id => resolveColor(catalog, id)).filter(Boolean);
    if (!colors.length) colors = [recommendColor(catalog, article, style)];
  }
  return { style, colors, colorMode: colors.length ? 'manual' : 'none', recommendation };
}

function planArticle(input, catalog) {
  const article = String(input.article || input.text || '').trim();
  if (article.length < 30) {
    const error = new Error('请先粘贴至少 30 个字的文章正文。');
    error.status = 400;
    throw error;
  }
  const blocks = splitBlocks(article).filter(block => !block.isHeading && block.plain.length >= 35);
  const pool = blocks.length ? blocks : [{ index: 0, heading: '', plain: cleanText(article), raw: article }];
  const knowledge = input.knowledge === undefined ? isKnowledgeArticle(article) : Boolean(input.knowledge);
  const count = choosePositions(cleanText(article).length, input.count);
  const selectedBlocks = [];
  for (let index = 0; index < count; index += 1) {
    const position = Math.min(pool.length - 1, Math.floor((index + 1) * pool.length / (count + 1)));
    if (!selectedBlocks.includes(pool[position])) selectedBlocks.push(pool[position]);
  }
  while (selectedBlocks.length < Math.min(count, pool.length)) {
    const candidate = pool.find(block => !selectedBlocks.includes(block));
    if (!candidate) break;
    selectedBlocks.push(candidate);
  }

  const settings = prepareVisualSettings(input, catalog, article);
  const ratio = input.ratio || '4:3';
  const analysis = analyzeContent(input);
  const articleTitle = String(input.title || '').trim() || analysis.title || '文章配图';
  const includeCover = input.includeCover !== false && input.includeCover !== 'false';
  const requestedCoverRatio = input.coverRatio || '2.35:1';
  const coverRatio = catalog.ratios[requestedCoverRatio] ? requestedCoverRatio : '2.35:1';
  const bodyItems = selectedBlocks.map((block, index) => {
    const facts = extractFacts(block.plain, 430);
    const layout = chooseLayout(catalog, block.plain, knowledge);
    const anchor = (block.heading ? block.heading + ' · ' : '') + block.plain.slice(0, 30);
    const purpose = knowledge
      ? '将这段信息转成可快速扫读的视觉结构，保留关键结论、数字和逻辑关系。'
      : '在叙事转折或情绪递进处形成视觉停顿，用克制的隐喻承接原文。';
    const theme = knowledge
      ? '章节「' + (block.heading || '核心观点') + '」的关键信息：' + facts
      : '依据这段文章内容设计编辑插图：' + block.plain.slice(0, 300);
    const compiled = compilePrompt({
      scene: 'article-illustration',
      theme,
      title: block.heading,
      summary: block.plain.slice(0, 650),
      purpose,
      knowledge,
      character: input.character,
      layoutId: layout ? layout.id : '',
      styleId: settings.style ? settings.style.id : 'none',
      colorIds: settings.colors.map(color => color.id),
      colorMode: settings.colorMode,
      ratio,
      mode: 'graphic-text'
    }, catalog);
    return {
      id: 'article-' + (index + 1),
      number: index + 2,
      kind: 'illustration',
      blockIndex: block.index,
      anchor,
      anchorText: block.plain.slice(0, 100),
      title: block.plain.split(/[。！？!?]/)[0].slice(0, 28) || block.heading || ('配图 ' + (index + 1)),
      purpose,
      facts,
      layoutId: layout ? layout.id : '',
      layoutName: layout ? layout.name : '',
      prompt: compiled.prompt,
      ratio,
      status: 'draft'
    };
  });

  const items = [];
  if (includeCover) {
    const isVerticalCover = coverRatio === '3:4' || coverRatio === '9:16';
    const coverLayout = isVerticalCover
      ? (catalog.layouts.find(layout => layout.id === 'SC-023') || catalog.layouts.find(layout => layout.id === 'SC-016'))
      : null;
    const coverSummary = extractFacts(cleanText(article), 520);
    const coverCompiled = compilePrompt({
      scene: isVerticalCover ? 'xhs-cover' : 'article-cover',
      theme: articleTitle + '。核心内容：' + coverSummary,
      title: articleTitle,
      summary: coverSummary,
      audience: input.audience || analysis.audience,
      character: input.character,
      layoutId: coverLayout ? coverLayout.id : '',
      styleId: settings.style ? settings.style.id : 'none',
      colorIds: settings.colors.map(color => color.id),
      colorMode: settings.colorMode,
      ratio: coverRatio,
      mode: 'graphic-text'
    }, catalog);
    items.push({
      id: 'article-cover',
      number: 1,
      kind: 'cover',
      blockIndex: -1,
      anchor: '文章开头 / 封面',
      anchorText: articleTitle,
      title: articleTitle,
      purpose: '概括文章主题，建立统一的个人 IP 与视觉识别。',
      facts: coverSummary,
      layoutId: coverLayout ? coverLayout.id : '',
      layoutName: coverLayout ? coverLayout.name : '',
      prompt: coverCompiled.prompt,
      ratio: coverRatio,
      status: 'draft'
    });
  }
  items.push(...bodyItems);

  return {
    kind: 'article',
    title: articleTitle,
    knowledge,
    count: items.length,
    illustrationCount: bodyItems.length,
    includeCover,
    coverRatio,
    style: settings.style,
    colors: settings.colors,
    recommendation: settings.recommendation,
    audience: input.audience || analysis.audience,
    items
  };
}

function extractCardPoints(body, topic) {
  const normalized = String(body || '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n').map(line => line.trim()).filter(Boolean);
  const points = [];
  for (const line of lines) {
    const cleaned = cleanText(line);
    if (cleaned.length >= 4) points.push(cleaned);
  }
  if (points.length <= 1) {
    const sentences = cleanText(body || topic).split(/(?<=[。！？!?])\s*/).filter(sentence => sentence.length >= 4);
    if (!sentences.length) {
      const fallback = cleanText(body || topic);
      if (fallback) sentences.push(fallback.slice(0, 220));
    }
    return sentences;
  }
  return points;
}

function planXhs(input, catalog) {
  const topic = String(input.topic || input.title || '').trim();
  const body = String(input.body || input.text || '').trim();
  if (!topic && !body) {
    const error = new Error('请先填写小红书主题或正文。');
    error.status = 400;
    throw error;
  }
  const requestedTotal = Math.max(3, Math.min(9, Number(input.count) || 6));
  const points = extractCardPoints(body, topic).slice(0, requestedTotal - 1);
  const settings = prepareVisualSettings(input, catalog, topic + ' ' + body);
  const ratio = '3:4';
  const coverLayout = catalog.layouts.find(layout => layout.id === 'SC-023') ||
    catalog.layouts.find(layout => layout.id === 'SC-016');
  const cover = compilePrompt({
    scene: 'xhs-cover',
    theme: topic || points[0],
    title: input.title || topic,
    summary: cleanText(body).slice(0, 400),
    audience: input.audience || inferAudience(body, topic),
    character: input.character,
    layoutId: coverLayout ? coverLayout.id : '',
    styleId: settings.style ? settings.style.id : 'none',
    colorIds: settings.colors.map(color => color.id),
    colorMode: settings.colorMode,
    ratio,
    mode: 'graphic-text'
  }, catalog);
  const items = [{
    id: 'xhs-cover',
    number: 1,
    kind: 'cover',
    title: input.title || topic || '小红书封面',
    anchor: '封面',
    purpose: '建立主题识别度和点击欲望。',
    layoutId: coverLayout ? coverLayout.id : '',
    layoutName: coverLayout ? coverLayout.name : '',
    prompt: cover.prompt,
    ratio
  }];

  points.forEach((point, index) => {
    const layout = chooseCardLayout(catalog, index, /\d|%|％|→|=/.test(point));
    const title = point.split(/[。！？!?]/)[0].slice(0, 24);
    const compiled = compilePrompt({
      scene: 'xhs-card',
      theme: point,
      title,
      summary: '',
      character: input.character,
      layoutId: layout ? layout.id : '',
      styleId: settings.style ? settings.style.id : 'none',
      colorIds: settings.colors.map(color => color.id),
      colorMode: settings.colorMode,
      ratio,
      mode: 'graphic-text'
    }, catalog);
    items.push({
      id: 'xhs-card-' + (index + 1),
      number: index + 2,
      kind: 'content',
      title,
      anchor: point.slice(0, 36),
      purpose: '把第 ' + (index + 1) + ' 个要点整理成适合手机阅读的卡片。',
      layoutId: layout ? layout.id : '',
      layoutName: layout ? layout.name : '',
      prompt: compiled.prompt,
      ratio
    });
  });

  return {
    kind: 'xhs',
    count: items.length,
    style: settings.style,
    colors: settings.colors,
    recommendation: settings.recommendation,
    audience: input.audience || inferAudience(body, topic),
    items
  };
}

module.exports = {
  cleanText,
  splitBlocks,
  extractFacts,
  inferAudience,
  analyzeContent,
  isKnowledgeArticle,
  planArticle,
  planXhs
};
