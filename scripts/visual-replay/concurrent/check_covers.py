"""Run with Vite serving src/client. Pass the local Vite URL as argv[1]."""
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"))
    page = browser.new_page()
    page.route("**/cover-check", lambda route: route.fulfill(content_type="text/html", body="<body></body>"))
    page.goto(sys.argv[1].rstrip("/") + "/cover-check")
    result = page.evaluate("""async root => {
      const packs = await import(root + '/shared/packs/index.ts')
      const {loadUniverse} = await import(root + '/universes/index.ts')
      packs.installUniverse(await loadUniverse('bayhaven'))
      const {coverUrl} = await import('/hud/jukebox/covers.ts')
      const original = HTMLCanvasElement.prototype.getContext
      const contexts = new Map()
      HTMLCanvasElement.prototype.getContext = function(type, options) {
        if (type === '2d' && !contexts.has(this)) contexts.set(this, options?.willReadFrequently)
        return original.call(this, type, options)
      }
      const albums = Array.from({length:24}, (_, i) =>
        ['Artist', 'Album ' + i, packs.RADIO[i % packs.RADIO.length].id])
      for (const args of albums) {
        if (coverUrl(...args) || coverUrl(...args)) throw Error('Unexpected synchronous cover')
      }
      const started = performance.now()
      while (albums.some(args => !coverUrl(...args))) {
        if (performance.now() - started > 30000) throw Error('Album art did not finish')
        await new Promise(resolve => setTimeout(resolve, 25))
      }
      HTMLCanvasElement.prototype.getContext = original
      const urls = new Set()
      for (const args of albums) {
        const url = coverUrl(...args)
        if (url !== coverUrl(...args)) throw Error('Unstable cached URL')
        urls.add(url)
        const blob = await (await fetch(url)).blob()
        const image = await createImageBitmap(blob)
        if (blob.type !== 'image/jpeg' || image.width !== 320 || image.height !== 320)
          throw Error('Incorrect format or dimensions')
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 32
        const ctx = canvas.getContext('2d', {willReadFrequently:true})
        ctx.drawImage(image, 0, 0, 32, 32)
        image.close()
        const pixels = ctx.getImageData(0,0,32,32).data
        if (new Set(new Uint32Array(pixels.buffer)).size < 16) throw Error('Blank cover')
      }
      const sleeves = [...contexts.keys()].filter(c => c.width === 320)
      const grain = [...contexts.keys()].filter(c => c.width === 128)
      if (sleeves.length !== albums.length || grain.length !== 1 || urls.size !== albums.length)
        throw Error('Cover or grain cache did not deduplicate')
      if (![...sleeves, ...grain].every(c => contexts.get(c)))
        throw Error('JPEG source requested a potentially GPU-backed canvas')
      return {covers: urls.size, grainTiles: grain.length}
    }""", "/@fs/" + (Path(__file__).resolve().parents[3] / "src").as_posix().lstrip("/"))
    print(result)
    browser.close()
