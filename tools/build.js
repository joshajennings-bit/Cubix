// Assembles the single-file game: node tools/build.js  ->  index.html
const fs = require('fs'), path = require('path');
const src = f => path.join(__dirname, '../src', f);
const NAME = fs.readFileSync(src('name.txt'), 'utf8').trim();
let html = fs.readFileSync(src('template.html'), 'utf8');
const engine = fs.readFileSync(src('engine.js'), 'utf8').replace(/if \(typeof module[^\n]*\n?/, '');
const levels = JSON.stringify(JSON.parse(fs.readFileSync(src('levels.json'), 'utf8')));
const icon = 'data:image/png;base64,' + fs.readFileSync(src('icon.png')).toString('base64');
const inc = f => fs.readFileSync(src(f), 'utf8');
html = html.replace('/*__ENGINE__*/', () => engine).replace('/*__RENDER__*/', () => inc('render3d.js')).replace('/*__AUDIO__*/', () => inc('audio.js')).replace('/*__LEVELS__*/[]', () => levels)
           .split('__ICON_PNG__').join(icon).split('__NAME__').join(NAME);
fs.writeFileSync(path.join(__dirname, '../index.html'), html);
console.log('index.html', (html.length / 1024).toFixed(1) + ' KB,', JSON.parse(levels).length, 'levels');
