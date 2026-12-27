#!/usr/bin/env python3
"""Скачивает записи для игры с archive.org (всё под CC0), сжимает в music/ и пишет tracks.json и MUSIC.md.
Нужны python3 и ffmpeg. Запуск из корня проекта: python3 tools/get-music.py"""
import concurrent.futures, html, json, os, re, subprocess, tempfile, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {'User-Agent': 'dala-game-asset-fetch/1.0'}
MUSOPEN = 'MusopenKickstarterRecordings'
CHOPIN = 'musopen-chopin'

# (файл, композитор, название, настроение, источник, часть имени записи в источнике)
T = [
    ('borodin-steppes', 'Бородин', 'В Средней Азии', 'peace', MUSOPEN, 'In The Steppes of Central Asia.mp3'),
    ('grieg-morning', 'Григ', 'Пер Гюнт: Утро', 'peace', MUSOPEN, 'I. Morning.mp3'),
    ('smetana-vltava', 'Сметана', 'Влтава', 'peace', MUSOPEN, 'Vltava.mp3'),
    ('dvorak-american-1', 'Дворжак', 'Американский квартет, 1 часть', 'peace', MUSOPEN, "Op. 96, American - I. Allegro"),
    ('dvorak-american-2', 'Дворжак', 'Американский квартет, Lento', 'peace', MUSOPEN, "American - II. Lento"),
    ('borodin-nocturne', 'Бородин', 'Квартет № 2: Ноктюрн', 'peace', MUSOPEN, 'III. Nocturne Andante'),
    ('mozart-figaro', 'Моцарт', 'Свадьба Фигаро: увертюра', 'peace', MUSOPEN, 'Marriage of Figaro.mp3'),
    ('mozart-magic-flute', 'Моцарт', 'Волшебная флейта: увертюра', 'peace', MUSOPEN, 'Magic Flute Overture.mp3'),
    ('mendelssohn-italian-2', 'Мендельсон', 'Итальянская симфония, Andante', 'peace', MUSOPEN, "'Italian' - II."),
    ('mendelssohn-hebrides', 'Мендельсон', 'Гебриды', 'peace', MUSOPEN, "Fingal's Cave.mp3"),
    ('haydn-lark', 'Гайдн', 'Квартет «Жаворонок», 1 часть', 'peace', MUSOPEN, 'Lark - I. Allegro'),
    ('suk-meditation', 'Сук', 'Размышление', 'peace', MUSOPEN, 'Meditation.mp3'),
    ('brahms-3-3', 'Брамс', 'Симфония № 3, Poco allegretto', 'peace', MUSOPEN, 'III. Poco allegretto.mp3'),
    ('bach-goldberg-aria', 'Бах', 'Гольдберг-вариации: Ария', 'peace', MUSOPEN, 'BWV 988 - Aria.mp3'),
    ('chopin-nocturne-9-2', 'Шопен', 'Ноктюрн ми-бемоль мажор, op. 9 № 2', 'peace', CHOPIN, 'Nocturne Op. 9 no. 2 in E flat major.mp3'),
    ('chopin-nocturne-32-2', 'Шопен', 'Ноктюрн ля-бемоль мажор, op. 32 № 2', 'peace', CHOPIN, 'Nocturne Op. 32 no. 2 in A flat major.mp3'),
    ('beethoven-egmont', 'Бетховен', 'Эгмонт: увертюра', 'war', MUSOPEN, 'Egmont Overture Op. 84.mp3'),
    ('beethoven-coriolan', 'Бетховен', 'Кориолан: увертюра', 'war', MUSOPEN, 'Coriolan Overture.mp3'),
    ('beethoven-eroica-1', 'Бетховен', 'Героическая симфония, 1 часть', 'war', MUSOPEN, 'Eroica, Op. 55 - I. Allegro'),
    ('beethoven-eroica-2', 'Бетховен', 'Героическая симфония: Траурный марш', 'war', MUSOPEN, 'II. Marcia funebre'),
    ('grieg-mountain-king', 'Григ', 'В пещере горного короля', 'war', MUSOPEN, 'Hall Of The Mountain King.mp3'),
    ('brahms-tragic', 'Брамс', 'Трагическая увертюра', 'war', MUSOPEN, 'Tragic Overture.mp3'),
    ('brahms-4-4', 'Брамс', 'Симфония № 4, финал', 'war', MUSOPEN, 'IV. Allegro Energico'),
    ('tchaikovsky-6-3', 'Чайковский', 'Патетическая симфония, 3 часть', 'war', MUSOPEN, "III. Allegro molto vivace"),
    ('mozart-40-1', 'Моцарт', 'Симфония № 40, 1 часть', 'war', MUSOPEN, '1st Mov Molto allegro.mp3'),
    ('rimsky-easter', 'Римский-Корсаков', 'Светлый праздник', 'war', MUSOPEN, 'Russian Easter Festival Overture'),
    ('chopin-polonaise-53', 'Шопен', 'Героический полонез, op. 53', 'war', CHOPIN, 'PolonaiseOp.53InAFlatMajorheroic.mp3'),
]

