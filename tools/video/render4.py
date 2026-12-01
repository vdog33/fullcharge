import sys, asyncio, subprocess, os
from playwright.async_api import async_playwright
SEGS=[(0,8.6),(8.6,17.4),(17.4,22.8),(22.8,30.4),(30.4,38.9),(38.9,44.8),(44.8,52)]
FPS=30
async def main(which):
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--allow-file-access-from-files'])
        pg=await b.new_page(viewport={'width':1080,'height':1920})
        await pg.goto('file:///home/claude/video/scene4.html'); await pg.wait_for_timeout(500)
        for i in which:
            a,e=SEGS[i]; n=round((e-a)*FPS); tmp=f'v4seg{i}.tmp.mp4'
            ff=subprocess.Popen(['ffmpeg','-v','error','-y','-f','image2pipe','-framerate',str(FPS),'-c:v','mjpeg','-i','-',
               '-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-r',str(FPS),tmp],stdin=subprocess.PIPE)
            for k in range(n):
                await pg.evaluate(f'render({a+k/FPS})')
                ff.stdin.write(await pg.screenshot(type='jpeg', quality=92))
            ff.stdin.close(); ff.wait()
            if ff.returncode==0: os.replace(tmp,f'v4seg{i}.mp4'); print('seg',i,'done',flush=True)
        await b.close()
asyncio.run(main([int(x) for x in sys.argv[1:]] or range(len(SEGS))))
