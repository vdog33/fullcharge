# On-scene promo video (AI-generated animation)

scene.html draws every frame (open it, call render(seconds)). render.py films it with headless Chrome into seg*.mp4 (needs playwright + ffmpeg); wordmark.png and bolt-shield.png come from ../../assets. Join with the concat demuxer and add mix.wav.
