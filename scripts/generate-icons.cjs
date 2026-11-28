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
  base: '#707E46',
  white: '#FFFFFF',
  accent: '#3E481D',
  error: '#CC0000',
  nav: '#C0CBA9',
}

// 名称: [Lucide 图标名, 颜色, 输出像素, 是否填充]
const ICONS = {
  // 导航与首页
  leaf: ['leaf', 'base'],
  home: ['house', 'accent'],
  book: ['book-open', 'accent'],
  people: ['users', 'accent'],
  'people-base': ['users', 'base'],
  fridge: ['refrigerator', 'accent'],
  'home-muted': ['house', 'nav'],
  'book-muted': ['book-open', 'nav'],
  'people-muted': ['users', 'nav'],
  'fridge-muted': ['refrigerator', 'nav'],
  camera: ['camera', 'base'],
  wheel: ['ferris-wheel', 'accent'],
  arrow: ['arrow-right', 'white'],

  // 导航与操作
  'chevron-left': ['chevron-left', 'base'],
  'chevron-right': ['chevron-right', 'base'],
  'chevron-down': ['chevron-down', 'base'],
  x: ['x', 'base'],
  plus: ['plus', 'base'],
  minus: ['minus', 'base'],
  'plus-white': ['plus', 'white'],
  search: ['search', 'base'],
  clock: ['clock', 'base'],
  heart: ['heart', 'base'],
  'heart-filled': ['heart', 'accent', 96, true],
  check: ['check', 'base'],
  'check-white': ['check', 'white'],
  'circle-check': ['circle-check', 'base', 192],
  smile: ['smile', 'base'],
  'rotate-ccw': ['rotate-ccw', 'base'],
  sparkles: ['sparkles', 'base'],
  'sparkles-white': ['sparkles', 'white'],
  'chef-hat': ['chef-hat', 'base', 192],
  'shopping-basket': ['shopping-basket', 'base'],
  archive: ['archive', 'base'],
  pencil: ['pencil', 'base'],
  'trash-2': ['trash-2', 'error'],
  'clipboard-list': ['clipboard-list', 'base'],
  copy: ['copy', 'base'],
  'copy-white': ['copy', 'white'],
  'share-2': ['share-2', 'white'],
  'share-2-green': ['share-2', 'base'],
  'user-plus': ['user-plus', 'base'],
  history: ['history', 'base'],
  'cloud-sun': ['cloud-sun', 'base'],
  'list-checks': ['list-checks', 'base'],
  'sliders-horizontal': ['sliders-horizontal', 'base'],
  'refresh-cw': ['refresh-cw', 'base'],
  'settings-2': ['settings-2', 'base'],
  'calendar-days': ['calendar-days', 'base'],
  'map-pin': ['map-pin', 'base'],
  info: ['info', 'base'],
  'circle-alert': ['circle-alert', 'error'],
  'triangle-alert': ['triangle-alert', 'error'],
  utensils: ['utensils', 'base'],
  'utensils-white': ['utensils', 'white'],
  'cooking-pot': ['cooking-pot', 'base', 192],
  receipt: ['receipt', 'base'],
  image: ['image', 'base'],
  'scan-line': ['scan-line', 'base'],
  'scan-line-white': ['scan-line', 'white'],
  'wand-sparkles': ['wand-sparkles', 'base'],
  package: ['package', 'base'],
  'move-right': ['move-right', 'base'],
  'log-out': ['log-out', 'error'],
  'book-heart': ['book-heart', 'base'],
  'calendar-check': ['calendar-check', 'base'],
  'circle-help': ['circle-help', 'base'],
  ellipsis: ['ellipsis', 'base'],
  'message-plus': ['message-circle-plus', 'base'],

  // 食材插画
  salad: ['salad', 'base'],
  fish: ['fish', 'base'],
  egg: ['egg', 'base'],
  milk: ['milk', 'base'],
  carrot: ['carrot', 'base'],
  avocado: ['avocado', 'base'],
  citrus: ['citrus', 'base'],
  wheat: ['wheat', 'base'],
  sprout: ['sprout', 'base', 192],
  broccoli: ['broccoli', 'base'],
  shrimp: ['shrimp', 'base'],
  apple: ['apple', 'base'],
  grape: ['grape', 'base'],
  cherry: ['cherry', 'base'],
  banana: ['banana', 'base'],
  beef: ['beef', 'base'],
  drumstick: ['drumstick', 'base'],
  ham: ['ham', 'base'],
  coffee: ['coffee', 'base'],
  cookie: ['cookie', 'base'],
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