def get(url):
    for i in range(4):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90).read()
        except Exception:
            if i == 3: raise
            time.sleep(4 * (i + 1))

have_all = all(os.path.exists(os.path.join(ROOT, 'music', t[0] + '.ogg')) for t in T)
meta = {} if have_all else {i: json.loads(get('https://archive.org/metadata/' + i)) for i in (MUSOPEN, CHOPIN)}
for m in meta.values():
    assert 'publicdomain/zero' in m['metadata']['licenseurl'], 'лицензия источника изменилась'
def server(i): return meta[i]['d1'], meta[i]['dir']
if not have_all:
    h, d = server(MUSOPEN)
    page = get(f'https://{h}/view_archive.php?archive={d}/Musopen%20DVD.zip').decode('utf-8', 'replace')
    inzip = [html.unescape(n) for n in re.findall(r'<a href="[^"]*">([^<]*\.mp3)</a>', page)]

def fetch(t):
    name, src, part = t[0], t[4], t[5]
    out = os.path.join(ROOT, 'music', name + '.ogg')
    if os.path.exists(out): return
    h, d = server(src)
    if src == MUSOPEN:
        found = [n for n in inzip if part in n]
        assert len(found) == 1, (name, found)
        url = f'https://{h}/view_archive.php?archive={d}/Musopen%20DVD.zip&file={urllib.parse.quote(found[0])}'
    else:
        url = f'https://{h}{d}/{urllib.parse.quote(part)}'
    with tempfile.TemporaryDirectory() as tmp:
        raw = os.path.join(tmp, 'a.mp3')
        with open(raw, 'wb') as f: f.write(get(url))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-vn', '-map_metadata', '-1', '-af', 'loudnorm=I=-20:TP=-2:LRA=14',
                        '-ar', '48000', '-c:a', 'libopus', '-b:a', '64k', os.path.join(tmp, 'a.ogg')], check=True)
        os.replace(os.path.join(tmp, 'a.ogg'), out) if os.stat(tmp).st_dev == os.stat(ROOT).st_dev else __import__('shutil').move(os.path.join(tmp, 'a.ogg'), out)
    print(name, os.path.getsize(out) // 1000, 'КБ', flush=True)

os.makedirs(os.path.join(ROOT, 'music'), exist_ok=True)
with concurrent.futures.ThreadPoolExecutor(3) as ex:
    list(ex.map(fetch, T))

listing = os.path.join(ROOT, 'music', 'tracks.json')
with open(listing, encoding='utf-8') as f: menu = [t for t in json.load(f) if t.get('menu')]  # главная тема добавлена вручную
with open(listing, 'w', encoding='utf-8') as f:
    json.dump(menu + [{'file': n + '.ogg', 'composer': c, 'title': s, 'mood': m} for n, c, s, m, _, _ in T]
              , f, ensure_ascii=False, indent=1)
    f.write('\n')
doc = os.path.join(ROOT, 'docs', 'MUSIC.md')
with open(doc, encoding='utf-8') as f: theme = re.search(r'## Главная тема\n.*?(?=\n## )', f.read(), re.S)
with open(doc, 'w', encoding='utf-8') as f:
    f.write('# Музыка и звуки\n\n## Классика\nВсе классические записи взяты из проекта Musopen и выложены под CC0 (свободны и произведение, и сама запись). '
            'Здесь они перекодированы в Opus 64 кбит/с с выровненной громкостью.\n\n'
            f'- Оркестр и квартеты: https://archive.org/details/{MUSOPEN}\n- Шопен: https://archive.org/details/{CHOPIN}\n\n'
            '| Файл | Композитор | Произведение | Когда играет | Источник |\n|---|---|---|---|---|\n')
    for n, c, s, m, src, part in T:
        f.write(f"| {n}.ogg | {c} | {s} | {'война' if m == 'war' else 'мир'} | {src}: {part.strip()} |\n")
    f.write('\n## Свой рок\nРока в репозитории нет. Всё, что игрок сам положил в `music/` сверх списка `tracks.json`, игра считает роком и играет по умолчанию. '
            'Это чужие коммерческие песни, поэтому они закрыты в `.gitignore`: не добавляйте их в git, репозиторий открытый и сам выкладывается на сайт.\n')
    if theme: f.write('\n' + theme.group(0))
    f.write('\n## Звуковые эффекты\nЧужих файлов нет: все эффекты синтезируются кодом игры в `src/ui/audio.js`.\n')
