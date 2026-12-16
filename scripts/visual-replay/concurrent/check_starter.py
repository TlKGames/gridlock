"""Verify the starter HUD cache against the live Bayhaven pack. Requires local Vite."""
import argparse
import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[3] / "src"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("origin")
parser.add_argument("--refresh", action="store_true", help="Regenerate the starter PNG with the game's renderer")
args = parser.parse_args()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"),
                                 args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    page = browser.new_page()
    page.route("**/icon-check", lambda r: r.fulfill(body="<body></body>", content_type="text/html"))
    page.goto(args.origin.rstrip("/") + "/icon-check")
    icon = page.evaluate("""async ([root, refresh]) => {
      const packs = await import(root + '/shared/packs/index.ts')
      packs.installUniverse(await (await import(root + '/universes/index.ts')).loadUniverse('bayhaven'))
      const {iconsFor} = await import('/hud/inventory/icons.ts')
      const {specOf} = await import('/hud/inventory/view.ts')
      const {weaponThumbs} = await import('/render/weaponStage.ts')
      const id = packs.RULES.startWeapons[0].weapon
      const item = {id, gun:true}
      const {cells, model} = specOf(item)
      const size = cells.map(n => n * 72)
      let url
      if (refresh) {
        url = weaponThumbs([{key:'inv:g:'+id, parts:model}], size).get('inv:g:'+id)
      } else {
        const original = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function(type, ...rest) {
          if (type.startsWith('webgl')) throw Error('Unexpected live render during join')
          return original.call(this, type, ...rest)
        }
        url = iconsFor([item])(item)
        if (!url || iconsFor([item])(item) !== url) throw Error('Unstable starter URL')
        HTMLCanvasElement.prototype.getContext = original
      }
      const img = new Image()
      img.src = url
      await img.decode()
      const {width, height} = img
      if (width !== size[0] || height !== size[1]) throw Error('Wrong icon dimensions')
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d', {willReadFrequently:true})
      ctx.drawImage(img, 0, 0)
      const data = ctx.getImageData(0, 0, width, height).data
      const alpha = data.filter((_, i) => i % 4 === 3)
      if (!alpha.includes(0) || !alpha.includes(255)) throw Error('Missing transparency or foreground')
      return {id, model:JSON.stringify(model), url, width, height}
    }""", ["/@fs/" + root.as_posix().lstrip("/"), args.refresh])
    browser.close()

path = root / "client/hud/inventory/starterIcon.json"
if args.refresh:
    path.write_text(json.dumps(icon, indent=2) + "\n")
elif json.loads(path.read_text()) != icon:
    raise RuntimeError("Cached icon does not match the current starter")
print("PASS starter HUD icon", icon["width"], icon["height"])
