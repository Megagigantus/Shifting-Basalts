import asyncio, sys
from playwright.async_api import async_playwright
# Usage: python review.py <out-folder> [url]
# Renders the review shots from a served concept build. Needs: pip install playwright; playwright install chromium
out=sys.argv[1]
url=sys.argv[2] if len(sys.argv)>2 else 'http://localhost:8766/index.html'
SHOTS=[('r1',None,0),('r1s','__c2.timeScale(0.25); __c2.shiftRoom()',8000),('r2','__c2.timeScale(1)',3000),('r3',None,0),('r4',None,0),('r5',None,0),('r6',None,0),('r7',None,0),('r6b',"__c2.shot('r6')",6000),('r6c','__c2.bloodied()',4000)]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1280,'height':760})
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(url+'#r1-clean')
        await pg.wait_for_timeout(7000)
        for name, js, wait in SHOTS:
            base=name[:2]
            if name in ('r1','r2','r3','r4','r5','r6','r7'):
                if name in ('r4','r7'): await pg.evaluate("__c2.timeScale(0.3)")
                await pg.evaluate(f"__c2.shot('{base}')")
                await pg.wait_for_timeout(5500 if name not in ('r4','r7') else 7000)
                if name in ('r4','r7'): await pg.evaluate("__c2.timeScale(1)")
            if js:
                await pg.evaluate(js); await pg.wait_for_timeout(wait)
            await pg.screenshot(path=f'{out}/{name}.png')
        print(errs)
        await b.close()
asyncio.run(main())
