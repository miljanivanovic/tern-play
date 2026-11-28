import asyncio, http.server, threading, functools, os, json, random
from playwright.async_api import async_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT=8766
def serve():
    httpd=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),functools.partial(http.server.SimpleHTTPRequestHandler,directory=ROOT)); httpd.serve_forever()
threading.Thread(target=serve,daemon=True).start()
names=["Miljan I.","Sara K.","Ahmed R.","Lina M.","Omar S.","Priya N.","Jonas W.","Fatima A.","Luca B.","Noor H.","Daniel P.","Aisha T."]
random.seed(4)
plays=[]
for i,n in enumerate(names):
    pid="p%d"%i
    if i<11: plays.append(dict(id="m%d"%i,playerId=pid,name=n,company="",game="math",score=random.choice([85,100,115,130,145,160,175,190]),event="Event 1",createdAt="2026-11-28T08:%02d:00Z"%i,tie=random.randint(1400,3200),correct=random.randint(8,16)))
    if i<9: plays.append(dict(id="b%d"%i,playerId=pid,name=n,company="",game="borders",score=random.randint(48,170),event="Event 1",createdAt="2026-11-28T08:%02d:30Z"%i))
    if i<10: plays.append(dict(id="r%d"%i,playerId=pid,name=n,company="",game="reaction",score=random.randint(190,340),event="Event 1",createdAt="2026-11-28T08:%02d:45Z"%i))
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        ctx=await b.new_context(viewport={"width":1920,"height":1080},device_scale_factor=1)
        await ctx.add_init_script(path=os.path.join(ROOT,"test","mock-gs.js"))
        await ctx.add_init_script("window.__seedPlays=%s;"%json.dumps(plays))
        await ctx.add_init_script("(function(){const o=window.google;})();")
        page=await ctx.new_page()
        await page.goto(f"http://127.0.0.1:{PORT}/index.html#tv")
        await page.wait_for_timeout(300)
        await page.evaluate("window.__sheet.plays.push(...window.__seedPlays)")
        await page.wait_for_timeout(7000)
        await page.screenshot(path=os.path.join(ROOT,"test","shots","tv-showcase.png"))
        await b.close()
asyncio.run(main())
