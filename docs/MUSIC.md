# Музыка и звуки

## Классика
Все классические записи взяты из проекта Musopen и выложены под CC0 (свободны и произведение, и сама запись). Здесь они перекодированы в Opus 64 кбит/с с выровненной громкостью.

- Оркестр и квартеты: https://archive.org/details/MusopenKickstarterRecordings
- Шопен: https://archive.org/details/musopen-chopin

| Файл | Композитор | Произведение | Когда играет | Источник |
|---|---|---|---|---|
| borodin-steppes.ogg | Бородин | В Средней Азии | мир | MusopenKickstarterRecordings: In The Steppes of Central Asia.mp3 |
| grieg-morning.ogg | Григ | Пер Гюнт: Утро | мир | MusopenKickstarterRecordings: I. Morning.mp3 |
| smetana-vltava.ogg | Сметана | Влтава | мир | MusopenKickstarterRecordings: Vltava.mp3 |
| dvorak-american-1.ogg | Дворжак | Американский квартет, 1 часть | мир | MusopenKickstarterRecordings: Op. 96, American - I. Allegro |
| dvorak-american-2.ogg | Дворжак | Американский квартет, Lento | мир | MusopenKickstarterRecordings: American - II. Lento |
| borodin-nocturne.ogg | Бородин | Квартет № 2: Ноктюрн | мир | MusopenKickstarterRecordings: III. Nocturne Andante |
| mozart-figaro.ogg | Моцарт | Свадьба Фигаро: увертюра | мир | MusopenKickstarterRecordings: Marriage of Figaro.mp3 |
| mozart-magic-flute.ogg | Моцарт | Волшебная флейта: увертюра | мир | MusopenKickstarterRecordings: Magic Flute Overture.mp3 |
| mendelssohn-italian-2.ogg | Мендельсон | Итальянская симфония, Andante | мир | MusopenKickstarterRecordings: 'Italian' - II. |
| mendelssohn-hebrides.ogg | Мендельсон | Гебриды | мир | MusopenKickstarterRecordings: Fingal's Cave.mp3 |
| haydn-lark.ogg | Гайдн | Квартет «Жаворонок», 1 часть | мир | MusopenKickstarterRecordings: Lark - I. Allegro |
| suk-meditation.ogg | Сук | Размышление | мир | MusopenKickstarterRecordings: Meditation.mp3 |
| brahms-3-3.ogg | Брамс | Симфония № 3, Poco allegretto | мир | MusopenKickstarterRecordings: III. Poco allegretto.mp3 |
| bach-goldberg-aria.ogg | Бах | Гольдберг-вариации: Ария | мир | MusopenKickstarterRecordings: BWV 988 - Aria.mp3 |
| chopin-nocturne-9-2.ogg | Шопен | Ноктюрн ми-бемоль мажор, op. 9 № 2 | мир | musopen-chopin: Nocturne Op. 9 no. 2 in E flat major.mp3 |
| chopin-nocturne-32-2.ogg | Шопен | Ноктюрн ля-бемоль мажор, op. 32 № 2 | мир | musopen-chopin: Nocturne Op. 32 no. 2 in A flat major.mp3 |
| beethoven-egmont.ogg | Бетховен | Эгмонт: увертюра | война | MusopenKickstarterRecordings: Egmont Overture Op. 84.mp3 |
| beethoven-coriolan.ogg | Бетховен | Кориолан: увертюра | война | MusopenKickstarterRecordings: Coriolan Overture.mp3 |
| beethoven-eroica-1.ogg | Бетховен | Героическая симфония, 1 часть | война | MusopenKickstarterRecordings: Eroica, Op. 55 - I. Allegro |
| beethoven-eroica-2.ogg | Бетховен | Героическая симфония: Траурный марш | война | MusopenKickstarterRecordings: II. Marcia funebre |
| grieg-mountain-king.ogg | Григ | В пещере горного короля | война | MusopenKickstarterRecordings: Hall Of The Mountain King.mp3 |
| brahms-tragic.ogg | Брамс | Трагическая увертюра | война | MusopenKickstarterRecordings: Tragic Overture.mp3 |
| brahms-4-4.ogg | Брамс | Симфония № 4, финал | война | MusopenKickstarterRecordings: IV. Allegro Energico |
| tchaikovsky-6-3.ogg | Чайковский | Патетическая симфония, 3 часть | война | MusopenKickstarterRecordings: III. Allegro molto vivace |
| mozart-40-1.ogg | Моцарт | Симфония № 40, 1 часть | война | MusopenKickstarterRecordings: 1st Mov Molto allegro.mp3 |
| rimsky-easter.ogg | Римский-Корсаков | Светлый праздник | война | MusopenKickstarterRecordings: Russian Easter Festival Overture |
| chopin-polonaise-53.ogg | Шопен | Героический полонез, op. 53 | война | musopen-chopin: PolonaiseOp.53InAFlatMajorheroic.mp3 |

## Свой рок
Рока в репозитории нет. Всё, что игрок сам положил в `music/` сверх списка `tracks.json`, игра считает роком и играет по умолчанию. Это чужие коммерческие песни, поэтому они закрыты в `.gitignore`: не добавляйте их в git, репозиторий открытый и сам выкладывается на сайт.

## Главная тема
В главном меню играет главная тема сериала «Наследники» (Николас Брителл, `music/succession-main-title.mp3`), а с началом партии она плавно уходит, и дальше играют классика и рок (по выбору в настройках). Это не CC0, а запись под авторским правом (HBO). Файл лежит в репозитории по решению команды, риск жалобы правообладателя мы приняли сами. Если трек придётся убрать, без него меню просто играет классику.

## Звуковые эффекты
Чужих файлов нет: все эффекты синтезируются кодом игры в `src/ui/audio.js`.
