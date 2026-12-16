"""Exercise Input against real Chromium pointer lock on a local Vite origin."""
import os
import sys

from playwright.sync_api import sync_playwright


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"))
    page = browser.new_page(viewport={"width": 640, "height": 360})
    page.set_default_timeout(5000)
    page.route("**/pointer-check", lambda r: r.fulfill(
        body='<canvas width="640" height="360"></canvas>', content_type="text/html"))
    page.goto(sys.argv[1].rstrip("/") + "/pointer-check")
    page.evaluate("""async () => {
      const {Input} = await import('/game/input.ts')
      const canvas = document.querySelector('canvas')
      const input = window.input = new Input(canvas)
      window.requests = 0
      const request = canvas.requestPointerLock.bind(canvas)
      canvas.requestPointerLock = () => {
        if (++window.requests === 1) return Promise.reject(new Error('Initial capture denied'))
        return request()
      }
      input.setFirstPerson(true)
      window.overlay = open => {
        input.wantsCursor = () => open
        input.syncPointer()
        input.syncPointer()
      }
      overlay(true)
      overlay(false)
      if (requests !== 1 || document.pointerLockElement) throw Error('Captured an idle cursor')
    }""")
    page.mouse.click(120, 100)
    page.wait_for_function("document.pointerLockElement && requests === 2")
    page.evaluate("overlay(true)")
    page.wait_for_function("!document.pointerLockElement")
    page.evaluate("overlay(false)")
    page.wait_for_function("document.pointerLockElement && requests === 3")
    page.evaluate("overlay(true)")
    page.wait_for_function("!document.pointerLockElement")
    page.evaluate("""() => {
      input.setFirstPerson(false)
      overlay(false)
      if (requests !== 3 || document.pointerLockElement) throw Error('Captured in top view')
    }""")
    print("PASS initial denial, idle overlay, click capture, lock restoration and top view")
    browser.close()
