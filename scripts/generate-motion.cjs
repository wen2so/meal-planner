const fs = require('node:fs')
const path = require('node:path')
const { Resvg } = require('@resvg/resvg-js')

const root = path.resolve(__dirname, '..')
const target = path.join(root, 'src/assets/motion')
function render(name, svg) {
  const image = new Resvg(svg, { fitTo: { mode: 'width', value: 440 } }).render()
  fs.writeFileSync(path.join(target, name + '.png'), image.asPng())
}
function extract(svg, expression, name) {
  const match = svg.match(expression)
  if (!match) throw new Error('缺少动画图层：' + name)
  render(
    name,
    '<svg viewBox="0 0 220 130" xmlns="http://www.w3.org/2000/svg">' + match[0] + '</svg>'
  )
  return svg.replace(match[0], '')
}
for (const kind of ['pot', 'scan', 'basket', 'mix', 'table', 'success']) {
  let svg = fs.readFileSync(path.join(target, kind + '.svg'), 'utf8')
  if (kind === 'pot') {
    svg = extract(svg, /<g class="pot-lid">[\s\S]*?<\/g>/, 'pot-lid')
    svg = svg.replace(/<g class="svg-steam"[^>]*>[\s\S]*?<\/g>/, '')
  }
  if (kind === 'table') {
    for (const part of ['plate', 'fork', 'spoon'])
      svg = extract(
        svg,
        new RegExp('<g class="table-' + part + '"[^>]*>[\\s\\S]*?<\\/g>'),
        'table-' + part
      )
  }
  if (kind === 'success') {
    svg = extract(svg, /<circle class="success-ring"[^>]*\/>/, 'success-ring')
    svg = extract(svg, /<path class="success-check"[^>]*\/>/, 'success-check')
  }
  render(kind, svg)
}
console.log('已根据 6 组 SVG 设计稿生成小程序动画素材及独立图层。')
