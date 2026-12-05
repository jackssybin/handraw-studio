const fs = require('node:fs/promises');
const path = require('node:path');

const CATEGORY_META = {
  'social-card': { label: '社媒卡片', english: 'Social Cards', description: '封面、金句、清单与小红书图文' },
  infographic: { label: '信息图', english: 'Infographics', description: '流程、对比、数据与知识图解' },
  'comic-storyboard': { label: '漫画分镜', english: 'Comic Storyboards', description: '四格、条漫、叙事与情绪分镜' },
  'ip-character': { label: 'IP 设计', english: 'IP Characters', description: '角色设定、三视图与品牌衍生' },
  ecommerce: { label: '电商视觉', english: 'E-commerce', description: '产品主图、卖点、细节与转化版式' }
};

const RATIOS = {
  '1:1': { label: '方形', size: '1024x1024', exportWidth: 1080, exportHeight: 1080 },
  '3:4': { label: '小红书 / 竖版', size: '1080x1440', exportWidth: 1080, exportHeight: 1440 },
  '4:3': { label: '文章横图', size: '1440x1080', exportWidth: 1200, exportHeight: 900 },
  '5:4': { label: '公众号封面 1080×864', size: '1080x864', exportWidth: 1080, exportHeight: 864 },
  '16:9': { label: '横屏封面', size: '1280x720', exportWidth: 1600, exportHeight: 900 },
  '9:16': { label: '手机全屏', size: '720x1280', exportWidth: 1080, exportHeight: 1920 },
  '2.35:1': { label: '公众号头条', size: '1536x654', exportWidth: 900, exportHeight: 383 },
  '5:2': { label: 'X / 文章头图', size: '1500x600', exportWidth: 1500, exportHeight: 600 },
  '21:9': { label: '超宽横幅', size: '1680x720', exportWidth: 1680, exportHeight: 720 }
};

function parseSection(raw, language) {
  const marker = language === 'zh' ? '<!-- zh -->' : '<!-- en -->';
  const other = language === 'zh' ? '<!-- en -->' : '<!-- zh -->';
  const start = raw.indexOf(marker);
  if (start === -1) {
    return raw.replace(/<!--\s*(zh|en)\s*-->/g, '').trim();
  }
  const contentStart = start + marker.length;
  const end = raw.indexOf(other, contentStart);
  return raw.slice(contentStart, end === -1 ? raw.length : end).trim();
}

function imageUrlFromMetadata(imagePath) {
  const normalized = String(imagePath || '').replaceAll('\\', '/');
  const marker = '/images/';
  const index = normalized.indexOf(marker);
  if (index === -1) return '';
  return '/library-images/' + normalized.slice(index + marker.length);
}

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

async function loadCatalog(handrawRoot) {
  const skillRoot = path.join(handrawRoot, 'skills', 'handdraw-style-prompter');
  const references = path.join(skillRoot, 'references');
  const [stylesData, layoutsData, colorsData, aliases] = await Promise.all([
    readJson(path.join(references, 'styles.json')),
    readJson(path.join(references, 'layouts.json')),
    readJson(path.join(references, 'colors.json')),
    readJson(path.join(references, 'style_alias_map.json'))
  ]);

  const legacyByNew = aliases.new_to_legacy || {};
  const styles = stylesData.map((style, index) => {
    const id = style.number;
    const code = id.split('-')[0];
    const groupParts = String(style.group || '').split(' / ');
    return {
      id,
      legacy: legacyByNew[id] || String(index + 1).padStart(3, '0'),
      code,
      group: style.group,
      groupZh: groupParts[0] || code,
      groupEn: groupParts[1] || '',
      name: style.generation_name,
      reference: style.reference,
      traits: style.traits || '',
      image: '/library-images/individual/' + code + '/' + id + '.webp'
    };
  });

  const layouts = await Promise.all(layoutsData.map(async layout => {
    const promptFile = path.join(references, layout.prompt_file);
    let rawPrompt = '';
    try {
      rawPrompt = await fs.readFile(promptFile, 'utf8');
    } catch {
      rawPrompt = '';
    }
    return {
      id: layout.id,
      category: layout.category,
      name: layout.name,
      nameEn: layout.name_en || '',
      keywords: layout.keywords || [],
      image: imageUrlFromMetadata(layout.image),
      promptZh: parseSection(rawPrompt, 'zh'),
      promptEn: parseSection(rawPrompt, 'en')
    };
  }));

  const colors = colorsData.map(color => ({
    id: color.id,
    sheet: color.sheet,
    category: color.category,
    categoryZh: color.category_zh,
    categoryEn: color.category_en,
    nameZh: color.name_zh,
    nameEn: color.name_en,
    quoteZh: color.quote_zh,
    quoteEn: color.quote_en,
    image: imageUrlFromMetadata(color.image),
    promptZh: color.prompt_zh,
    promptEn: color.prompt_en
  }));

  const groupMap = new Map();
  for (const style of styles) {
    if (!groupMap.has(style.code)) {
      groupMap.set(style.code, {
        code: style.code,
        name: style.groupZh,
        english: style.groupEn,
        count: 0
      });
    }
    groupMap.get(style.code).count += 1;
  }

  const categories = Object.entries(CATEGORY_META).map(([id, meta]) => ({
    id,
    ...meta,
    count: layouts.filter(layout => layout.category === id).length
  }));

  return {
    styles,
    layouts,
    colors,
    groups: [...groupMap.values()],
    categories,
    ratios: RATIOS,
    source: {
      author: 'yang0',
      repository: 'https://github.com/yang0/handraw-style',
      styleCount: styles.length,
      layoutCount: layouts.length,
      colorCount: colors.length
    }
  };
}

module.exports = { loadCatalog, CATEGORY_META, RATIOS };
