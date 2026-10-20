const { chromium } = require('playwright')
const { join } = require('node:path')
const paths = {
  leaf: 'M19 3C9 2 3 7 5 14c2 7 12 5 14-11ZM5 20l9-10M9 15v-4M12 12h4',
  home: 'm3 10 9-7 9 7M5 9v12h14V9M9 21v-8h6v8',
  book: 'M4 4h6c2 0 2 1 2 2 0-1 0-2 2-2h6v16h-6c-1 0-2 1-2 1s-1-1-2-1H4ZM12 6v15',
  people:
    'M16 21v-2c0-3-3-4-6-4s-6 1-6 4v2M10 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM17 5c4 0 4 6 0 6M19 15c2 1 3 2 3 5',
  fridge: 'M5 3h14v18H5ZM5 10h14M8 6v2M8 13v3',
  camera: 'M3 7h4l2-3h6l2 3h4v14H3ZM12 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
  wheel:
    'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM12 2v7M12 15v7M2 12h7M15 12h7M5 5l5 5M14 14l5 5M5 19l5-5M14 10l5-5M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
}
;(async () => {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium'
  const browser = await chromium.launch({ executablePath })
  const page = await browser.newPage({ viewport: { width: 24, height: 24 }, deviceScaleFactor: 3 })
  for (const [name, path] of Object.entries(paths)) {
    await page.setContent(
      `<html style="background:transparent"><body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${name === 'wheel' ? '#D9854A' : name === 'arrow' ? 'white' : '#345D43'}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg></body></html>`
    )
    await page.screenshot({
      path: join(__dirname, '../src/assets/icons', name + '.png'),
      omitBackground: true,
    })
  }
  await browser.close()
})().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
