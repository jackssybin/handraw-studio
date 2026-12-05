const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const value = date instanceof Date ? date : new Date();
  const year = Math.max(1980, value.getFullYear());
  const time = (value.getHours() << 11) | (value.getMinutes() << 5) | Math.floor(value.getSeconds() / 2);
  const day = (year - 1980) << 9 | ((value.getMonth() + 1) << 5) | value.getDate();
  return { time: time, date: day };
}

function createZip(files) {
  const entries = [];
  const centralParts = [];
  let offset = 0;
  const timestamp = dosDateTime(new Date());
  for (const file of files) {
    const nameBuffer = Buffer.from(file.name, 'utf8');
    const content = Buffer.isBuffer(file.data) ? file.data : Buffer.from(String(file.data), 'utf8');
    const compressed = zlib.deflateRawSync(content, { level: 9 });
    const checksum = crc32(content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(timestamp.time, 10);
    local.writeUInt16LE(timestamp.date, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    local.writeUInt16LE(0, 28);
    entries.push(local, nameBuffer, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(timestamp.time, 12);
    central.writeUInt16LE(timestamp.date, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(content.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuffer);
    offset += local.length + nameBuffer.length + compressed.length;
  }
  const centralBuffer = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuffer.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...entries, centralBuffer, end]);
}

function safeAlt(value) {
  return String(value || '文章配图').replace(/[\[\]\r\n]/g, ' ').slice(0, 120);
}

function buildIllustratedMarkdown(article, title, images) {
  const normalized = String(article || '').replace(/\r\n/g, '\n').trim();
  const blocks = normalized.split(/\n\s*\n/).filter(block => block.trim());
  const firstBlock = blocks[0] || '';
  const hasLeadingTitle = /^#\s+/.test(firstBlock);
  const needsTitle = title && !hasLeadingTitle;
  const cover = images.find(image => image.kind === 'cover');
  const bodyImages = images.filter(image => image.kind !== 'cover');
  const prefixParts = [];
  let removedLeadingTitle = false;
  if (hasLeadingTitle && cover) {
    prefixParts.push(firstBlock);
    blocks.shift();
    removedLeadingTitle = true;
  } else if (needsTitle) {
    prefixParts.push('# ' + String(title).trim());
  }
  if (cover) {
    prefixParts.push('![' + safeAlt(cover.title) + '](' + cover.markdownPath + ')\n\n*▲ ' + (cover.purpose || '文章封面') + '*');
  }
  const prefix = prefixParts.length ? prefixParts.join('\n\n') + '\n\n' : '';

  const sorted = [...bodyImages].sort((a, b) => Number(b.blockIndex) - Number(a.blockIndex));
  for (const image of sorted) {
    const insertion = '![' + safeAlt(image.title) + '](' + image.markdownPath + ')\n\n*▲ 图 ' + image.number + '：' + (image.purpose || image.title || '文章插图') + '*';
    let blockIndex = Number.isInteger(image.blockIndex) ? image.blockIndex : -1;
    if (removedLeadingTitle && blockIndex >= 0) blockIndex -= 1;
    if (blockIndex >= 0 && blockIndex < blocks.length) blocks.splice(blockIndex + 1, 0, insertion);
    else blocks.push(insertion);
  }
  return prefix + blocks.join('\n\n') + '\n';
}

async function createArticleExport(options) {
  const exportRoot = options.exportRoot;
  const exportId = Date.now().toString(36) + '-' + crypto.randomUUID().slice(0, 8);
  const directory = path.join(exportRoot, exportId);
  const imageDirectory = path.join(directory, 'images');
  await fs.mkdir(imageDirectory, { recursive: true });

  const copiedImages = [];
  const zipFiles = [];
  for (const image of options.images) {
    const extension = path.extname(image.sourceFilename).toLowerCase() || '.png';
    const sequence = String(image.number || copiedImages.length + 1).padStart(2, '0');
    const baseName = sequence + '-' + (image.kind === 'cover' ? 'cover' : 'figure') + extension;
    await fs.copyFile(image.sourcePath, path.join(imageDirectory, baseName));
    copiedImages.push({
      kind: image.kind,
      number: image.number,
      blockIndex: image.blockIndex,
      title: image.title,
      purpose: image.purpose,
      markdownPath: 'images/' + baseName
    });
    zipFiles.push({ name: 'images/' + baseName, data: await fs.readFile(image.sourcePath) });
  }

  const markdown = buildIllustratedMarkdown(options.article, options.title, copiedImages);
  await fs.writeFile(path.join(directory, 'article.md'), markdown, 'utf8');
  zipFiles.unshift({ name: 'article.md', data: Buffer.from(markdown, 'utf8') });
  const zipBuffer = createZip(zipFiles);
  const zipFilename = exportId + '.zip';
  await fs.writeFile(path.join(exportRoot, zipFilename), zipBuffer);
  return {
    exportId: exportId,
    zipFilename: zipFilename,
    markdown: markdown,
    imageCount: copiedImages.length
  };
}

module.exports = { createZip, crc32, buildIllustratedMarkdown, createArticleExport };
