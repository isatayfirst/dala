#!/usr/bin/env python3
"""Собирает файлы игры для приложения: python3 mobile/www.py <куда>. Берёт сайт как есть, подключает mobile/app.css и app.js, кладёт шрифты и музыку внутрь."""
import json, os, re, shutil, subprocess, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); out = os.path.abspath(sys.argv[1]); cache = os.path.join(root, 'mobile', 'cache')
os.makedirs(cache, exist_ok=True)
for d in ('src', 'styles', 'vendor'):
    shutil.rmtree(os.path.join(out, d), ignore_errors=True); shutil.copytree(os.path.join(root, d), os.path.join(out, d))
for f in ('app.css', 'app.js'): shutil.copy(os.path.join(root, 'mobile', f), out)

h = open(os.path.join(root, 'index.html'), encoding='utf-8').read()
def sub(a, b, n=1):
    global h
    h, k = re.subn(a, lambda m: b, h); assert k == n, (a, k)
fonts = re.search(r'https://fonts\.googleapis\.com/css2[^"]+', h).group(0)
sub(r'<html lang="ru">', '<html lang="ru" class="app">')
# высота экрана всегда 412 единиц: раскладка одинаковая на любом телефоне, меняется только ширина
sub(r'<meta name="viewport"[^>]*>', '''<script>(() => { const q = new URLSearchParams(location.search), w = +q.get('w') || innerWidth, h = +q.get('h') || innerHeight; document.write(`<meta name="viewport" content="width=${Math.round(412 * Math.max(w / h, 1.5))},user-scalable=no">`); })();</script>''')
sub(r'<link rel="preconnect"[^>]*>\n', ''); sub(r'<link rel="stylesheet" href="https://fonts[^>]*>', '<link rel="stylesheet" href="fonts/fonts.css">')
sub(r'<link rel="stylesheet" href="styles/(laptop|menus)\.css"[^>]*>\n', '', 2)
sub(r'(href="styles/phone\.css") media="[^"]*"', 'href="styles/phone.css"')
sub(r'</head>', '<link rel="stylesheet" href="app.css">\n</head>'); sub(r'(<script src="src/ui/ui\.js"></script>)', '<script src="src/ui/ui.js"></script>\n<script src="app.js"></script>')
open(os.path.join(out, 'index.html'), 'w', encoding='utf-8').write(h)
# слова про мышь и клавиатуру
for f, a, b in [('src/ui/year.js', 'Наведи на значок: увидишь', 'Нажми на значок: увидишь'), ('src/ui/year.js', 'Пробел ставит и снимает паузу, цифры меняют скорость.', 'Кнопка наверху ставит и снимает паузу, рядом с датой меняется скорость.'), ('src/ui/ending.js', 'наведи на область в таблице</span>', 'нажми на область в таблице</span>'), ('src/ui/ui.js', "'Браузер не дал сохранить'", "'Не хватило места, чтобы сохранить'")]:
    p = os.path.join(out, f); s = open(p, encoding='utf-8').read(); assert a in s, a; open(p, 'w', encoding='utf-8').write(s.replace(a, b))

def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36'}), timeout=60).read()
fd = os.path.join(cache, 'fonts')
if not os.path.exists(os.path.join(fd, 'fonts.css')):
    os.makedirs(fd, exist_ok=True); css, names = '', {}
    for m in re.finditer(r'/\* ([\w-]+) \*/\s*(@font-face \{.*?\})', get(fonts).decode(), re.S):
        if m.group(1) not in ('cyrillic', 'cyrillic-ext', 'latin', 'latin-ext'): continue
        u = re.search(r'url\((.*?)\)', m.group(2)).group(1); n = names.setdefault(u, f'{len(names)}.woff2'); css += m.group(2).replace(u, n) + '\n'
    with ThreadPoolExecutor(8) as x: list(x.map(lambda i: open(os.path.join(fd, i[1]), 'wb').write(get(i[0])), names.items()))
    open(os.path.join(fd, 'fonts.css'), 'w').write(css)
shutil.rmtree(os.path.join(out, 'fonts'), ignore_errors=True); shutil.copytree(fd, os.path.join(out, 'fonts'))

# музыка: часть списка, сжатая, чтобы приложение весило десятки мегабайт, а не сотню
KEEP = 'succession-main-title borodin-steppes grieg-morning mozart-figaro bach-goldberg-aria chopin-nocturne-9-2 haydn-lark brahms-3-3 smetana-vltava grieg-mountain-king beethoven-egmont beethoven-coriolan mozart-40-1 chopin-polonaise-53 tchaikovsky-6-3'.split()
md, mo = os.path.join(cache, 'music'), os.path.join(out, 'music'); os.makedirs(md, exist_ok=True); shutil.rmtree(mo, ignore_errors=True); os.makedirs(mo)
T = [t for t in json.load(open(os.path.join(root, 'music', 'tracks.json'), encoding='utf-8')) if t['file'].rsplit('.', 1)[0] in KEEP and os.path.exists(os.path.join(root, 'music', t['file']))]
def enc(t):
    n = t['file'].rsplit('.', 1)[0] + '.ogg'; c = os.path.join(md, n)
    if not os.path.exists(c): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', os.path.join(root, 'music', t['file']), '-vn', '-map', '0:a', '-c:a', 'libopus', '-b:a', '48k', c], check=True)
    shutil.copy(c, mo); return {**t, 'file': n}
with ThreadPoolExecutor(os.cpu_count()) as x: T = list(x.map(enc, T))
json.dump(T, open(os.path.join(mo, 'tracks.json'), 'w', encoding='utf-8'), ensure_ascii=False); open(os.path.join(mo, 'local.json'), 'w').write('[]')
