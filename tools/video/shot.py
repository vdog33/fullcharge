import sys, asyncio
from playwright.async_api import async_playwright
async def main(ts):
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--allow-file-access-from-files'])
        pg=await b.new_page(viewport={'width':1080,'height':1920})
        await pg.goto('file:///home/claude/video/scene.html'); await pg.wait_for_timeout(500)
        for t in ts:
            await pg.evaluate(f'render({t})')
            await pg.screenshot(path=f'f_{t}.jpg', type='jpeg', quality=85)
        await b.close()
asyncio.run(main([float(x) for x in sys.argv[1:]]))
