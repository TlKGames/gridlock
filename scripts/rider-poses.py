"""Run with Vite serving src/client. Pass its URL as argv[1]. Requires Python Playwright."""
import os
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"))
    page = browser.new_page()
    page.route("**/rider-check", lambda route: route.fulfill(content_type="text/html", body="<body></body>"))
    page.goto(sys.argv[1].rstrip("/") + "/rider-check")
    print(page.evaluate("""async src => {
      const packs = await import(src + '/shared/packs/index.ts');
      const { loadUniverse } = await import(src + '/universes/index.ts');
      const { loadClientAssets } = await import(src + '/universes/client.ts');
      const { setAssets } = await import('/assets.ts');
      packs.installUniverse(await loadUniverse('bayhaven'));
      setAssets(await loadClientAssets('bayhaven'));
      await (await import('/render/models.ts')).loadModels().all();
      const { makePed, ridePed, animatePed, PED_S } = await import('/render/pedMesh.ts');
      const { makeVehicle } = await import('/render/vehicleMesh.ts');
      const { showTack } = await import('/render/tackView.ts');
      const { animateLegs } = await import('/render/legs.ts');
      const { tackCode } = await import(src + '/shared/tack.ts');
      const { BODY_TYPES, HEIGHTS, SHOE_STYLES } = await import(src + '/shared/packs/wardrobe.ts');
      const { VEHICLES, PLAYER_ARCHETYPE, DEFAULT_LOOK } = packs;
      let checks = 0, worst = 0;
      for (const breed of ['quarter_horse','paint_horse','thoroughbred','arabian','clydesdale','mustang']) {
        const type = VEHICLES.findIndex(s => s.id === breed), spec = VEHICLES[type];
        const h = makeVehicle(type, 0, false), g = spec.gaits;
        if (!h.legs.length) throw Error('Missing model for ' + breed);
        for (const body of BODY_TYPES.keys()) for (const height of HEIGHTS.keys()) for (const shoes of SHOE_STYLES.keys()) {
          const v = makePed(42, PLAYER_ARCHETYPE, '#ffffff', { ...DEFAULT_LOOK, body, height, shoes });
          const merged = v.shinL.geometry;
          h.root.add(v.root);
          v.root.scale.setScalar(1.085 / PED_S);
          for (const id of ['western_saddle','english_saddle','racing_saddle']) {
            showTack(h, tackCode({ saddle: { id, colour: 0 } }));
            if (!h.stirrup) throw Error(breed + ' missing ' + id);
            let x = 0;
            h.gait = undefined;
            for (const speed of [0, g.walk, g.trot, g.canter, g.gallop]) {
              for (let i = 0; i < 20; i++) animateLegs(h, spec, x += speed / 30, 0, 1 / 30);
              h.root.position.set(x, speed * .01, 2);
              h.root.rotation.set(.05, x, -.1);
              ridePed(v, spec.saddles[0], false, false, h.stirrup);
              h.root.updateMatrixWorld(true);
              for (const side of [-1, 1]) {
                const goal = h.stirrup.clone();
                goal.z *= side;
                goal.applyMatrix4(h.root.matrixWorld);
                const boot = side < 0 ? v.boots.left : v.boots.right;
                const knee = boot.parent.position.clone().applyQuaternion(boot.parent.parent.quaternion);
                if (!(knee.x > 0 && side * knee.z > 0 && boot.visible)) throw Error('Bad knee or boot ' + breed);
                const box = boot.geometry.boundingBox, sole = box.getCenter(goal.clone());
                sole.y = box.min.y;
                const miss = sole.applyMatrix4(boot.matrixWorld).distanceTo(goal);
                if (!(miss < .001)) throw Error([breed, body, height, shoes, id, speed, side, miss].join(' '));
                worst = Math.max(worst, miss);
                checks++;
              }
            }
          }
          showTack(h, 0);
          ridePed(v, spec.saddles[0], false, false, h.stirrup);
          if (h.stirrup || v.boots.left.visible || v.shinL.geometry !== merged) throw Error('Bareback');
          showTack(h, tackCode({ saddle: { id: 'western_saddle', colour: 0 } }));
          ridePed(v, spec.saddles[0], false, false, h.stirrup);
          animatePed(v, 1 / 30, 0, false, false, false, false);
          if (v.boots.right.visible || v.shinR.geometry !== merged) throw Error('Dismount');
          v.dispose();
        }
      }
      return { checks, worst };
    }""", "/@fs/" + (Path(__file__).resolve().parents[1] / "src").as_posix().lstrip("/")))
    browser.close()
