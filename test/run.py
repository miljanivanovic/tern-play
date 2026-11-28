import asyncio, http.server, threading, functools, os, re, json, sys
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8765

def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    httpd.serve_forever()

threading.Thread(target=serve, daemon=True).start()
OUT = os.path.join(ROOT, "test", "shots"); os.makedirs(OUT, exist_ok=True)

async def main():
    errors = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        ctx = await browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        MODE = os.environ.get("MOCK", "artifact")
        await ctx.add_init_script(path=os.path.join(ROOT, "test", "mock-gs.js" if MODE == "gs" else "mock.js"))
        page = await ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append("console." + m.type + ": " + m.text) if m.type in ("error",) else None)
        if MODE == "gs":
            # gate: games open in the future -> register disabled
            await page.add_init_script("window.__opensAt = new Date(Date.now()+3600e3).toISOString();")
            await page.goto(f"http://127.0.0.1:{PORT}/index.html"); await page.wait_for_timeout(400)
            assert await page.is_disabled("#btn-register") and "open" in (await page.text_content("#gate-note"))
            await page.screenshot(path=f"{OUT}/00-gated.png")
            await page.evaluate("window.__opensAt = ''")
            await page.add_init_script("window.__opensAt = '';")
        await page.goto(f"http://127.0.0.1:{PORT}/index.html")
        await page.wait_for_timeout(400)
        await page.screenshot(path=f"{OUT}/01-start.png")
        assert await page.is_visible("#v-start"), "start view"
        assert not await page.is_disabled("#btn-register")
        assert await page.evaluate("getComputedStyle(document.getElementById('demo-note')).display") == "none", "demo note should be hidden with db"

        # register
        await page.click("#btn-register")
        await page.screenshot(path=f"{OUT}/02-register.png")
        await page.click("#reg-submit"); await page.wait_for_timeout(100)
        assert "name" in (await page.text_content("#reg-err")).lower()
        await page.fill("input[name=name]", "Miljan Ivanovic")
        await page.fill("input[name=mobile]", "+971501234567")
        await page.fill("input[name=email]", "miljan@example.com")
        await page.click("#reg-submit"); await page.wait_for_timeout(100)
        assert "rent or own" in (await page.text_content("#reg-err")).lower()
        await page.click("#seg-home label:first-child span"); await page.wait_for_timeout(50)
        assert await page.is_visible("#f-cheques")
        await page.click("#reg-submit"); await page.wait_for_timeout(100)
        assert "cheques" in (await page.text_content("#reg-err")).lower()
        await page.click("#seg-cheques label:nth-child(4) span")
        await page.click("#reg-submit"); await page.wait_for_timeout(100)
        assert "consent" in (await page.text_content("#reg-err")).lower()
        await page.check("input[name=consent]")
        await page.screenshot(path=f"{OUT}/02b-register-filled.png")
        await page.click("#reg-submit"); await page.wait_for_timeout(300)
        assert await page.is_visible("#v-hub"), "hub after register"
        await page.screenshot(path=f"{OUT}/03-hub.png")
        n = await page.evaluate("window.__sheet ? window.__sheet.players.length : [...window.__mockStore.keys()].filter(k=>k.startsWith('players/')).length")
        assert n == 1, f"player saved {n}"
        pl = await page.evaluate("window.__sheet ? window.__sheet.players[0] : [...window.__mockStore.values()][0].data")
        assert pl["home"] == "Rent" and pl["cheques"] == "4", pl

        # QUICK MATH: answer 8 questions then give up (counts as the one attempt)
        await page.click("button.card[data-game=math]")
        await page.wait_for_timeout(900)
        await page.screenshot(path=f"{OUT}/04-countdown.png")
        await page.wait_for_selector("#v-math.on", timeout=6000)
        await page.wait_for_timeout(100)
        assert await page.text_content("#m-time") == "30"
        for i in range(8):
            q = await page.text_content("#m-q")
            expr = q.replace("×", "*").replace("÷", "/").replace("−", "-")
            ans = eval(expr)
            btn = page.locator(f"#m-opts button[data-v='{int(ans)}']")
            if i == 5:
                wrong = page.locator("#m-opts button").filter(has_not_text=str(int(ans))).first
                await wrong.click()
            else:
                await btn.click()
            await page.wait_for_timeout(700)
        await page.screenshot(path=f"{OUT}/05-math.png")
        score = int(await page.text_content("#m-score"))
        assert score >= 60, f"score {score}"
        await page.click("#m-giveup"); await page.wait_for_timeout(100)
        assert "Sure" in (await page.text_content("#m-giveup"))
        await page.click("#m-giveup")
        await page.wait_for_selector("#v-result.on", timeout=5000)
        await page.screenshot(path=f"{OUT}/06-result-math.png")
        rank = await page.text_content("#res-rank")
        assert "#1" in rank, rank
        assert "s per answer" in (await page.text_content("#res-lab"))
        assert await page.locator("#res-again").count() == 0
        plays = await page.evaluate("window.__sheet ? window.__sheet.plays : [...window.__mockStore.entries()].filter(([k])=>k.startsWith('plays/')).map(([k,v])=>v.data)")
        assert plays[0]["game"] == "math" and plays[0]["score"] == score, plays
        assert isinstance(plays[0].get("tie"), (int, float)), plays[0]
        # one attempt: card disabled
        await page.click("#res-hub"); await page.wait_for_timeout(200)
        assert "done" in (await page.get_attribute("button.card[data-game=math]", "class"))
        assert "Played" in (await page.text_content("#best-math"))
        await page.screenshot(path=f"{OUT}/03b-hub-after-math.png")

        # BORDER HOP
        await page.click("button.card[data-game=borders]")
        await page.wait_for_selector("#v-borders.on", timeout=6000); await page.wait_for_timeout(150)
        for rnd in range(2):
            start = await page.text_content("#b-start"); target = await page.text_content("#b-target"); opt = int(await page.text_content("#b-opt"))
            route = await page.evaluate(f"shortestPath({json.dumps(start)},{json.dumps(target)})")
            print("round", rnd + 1, start, "->", target, opt, route)
            assert len(route) - 1 == opt
            assert (opt == 3) if rnd == 0 else (6 <= opt <= 8)
            if rnd == 0:
                await page.fill("#b-input", "Canada" if start not in ("United States", "Canada", "Mexico") else "Spain")
                await page.wait_for_timeout(100)
                await page.screenshot(path=f"{OUT}/07-borders-suggest.png")
                await page.keyboard.press("Enter"); await page.wait_for_timeout(100)
                print("msg", await page.text_content("#b-msg"))
            order = ([route[-2]] + route[1:-2]) if rnd == 0 and len(route) > 3 else route[1:-1]
            for c in order:
                await page.fill("#b-input", c[:5])
                await page.wait_for_timeout(80)
                await page.locator("#b-list li", has_text=c).first.dispatch_event("pointerdown")
                await page.wait_for_timeout(120)
                if await page.evaluate("!!document.querySelector('#v-result.on')") or "done" in (await page.text_content("#b-msg")):
                    break
            if rnd == 0:
                await page.screenshot(path=f"{OUT}/08-borders-done.png")
                await page.click("#b-map"); await page.wait_for_timeout(100)
                await page.screenshot(path=f"{OUT}/08b-borders-world.png")
                await page.wait_for_function("document.getElementById('b-round').textContent.includes('2 of 2')", timeout=5000)
                await page.wait_for_timeout(150)
                await page.screenshot(path=f"{OUT}/08c-borders-round2.png")
        await page.wait_for_selector("#v-result.on", timeout=5000)
        await page.wait_for_timeout(300)
        await page.screenshot(path=f"{OUT}/09-result-borders.png", full_page=True)
        bscore = await page.text_content("#res-score")
        print("borders time", bscore, await page.text_content("#res-lab"), "|", await page.text_content("#res-extra"))
        assert ":" in bscore
        assert await page.locator("#res-map-0 path").count() > 100 and await page.locator("#res-map-1 path").count() > 100

        # REACTION
        await page.click("#res-hub"); await page.click("button.card[data-game=reaction]")
        await page.wait_for_selector("#v-reaction.on", timeout=6000); await page.wait_for_timeout(150)
        # tap early once
        await page.dispatch_event("#r-area", "pointerdown"); await page.wait_for_timeout(100)
        assert "early" in (await page.text_content("#r-big")).lower()
        await page.screenshot(path=f"{OUT}/10-reaction-early.png")
        for r in range(5):
            await page.wait_for_function("document.getElementById('r-area').classList.contains('go')", timeout=8000)
            await page.wait_for_timeout(180 + r * 20)
            await page.dispatch_event("#r-area", "pointerdown")
            await page.wait_for_timeout(100)
            if r == 2: await page.screenshot(path=f"{OUT}/11-reaction-hit.png")
        await page.wait_for_selector("#v-result.on", timeout=5000)
        await page.screenshot(path=f"{OUT}/12-result-reaction.png")
        rs = await page.text_content("#res-score"); print("reaction", rs)
        assert "ms" in rs

        # LEADERBOARD
        await page.click("#res-lb"); await page.wait_for_timeout(200)
        await page.screenshot(path=f"{OUT}/13-leaderboard.png")
        assert await page.is_visible("#v-lb")
        await page.click("#lb-tabs button[data-g=overall]"); await page.wait_for_timeout(100)
        await page.screenshot(path=f"{OUT}/13-leaderboard.png")
        assert "Miljan I." in (await page.text_content("#lb-table")) and "M 100" in (await page.text_content("#lb-table"))
        await page.click("#lb-tabs button[data-g=borders]"); await page.wait_for_timeout(100)
        await page.screenshot(path=f"{OUT}/13b-leaderboard-borders.png")
        assert ":" in (await page.text_content("#lb-table"))

        # TV with data
        await page.goto(f"http://127.0.0.1:{PORT}/index.html#tv"); await page.wait_for_timeout(400)
        await page.set_viewport_size({"width": 1600, "height": 900}); await page.wait_for_timeout(300)
        tvt = await page.text_content("#tv")
        assert all(k in tvt for k in ("Overall", "Quick Math", "Border Hop", "Reaction Test", "Miljan I.")), tvt
        await page.screenshot(path=f"{OUT}/15a-tv-all.png")
        await page.set_viewport_size({"width": 390, "height": 844})

        # ADMIN
        await page.goto(f"http://127.0.0.1:{PORT}/index.html#admin"); await page.wait_for_timeout(400)
        if MODE == "gs":
            assert "Open the Google Sheet" in (await page.text_content("#v-admin"))
            await page.screenshot(path=f"{OUT}/14-admin-gs.png")
        else:
            await page.fill("#ad-pin", "0000"); await page.click("#ad-enter"); await page.wait_for_timeout(100)
            assert "Wrong" in (await page.text_content("#ad-err"))
            await page.fill("#ad-pin", "2026"); await page.click("#ad-enter"); await page.wait_for_timeout(400)
            await page.set_viewport_size({"width": 1200, "height": 900})
            await page.wait_for_timeout(200)
            await page.screenshot(path=f"{OUT}/14-admin.png", full_page=True)
            assert "Miljan Ivanovic" in (await page.text_content("#ad-table"))
            await page.click("#ad-csv"); await page.wait_for_timeout(200)
            d = await page.evaluate("window.__downloads")
            assert d and d[0]["data"].startswith("Name,Mobile") and "Overall points" in d[0]["data"], d
            print("CSV:\n" + d[0]["data"])
            await page.fill("#set-prize", "Win a Tern hamper"); await page.fill("#set-event", "Ripe Market"); await page.click("#set-save"); await page.wait_for_timeout(300)
            cfgd = await page.evaluate("window.__mockStore.get('config/main').data")
            assert cfgd["event"] == "Ripe Market", cfgd
            await page.wait_for_timeout(200)
            assert await page.text_content("#st-plays") == "0", await page.text_content("#st-plays")
            # TV after event change
            await page.goto(f"http://127.0.0.1:{PORT}/index.html#tv"); await page.wait_for_timeout(400)
            await page.set_viewport_size({"width": 1600, "height": 900}); await page.wait_for_timeout(200)
            await page.screenshot(path=f"{OUT}/15-tv.png")
            assert "Win a Tern hamper" in (await page.text_content("#tv"))

        # demo mode (no claude runtime)
        ctx2 = await browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page2 = await ctx2.new_page()
        page2.on("pageerror", lambda e: errors.append("demo:" + str(e)))
        await page2.goto(f"http://127.0.0.1:{PORT}/index.html"); await page2.wait_for_timeout(300)
        assert await page2.is_visible("#demo-note"), "demo note visible without runtime"
        await page2.screenshot(path=f"{OUT}/16-demo.png")
        await browser.close()
    print("ERRORS:", errors)
    assert not errors, errors
    print("ALL OK")

asyncio.run(main())
