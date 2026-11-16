/**
 * 从 lucide-static 生成小程序使用的 PNG 图标。
 *
 * 微信小程序的 <image> 对 SVG / Data URI 的支持因客户端版本而异，因此这里在
 * 构建前把 Lucide 图标栅格化为透明 PNG。图标只在源码变更后重新生成：
 *   npm run icons
 */
const fs = require('node:fs')
const path = require('node:path')
const { Resvg } = require('@resvg/resvg-js')

const root = path.join(__dirname, '..')
const output = path.join(root, 'src/assets/icons')
const lucideDir = path.join(path.dirname(require.resolve('lucide-static/package.json')), 'icons')

const COLORS = {
  green: '#A46D50',
  white: '#FFFFFF',
  orange: '#B05B40',
  muted: '#907862',
  nav: '#B3A393',
}

// 名称: [Lucide 图标名, 颜色, 输出像素, 是否填充]
const ICONS = {
  // 导航与首页
  leaf: ['leaf', 'green'],
  home: ['house', 'green'],
  book: ['book-open', 'green'],
  people: ['users', 'green'],
  fridge: ['refrigerator', 'green'],
  'home-muted': ['house', 'nav'],
  'book-muted': ['book-open', 'nav'],
  'people-muted': ['users', 'nav'],
  'fridge-muted': ['refrigerator', 'nav'],
  camera: ['camera', 'green'],
  wheel: ['ferris-wheel', 'orange'],
  arrow: ['arrow-right', 'white'],

  // 导航与操作
  'chevron-left': ['chevron-left', 'green'],
  'chevron-right': ['chevron-right', 'green'],
  'chevron-down': ['chevron-down', 'green'],
  x: ['x', 'green'],
  plus: ['plus', 'green'],
  minus: ['minus', 'green'],
  'plus-white': ['plus', 'white'],
  search: ['search', 'muted'],
  clock: ['clock', 'muted'],
  heart: ['heart', 'muted'],
  'heart-filled': ['heart', 'orange', 96, true],
  check: ['check', 'green'],
  'check-white': ['check', 'white'],
  'circle-check': ['circle-check', 'green', 192],
  smile: ['smile', 'green'],
  'rotate-ccw': ['rotate-ccw', 'green'],
  sparkles: ['sparkles', 'green'],
  'sparkles-white': ['sparkles', 'white'],
  'chef-hat': ['chef-hat', 'green', 192],
  'shopping-basket': ['shopping-basket', 'green'],
  archive: ['archive', 'green'],
  pencil: ['pencil', 'green'],
  'trash-2': ['trash-2', 'orange'],
  'clipboard-list': ['clipboard-list', 'green'],
  copy: ['copy', 'green'],
  'copy-white': ['copy', 'white'],
  'share-2': ['share-2', 'white'],
  'share-2-green': ['share-2', 'green'],
  'user-plus': ['user-plus', 'green'],
  history: ['history', 'green'],
  'cloud-sun': ['cloud-sun', 'green'],
  'list-checks': ['list-checks', 'green'],
  'sliders-horizontal': ['sliders-horizontal', 'green'],
  'refresh-cw': ['refresh-cw', 'green'],
  'settings-2': ['settings-2', 'green'],
  'calendar-days': ['calendar-days', 'green'],
  'map-pin': ['map-pin', 'green'],
  info: ['info', 'green'],
  'circle-alert': ['circle-alert', 'orange'],
  'triangle-alert': ['triangle-alert', 'orange'],
  utensils: ['utensils', 'green'],
  'utensils-white': ['utensils', 'white'],
  'cooking-pot': ['cooking-pot', 'green', 192],
  receipt: ['receipt', 'green'],
  image: ['image', 'green'],
  'scan-line': ['scan-line', 'green'],
  'scan-line-white': ['scan-line', 'white'],
  'wand-sparkles': ['wand-sparkles', 'green'],
  package: ['package', 'green'],
  'move-right': ['move-right', 'green'],
  'log-out': ['log-out', 'orange'],
  'book-heart': ['book-heart', 'green'],
  'calendar-check': ['calendar-check', 'green'],
  'circle-help': ['circle-help', 'green'],
  ellipsis: ['ellipsis', 'green'],

  // 食材插画
  salad: ['salad', 'green'],
  fish: ['fish', 'green'],
  egg: ['egg', 'green'],
  milk: ['milk', 'green'],
  carrot: ['carrot', 'orange'],
  avocado: ['avocado', 'green'],
  citrus: ['citrus', 'orange'],
  wheat: ['wheat', 'green'],
  sprout: ['sprout', 'green', 192],
  broccoli: ['broccoli', 'green'],
  shrimp: ['shrimp', 'orange'],
  apple: ['apple', 'orange'],
  grape: ['grape', 'green'],
  cherry: ['cherry', 'orange'],
  banana: ['banana', 'orange'],
  beef: ['beef', 'green'],
  drumstick: ['drumstick', 'green'],
  ham: ['ham', 'green'],
  coffee: ['coffee', 'green'],
  cookie: ['cookie', 'green'],
}

function render(name, lucideName, color, pixels, filled) {
  const file = path.join(lucideDir, lucideName + '.svg')
  if (!fs.existsSync(file)) throw new Error('找不到 Lucide 图标：' + lucideName)
  let svg = fs
    .readFileSync(file, 'utf8')
    .replace(/<!--[\s\S]*?-->\s*/g, '')
    .replace('stroke="currentColor"', `stroke="${color}"`)
    .replace('stroke-width="2"', 'stroke-width="1.75"')
  if (filled)
    svg = svg
      .replace('fill="none"', `fill="${color}"`)
      .replace('stroke-width="1.75"', 'stroke-width="1.4"')
  const image = new Resvg(svg, {
    fitTo: { mode: 'width', value: pixels || 96 },
    background: 'rgba(0,0,0,0)',
  })
  fs.writeFileSync(path.join(output, name + '.png'), image.render().asPng())
}

fs.mkdirSync(output, { recursive: true })
for (const file of fs.readdirSync(output)) {
  if (file.endsWith('.png')) fs.unlinkSync(path.join(output, file))
}
for (const [name, [lucideName, color, pixels, filled]] of Object.entries(ICONS)) {
  render(name, lucideName, COLORS[color], pixels, filled)
}

const imports = Object.keys(ICONS)
  .map((name) => `import icon_${name.replace(/-/g, '_')} from './icons/${name}.png'`)
  .join('\n')
const entries = Object.keys(ICONS)
  .map((name) => {
    const key = /^[A-Za-z_$][\w$]*$/.test(name) ? name : `'${name}'`
    return `  ${key}: icon_${name.replace(/-/g, '_')},`
  })
  .join('\n')
fs.writeFileSync(
  path.join(root, 'src/assets/icons.ts'),
  `// 由 scripts/generate-icons.cjs 生成，请勿手工修改。\n${imports}\n\nexport const icons = {\n${entries}\n} as const\nexport type IconName = keyof typeof icons\n`
)
console.log(`已从 Lucide 生成 ${Object.keys(ICONS).length} 个图标。`)
