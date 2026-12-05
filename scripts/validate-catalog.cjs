const fs = require('node:fs/promises');
const path = require('node:path');
const {loadCatalog} = require('../lib/catalog');
const {compilePrompt} = require('../lib/prompt');
(async()=>{
  const root = path.resolve(__dirname,'../../handraw-style');
  const catalog = await loadCatalog(root);
  const missingImages = [];
  const emptyPrompts = [];
  let compiled = 0;
  for (const style of catalog.styles) {
    const imagePath = path.join(root,'images',style.image.replace('/library-images/',''));
    try { await fs.access(imagePath); } catch { missingImages.push(style.id); }
    const result = compilePrompt({theme:'测试主题',styleId:style.id,colorMode:'none',ratio:'4:3'},catalog);
    if (!result.prompt.includes(style.name)) emptyPrompts.push(style.id);
    compiled++;
  }
  for (const layout of catalog.layouts) {
    const imagePath = path.join(root,'images',layout.image.replace('/library-images/',''));
    try { await fs.access(imagePath); } catch { missingImages.push(layout.id); }
    if (!layout.promptZh || layout.promptZh.length < 5) emptyPrompts.push(layout.id);
    compilePrompt({theme:'测试主题',layoutId:layout.id,styleId:'FA-018',colorMode:'auto',ratio:'3:4'},catalog);
    compiled++;
  }
  for (const color of catalog.colors) {
    const imagePath = path.join(root,'images',color.image.replace('/library-images/',''));
    try { await fs.access(imagePath); } catch { missingImages.push(color.id); }
    compilePrompt({theme:'测试主题',colorIds:[color.id],colorMode:'manual'},catalog);
    compiled++;
  }
  console.log(JSON.stringify({styles:catalog.styles.length,layouts:catalog.layouts.length,colors:catalog.colors.length,compiled,missingImages,emptyPrompts},null,2));
})().catch(error=>{console.error(error);process.exit(1);});
