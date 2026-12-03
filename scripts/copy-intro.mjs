import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.resolve(root, '../game_intro_assets/v1');
const story = JSON.parse(fs.readFileSync(path.join(source, 'story/intro.zh-CN.json'), 'utf8'));
const scenes = [...story.scenes].sort((a, b) => a.id - b.id);
if (scenes.length !== 12 || scenes.some((scene, index) => scene.id !== index + 1)) throw new Error('开场必须包含按顺序排列的十二幕。');
const destination = path.join(root, 'dist/assets/intro');
fs.mkdirSync(destination, { recursive: true });
const slides = scenes.map(scene => {
  const filename = path.basename(scene.captioned);
  fs.copyFileSync(path.join(source, scene.captioned), path.join(destination, filename));
  return { title: scene.title, src: `./assets/intro/${filename}`, alt: scene.caption_lines.join('') };
});
fs.writeFileSync(path.join(root, 'dist/js/intro-slides.js'), `export const INTRO_SLIDES = ${JSON.stringify(slides, null, 2)};\n`, 'utf8');
console.log(`已接入 ${slides.length} 幅已确认的带字开场图片。`);
