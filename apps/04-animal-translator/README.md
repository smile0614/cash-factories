# 🐾 Переводчик животных

Прототип, который предлагает трактовку сигналов **кошки, собаки, лошади и курицы** на человеческом языке и опирается только на проверяемые научные источники. Для каждого ответа видно: какой сигнал и контекст распознаны, какое правило сработало, из чего сложилась уверенность, какие есть альтернативы и какие статьи (с DOI и ограничениями) стоят за трактовкой. Если данных нет, приложение говорит «недостаточно данных» и показывает, что известно о виде, вместо того чтобы угадывать.

Стек: Node.js ≥ 22.5 без зависимостей (общий сервер `server/index.js`), встроенный `node:sqlite`, фронтенд на чистом JS-модулях и CSS без сборки и без внешних библиотек и шрифтов.

## Запуск

```bash
npm start                    # из корня репозитория; или: PORT=3104 node server/index.js
# открыть http://localhost:3000/04-animal-translator/
```

Ключи API не нужны. Сеть нужна только для одного действия: добавления нового источника по DOI (живой запрос в Crossref). Остальное работает офлайн.

Тесты и проверка источников:

```bash
node --test "apps/04-animal-translator/tests/*.test.js"      # 30 тестов, без сети
node apps/04-animal-translator/scripts/verify-sources.js      # сверка всех DOI с Crossref (нужна сеть)
```

## Пошаговая проверка

Повторяет раздел «Как проверить» из задания.

1. **Выбрать животное и ввести сигнал.** На вкладке «Расшифровка» выберите «Кошка». Введите в поле описания: `Медленно моргает, когда я её глажу`. Пока вы печатаете, распознанные слова подсвечиваются: «медленно … моргает» как признак, «глажу» как контекст «Поглаживание». Нажмите «Расшифровать сигнал» (или Ctrl+Enter).
2. **Проверить трактовку, альтернативы и источник.** Результат «Дружелюбный, спокойный контакт» с уверенностью около 61% и уровнем «умеренные данные» (потолок 70%). Раскрыт блок «Почему такой ответ»: там видно каждое слагаемое формулы. Ниже идут блоки «Введённый сигнал», «Контекст», «Сравнение трактовок» и «Найденные источники» (Humphrey et al., 2020, *Scientific Reports*, DOI, что подтверждает, ограничения). Альтернативы удобнее смотреть на примере «мурлычет у миски» (`Мурлычет и мяукает у миски утром`): четыре трактовки с полосами уверенности для сравнения.
3. **Случай с недостатком данных.** Выберите «Собака» и введите `Собака мурлычет на диване`, либо нажмите пример «„собака мурлычет“ (нет данных)». Ответ: штамп «Недостаточно данных», сообщение «„Мурлыканье“ описано в базе только для кошки» и список того, что известно о сигналах собаки. Другие варианты: только контекст без сигнала, текст без знакомых слов, слишком слабое совпадение (ниже порога 30%). Если при уже показанном результате переключить вид, тот же текст разберётся заново по словарю и правилам нового вида.
4. **Изменение адаптации.** Вернитесь к кошке и медленному морганию и нажмите «👍 Подходит». Под кнопкой появится «вес правила 1.00 → 1.04; поправка для „Поглаживание“ ±0.00 → +0.03; уверенность 61% → 65% (потолок 70% не меняется)», и результат пересчитается. На вкладке «Адаптация» (на ней теперь бейдж с числом изменённых правил) видны собранные сигналы, параметры «сейчас / по умолчанию», журнал «что изменило поведение» с причиной и значениями до и после. Если нажать «Подходит» ещё несколько раз, уверенность упрётся в потолок 70%, а вес — в 1.20. Там же можно добавить источник: правило «Приветствие и намерение мирно подойти» (кошка), DOI `10.1016/j.cub.2019.08.036`. DOI проверяется в Crossref, источник сохраняется с пометкой «добавлено пользователем», поддержка правила растёт на 5%. Источник о другом виде (например, DOI собачьей статьи `10.1016/j.cub.2007.02.008` для правила кошки) сохраняется, но правило не усиливает.
5. **Сброс.** «Сбросить адаптацию» → подтверждение. Все веса, поправки и пользовательские источники вернутся к исходным, отзывы уйдут в архив, а в журнале появится запись о сбросе. «Полный сброс с историей» очищает ещё и отзывы, журнал и историю запросов.

Кроме того, на вкладке «База знаний и источники» есть все правила каждого вида (признаки, множители контекста, потолок, текущая адаптация), словарь признаков и все источники с отметкой проверки Crossref.

Готовые примеры есть под полем ввода у каждого вида, включая один пример без данных:

| Вид | Ввод | Ожидаемый результат |
|---|---|---|
| Собака | `Во время игры делает поклон, рычит и виляет хвостом` | «Приглашение к игре» (сильные данные, 85%), альтернатива «Игровое рычание» |
| Собака | `Пришёл домой, отругал — у неё виноватый вид, хвост поджат, отводит взгляд` | «„Виноватый вид“ — реакция на ваш тон» (Horowitz, 2009) |
| Лошадь | `Уши прижаты назад, пытается укусить другую лошадь у кормушки` | «Угроза: „отойди“» |
| Лошадь | `После операции: уши напряжены, прищур, ноздри напряжены` | «Возможная боль — нужна оценка ветеринара» (шкала гримас) |
| Курица | `Петух протяжно закричал, когда пролетел ястреб; куры присели и смотрят вверх` | «Тревога: хищник в воздухе» (сильные данные) |
| Лошадь | `Лошадь виляет хвостом` | недостаточно данных: «виляние» описано только для собаки |

## Данные и источники

Хранилище знаний состоит из пяти человекочитаемых JSON-файлов в `data/`. При первом запуске (и при каждом изменении JSON) они импортируются в SQLite:

| Файл | Что внутри |
|---|---|
| `data/species.json` | 4 вида: название, латынь, группы признаков, допустимые контексты |
| `data/vocabulary.json` | 68 признаков: группа, виды, для которых признак описан, русские ключевые слова для разбора текста, импликации |
| `data/contexts.json` | 15 контекстов с ключевыми словами |
| `data/rules.json` | 45 правил трактовки (кошка 11, собака 15, лошадь 10, курица 9) |
| `data/sources.json` | 55 рецензируемых публикаций: DOI, метаданные из Crossref, своё резюме «что показано», ограничения |
| `data/sources-verification.json` | отчёт последней сверки с Crossref (его показывает интерфейс) |

**Как отбирались и проверялись источники.** Брались только рецензируемые статьи, в которых я уверен. Каждый DOI сверен с Crossref, и в `sources.json` записаны название, авторы, год и журнал именно в том виде, в каком их возвращает Crossref (`verify-sources.js --fill`). При первой проверке два DOI (Marler et al., 1986, I и II) и ещё два кандидата (Gyger et al., 1987; Wilson & Evans, 2008) не совпали с ожидаемыми. Их правильные DOI нашлись поиском по библиографии в Crossref и тоже прошли сверку. Резюме и ограничения написаны своими словами, без длинных цитат. Если в каком-то числе (размер выборки) я не уверен, оно дано качественно («порядка двух десятков»).

**Как правила связаны с источниками.** У каждого правила есть ссылки на источники. Для каждой ссылки записано, *какое именно утверждение* правила подтверждает источник (`claim`), а у самого источника указано, что в нём показано (`summary`) и каковы ограничения (`limitations`: выборка, лабораторные условия, перенос с одного контекста на другой). Уровень доказательности правила (сильные / умеренные / слабые данные) назначен вручную:
- **сильные** — несколько согласующихся исследований или валидированная шкала (шкалы гримас боли, тревожные сигналы кур, игровой поклон);
- **умеренные** — хотя бы одно контролируемое исследование или согласующиеся наблюдения;
- **слабые** — одно небольшое исследование, обзор или противоречивые результаты (например, асимметрия виляния хвостом: лабораторные данные Quaranta 2007 и Siniscalchi 2013 и не вполне согласующийся полевой эксперимент Artelle 2011).

Ключевые и подкрепляющие признаки правила — это моё моделирование выводов статей: какой сигнал считать главным, а какие сопутствующие делают трактовку правдоподобнее. В интерфейсе это видно (в таблице «Почему» перечислено, какие признаки нашлись, а каких нет).

### Правила

<details><summary>Все 45 правил</summary>

| Вид | Правило | Трактовка | Доказательность | Источников |
|---|---|---|---|---|
| Кошка | `cat.slow_blink` | Дружелюбный, спокойный контакт | умеренные | 1 |
| Кошка | `cat.tail_up` | Приветствие и намерение мирно подойти | умеренные | 1 |
| Кошка | `cat.meow_request` | Обращение к человеку: просьба внимания или ресурса | умеренные | 2 |
| Кошка | `cat.solicit_purr` | Настойчивая просьба (чаще всего — еды) | слабые | 1 |
| Кошка | `cat.purr_content` | Спокойный, дружелюбный контакт | слабые | 1 |
| Кошка | `cat.purr_distress` | Мурлыканье на фоне стресса или нездоровья | слабые | 2 |
| Кошка | `cat.defensive` | Защитная угроза: страх, «не подходи» | умеренные | 3 |
| Кошка | `cat.petting_irritation` | Раздражение: поглаживание пора прекратить | умеренные | 1 |
| Кошка | `cat.pain` | Возможные признаки боли — покажите ветеринару | сильные | 2 |
| Кошка | `cat.owner_voice` | Узнаёт ваш голос — отвечает ушами и головой | слабые | 1 |
| Кошка | `cat.trill` | Дружелюбное приветствие, приглашение к контакту | слабые | 1 |
| Собака | `dog.wag_right` | Позитивный интерес, готовность приблизиться | слабые | 3 |
| Собака | `dog.wag_left` | Настороженность, склонность отстраниться | слабые | 3 |
| Собака | `dog.wag_arousal` | Возбуждение и готовность к взаимодействию | умеренные | 2 |
| Собака | `dog.play_bow` | Приглашение к игре: «дальше — понарошку» | сильные | 3 |
| Собака | `dog.growl_resource` | Охрана ресурса: «это моё» | умеренные | 1 |
| Собака | `dog.growl_play` | Игровое рычание — часть игры | умеренные | 1 |
| Собака | `dog.growl_threat` | Предупреждение: угроза приближающемуся | умеренные | 2 |
| Собака | `dog.bark_disturbance` | Тревога и охрана: «здесь кто-то чужой!» | умеренные | 2 |
| Собака | `dog.bark_isolation` | Зов в одиночестве | умеренные | 3 |
| Собака | `dog.bark_play` | Игровой лай, возбуждение в игре | слабые | 2 |
| Собака | `dog.separation` | Тревога разлуки | умеренные | 1 |
| Собака | `dog.appeasement` | Дискомфорт и попытка снизить напряжение | умеренные | 3 |
| Собака | `dog.fear_low_posture` | Страх или сильный стресс | умеренные | 1 |
| Собака | `dog.guilty_look` | «Виноватый вид» — реакция на ваш тон, а не признание вины | умеренные | 1 |
| Собака | `dog.brow_raise` | Мимика, обращённая к вашему вниманию («щенячьи глаза») | умеренные | 1 |
| Лошадь | `horse.attention` | Внимание сосредоточено на объекте | умеренные | 1 |
| Лошадь | `horse.threat` | Угроза: «отойди» (часто — конкуренция) | умеренные | 1 |
| Лошадь | `horse.separation_call` | Контактный зов: ищет сородичей | умеренные | 2 |
| Лошадь | `horse.recognition` | Узнаёт знакомую лошадь по голосу | слабые | 1 |
| Лошадь | `horse.snort_positive` | Комфорт, спокойное положительное состояние | умеренные | 1 |
| Лошадь | `horse.pain` | Возможная боль — нужна оценка ветеринара | сильные | 3 |
| Лошадь | `horse.withdrawn` | Отстранённость — возможное неблагополучие | слабые | 1 |
| Лошадь | `horse.grooming_pleasure` | Удовольствие от почёсывания | слабые | 2 |
| Лошадь | `horse.eyelid_stress` | Кратковременный стресс | слабые | 1 |
| Лошадь | `horse.human_anger` | Воспринимает сердитое лицо человека как угрозу | слабые | 1 |
| Курица | `chicken.aerial_alarm` | Тревога: хищник в воздухе | сильные | 5 |
| Курица | `chicken.ground_alarm` | Тревога: наземный хищник | сильные | 3 |
| Курица | `chicken.food_call` | Пищевой зов: «здесь вкусная еда!» | сильные | 3 |
| Курица | `chicken.gakel_frustration` | Фрустрация: желаемое недоступно | умеренные | 3 |
| Курица | `chicken.pacing_frustration` | Заблокированная мотивация, фрустрация | умеренные | 2 |
| Курица | `chicken.dustbathing` | Уход за оперением — нормальное и важное поведение | умеренные | 1 |
| Курица | `chicken.maternal_alert` | Наседка встревожена дискомфортом цыплят | умеренные | 1 |
| Курица | `chicken.aerial_response` | Реакция на воздушную угрозу | умеренные | 2 |
| Курица | `chicken.ground_response` | Реакция на наземную угрозу | умеренные | 1 |

</details>

### Источники по видам

Для каждого источника в `data/sources.json` и в интерфейсе (вкладка «База знаний» → «Источники») есть резюме и ограничения. Ниже — полный список с DOI и правилами, которые на него опираются.

#### 🐈 Кошка (*Felis catus*) — 12 источников, 11 правил

- Humphrey, Proops, Forman и др. (2020). The role of cat eye narrowing movements in cat–human communication. *Scientific Reports* 10(1): 16503. [doi:10.1038/s41598-020-73426-0](https://doi.org/10.1038/s41598-020-73426-0) — эксперимент; правила: `slow_blink`
- Cafazzo, Natoli (2009). The social function of tail up in the domestic cat (Felis silvestris catus). *Behavioural Processes* 80(1): 60-66. [doi:10.1016/j.beproc.2008.09.008](https://doi.org/10.1016/j.beproc.2008.09.008) — полевое наблюдение; правила: `tail_up`
- Nicastro (2004). Perceptual and Acoustic Evidence for Species-Level Differences in Meow Vocalizations by Domestic Cats (Felis catus} and African Wild Cats (Felis silvestris lybica).. *Journal of Comparative Psychology* 118(3): 287-296. [doi:10.1037/0735-7036.118.3.287](https://doi.org/10.1037/0735-7036.118.3.287) — акустический анализ и оценки слушателей; правила: `meow_request`
- Nicastro, Owren (2003). Classification of domestic cat (Felis catus) vocalizations by naive and experienced human listeners.. *Journal of Comparative Psychology* 117(1): 44-52. [doi:10.1037/0735-7036.117.1.44](https://doi.org/10.1037/0735-7036.117.1.44) — оценки слушателей; правила: `meow_request`
- McComb, Taylor, Wilson и др. (2009). The cry embedded within the purr. *Current Biology* 19(13): R507-R508. [doi:10.1016/j.cub.2009.05.033](https://doi.org/10.1016/j.cub.2009.05.033) — акустический анализ и оценки слушателей; правила: `solicit_purr`
- Tavernier, Ahmed, Houpt и др. (2020). Feline vocal communication. *Journal of Veterinary Science* 21(1): e18. [doi:10.4142/jvs.2020.21.e18](https://doi.org/10.4142/jvs.2020.21.e18) — обзор; правила: `purr_content`, `purr_distress`, `defensive`, `trill`
- Bennett, Gourkow, Mills (2017). Facial correlates of emotional behaviour in the domestic cat (Felis catus). *Behavioural Processes* 141: 342-350. [doi:10.1016/j.beproc.2017.03.011](https://doi.org/10.1016/j.beproc.2017.03.011) — наблюдение в приюте; правила: `defensive`
- Evangelista, Watanabe, Leung и др. (2019). Facial expressions of pain in cats: the development and validation of a Feline Grimace Scale. *Scientific Reports* 9(1): 19128. [doi:10.1038/s41598-019-55693-8](https://doi.org/10.1038/s41598-019-55693-8) — валидированная шкала; правила: `purr_distress`, `pain`
- Finka, Luna, Brondani и др. (2019). Geometric morphometrics for the study of facial expressions in non-human animals, using the domestic cat as an exemplar. *Scientific Reports* 9(1): 9883. [doi:10.1038/s41598-019-46330-5](https://doi.org/10.1038/s41598-019-46330-5) — методическая работа; правила: `pain`
- Ellis, Thompson, Guijarro и др. (2015). The influence of body region, handler familiarity and order of region handled on the domestic cat's response to being stroked. *Applied Animal Behaviour Science* 173: 60-67. [doi:10.1016/j.applanim.2014.11.002](https://doi.org/10.1016/j.applanim.2014.11.002) — эксперимент; правила: `petting_irritation`
- Saito, Shinozuka (2013). Vocal recognition of owners by domestic cats (Felis catus). *Animal Cognition* 16(4): 685-690. [doi:10.1007/s10071-013-0620-4](https://doi.org/10.1007/s10071-013-0620-4) — эксперимент; правила: `owner_voice`
- Dawson, Cheal, Niel и др. (2019). Humans can identify cats’ affective states from subtle facial expressions. *Animal Welfare* 28(4): 519-531. [doi:10.7120/09627286.28.4.519](https://doi.org/10.7120/09627286.28.4.519) — онлайн-исследование; правила: `defensive`

#### 🐕 Собака (*Canis familiaris*) — 16 источников, 15 правил

- Quaranta, Siniscalchi, Vallortigara (2007). Asymmetric tail-wagging responses by dogs to different emotive stimuli. *Current Biology* 17(6): R199-R201. [doi:10.1016/j.cub.2007.02.008](https://doi.org/10.1016/j.cub.2007.02.008) — эксперимент; правила: `wag_right`, `wag_left`, `wag_arousal`
- Siniscalchi, Lusito, Vallortigara и др. (2013). Seeing Left- or Right-Asymmetric Tail Wagging Produces Different Emotional Responses in Dogs. *Current Biology* 23(22): 2279-2282. [doi:10.1016/j.cub.2013.09.027](https://doi.org/10.1016/j.cub.2013.09.027) — эксперимент; правила: `wag_right`, `wag_left`
- Artelle, Dumoulin, Reimchen (2011). Behavioural responses of dogs to asymmetrical tail wagging of a robotic dog replica. *Laterality: Asymmetries of Body, Brain and Cognition* 16(2): 129-135. [doi:10.1080/13576500903386700](https://doi.org/10.1080/13576500903386700) — полевой эксперимент; правила: `wag_right`, `wag_left`
- Bekoff (1995). Play Signals as Punctuation: the Structure of Social Play in Canids. *Behaviour* 132(5-6): 419-429. [doi:10.1163/156853995X00649](https://doi.org/10.1163/156853995X00649) — анализ видеозаписей; правила: `play_bow`
- Byosiere, Espinosa, Smuts (2016). Investigating the function of play bows in adult pet dogs (Canis lupus familiaris). *Behavioural Processes* 125: 106-113. [doi:10.1016/j.beproc.2016.02.007](https://doi.org/10.1016/j.beproc.2016.02.007) — анализ видеозаписей; правила: `play_bow`
- Rooney, Bradshaw, Robinson (2001). Do dogs respond to play signals given by humans?. *Animal Behaviour* 61(4): 715-722. [doi:10.1006/anbe.2000.1661](https://doi.org/10.1006/anbe.2000.1661) — эксперимент; правила: `play_bow`
- Faragó, Pongrácz, Range и др. (2010). ‘The bone is mine’: affective and referential aspects of dog growls. *Animal Behaviour* 79(4): 917-925. [doi:10.1016/j.anbehav.2010.01.005](https://doi.org/10.1016/j.anbehav.2010.01.005) — эксперимент с воспроизведением; правила: `growl_resource`, `growl_play`, `growl_threat`
- Pongrácz, Molnár, Miklósi и др. (2005). Human Listeners Are Able to Classify Dog (Canis familiaris) Barks Recorded in Different Situations.. *Journal of Comparative Psychology* 119(2): 136-144. [doi:10.1037/0735-7036.119.2.136](https://doi.org/10.1037/0735-7036.119.2.136) — оценки слушателей; правила: `bark_disturbance`, `bark_isolation`, `bark_play`
- Yin, McCowan (2004). Barking in domestic dogs: context specificity and individual identification. *Animal Behaviour* 68(2): 343-355. [doi:10.1016/j.anbehav.2003.07.016](https://doi.org/10.1016/j.anbehav.2003.07.016) — акустический анализ; правила: `bark_disturbance`, `bark_isolation`, `bark_play`
- Beerda, Schilder, van Hooff и др. (1998). Behavioural, saliva cortisol and heart rate responses to different types of stimuli in dogs. *Applied Animal Behaviour Science* 58(3-4): 365-381. [doi:10.1016/S0168-1591(97)00145-7](https://doi.org/10.1016/S0168-1591(97)00145-7) — эксперимент; правила: `appeasement`, `fear_low_posture`
- Firnkes, Bartels, Bidoli и др. (2017). Appeasement signals used by dogs during dog–human communication. *Journal of Veterinary Behavior* 19: 35-44. [doi:10.1016/j.jveb.2016.12.012](https://doi.org/10.1016/j.jveb.2016.12.012) — эксперимент; правила: `appeasement`
- Mariti, Falaschi, Zilocchi и др. (2017). Analysis of the intraspecific visual communication in the domestic dog (Canis familiaris): A pilot study on the case of calming signals. *Journal of Veterinary Behavior* 18: 49-55. [doi:10.1016/j.jveb.2016.12.009](https://doi.org/10.1016/j.jveb.2016.12.009) — пилотное наблюдение; правила: `appeasement`
- Kaminski, Hynds, Morris и др. (2017). Human attention affects facial expressions in domestic dogs. *Scientific Reports* 7(1): 12914. [doi:10.1038/s41598-017-12781-x](https://doi.org/10.1038/s41598-017-12781-x) — эксперимент; правила: `brow_raise`
- Horowitz (2009). Disambiguating the “guilty look”: Salient prompts to a familiar dog behaviour. *Behavioural Processes* 81(3): 447-452. [doi:10.1016/j.beproc.2009.03.014](https://doi.org/10.1016/j.beproc.2009.03.014) — эксперимент; правила: `guilty_look`
- Lund, Jørgensen (1999). Behaviour patterns and time course of activity in dogs with separation problems. *Applied Animal Behaviour Science* 63(3): 219-236. [doi:10.1016/S0168-1591(99)00011-8](https://doi.org/10.1016/S0168-1591(99)00011-8) — видеонаблюдение; правила: `bark_isolation`, `separation`
- Owczarczak-Garstecka, Watkins, Christley и др. (2018). Online videos indicate human and dog behaviour preceding dog bites and the context in which bites occur. *Scientific Reports* 8(1): 7147. [doi:10.1038/s41598-018-25671-7](https://doi.org/10.1038/s41598-018-25671-7) — анализ видео; правила: `wag_arousal`, `growl_threat`

#### 🐎 Лошадь (*Equus caballus*) — 12 источников, 10 правил

- Wathan, McComb (2014). The eyes and ears are visual indicators of attention in domestic horses. *Current Biology* 24(15): R677-R679. [doi:10.1016/j.cub.2014.06.023](https://doi.org/10.1016/j.cub.2014.06.023) — эксперимент; правила: `attention`
- Wathan, Burrows, Waller и др. (2015). EquiFACS: The Equine Facial Action Coding System. *PLOS ONE* 10(8): e0131738. [doi:10.1371/journal.pone.0131738](https://doi.org/10.1371/journal.pone.0131738) — методическая система кодирования; правила: `pain`, `grooming_pleasure`
- Briefer, Maigrot, Mandel и др. (2015). Segregation of information about emotional arousal and valence in horse whinnies. *Scientific Reports* 5(1): 9989. [doi:10.1038/srep09989](https://doi.org/10.1038/srep09989) — акустический анализ; правила: `separation_call`
- Dalla Costa, Minero, Lebelt и др. (2014). Development of the Horse Grimace Scale (HGS) as a Pain Assessment Tool in Horses Undergoing Routine Castration. *PLoS ONE* 9(3): e92281. [doi:10.1371/journal.pone.0092281](https://doi.org/10.1371/journal.pone.0092281) — валидированная шкала; правила: `pain`
- Gleerup, Forkman, Lindegaard и др. (2015). An equine pain face. *Veterinary Anaesthesia and Analgesia* 42(1): 103-114. [doi:10.1111/vaa.12212](https://doi.org/10.1111/vaa.12212) — эксперимент; правила: `pain`
- Smith, Proops, Grounds и др. (2016). Functionally relevant responses to human facial expressions of emotion in the domestic horse ( Equus caballus ). *Biology Letters* 12(2): 20150907. [doi:10.1098/rsbl.2015.0907](https://doi.org/10.1098/rsbl.2015.0907) — эксперимент; правила: `human_anger`
- Stomp, Leroux, Cellier и др. (2018). An unexpected acoustic indicator of positive emotions in horses. *PLOS ONE* 13(7): e0197898. [doi:10.1371/journal.pone.0197898](https://doi.org/10.1371/journal.pone.0197898) — наблюдение; правила: `snort_positive`
- Fureix, Jego, Henry и др. (2012). Towards an Ethological Animal Model of Depression? A Study on Horses. *PLoS ONE* 7(6): e39280. [doi:10.1371/journal.pone.0039280](https://doi.org/10.1371/journal.pone.0039280) — наблюдение; правила: `withdrawn`
- McDonnell, Haviland (1995). Agonistic ethogram of the equid bachelor band. *Applied Animal Behaviour Science* 43(3): 147-188. [doi:10.1016/0168-1591(94)00550-X](https://doi.org/10.1016/0168-1591(94)00550-X) — этограмма; правила: `threat`
- Lansade, Nowak, Lainé и др. (2018). Facial expression and oxytocin as possible markers of positive emotions in horses. *Scientific Reports* 8(1): 14680. [doi:10.1038/s41598-018-32993-z](https://doi.org/10.1038/s41598-018-32993-z) — эксперимент; правила: `grooming_pleasure`
- Merkies, Ready, Farkas и др. (2019). Eye Blink Rates and Eyelid Twitches as a Non-Invasive Measure of Stress in the Domestic Horse. *Animals* 9(8): 562. [doi:10.3390/ani9080562](https://doi.org/10.3390/ani9080562) — эксперимент; правила: `eyelid_stress`
- Proops, McComb, Reby (2009). Cross-modal individual recognition in domestic horses ( Equus caballus ). *Proceedings of the National Academy of Sciences* 106(3): 947-951. [doi:10.1073/pnas.0809127105](https://doi.org/10.1073/pnas.0809127105) — эксперимент; правила: `separation_call`, `recognition`

#### 🐓 Курица (*Gallus gallus domesticus*) — 15 источников, 9 правил

- Evans, Evans, Marler (1993). On the meaning of alarm calls: functional reference in an avian vocal system. *Animal Behaviour* 46(1): 23-38. [doi:10.1006/anbe.1993.1158](https://doi.org/10.1006/anbe.1993.1158) — эксперимент с воспроизведением; правила: `aerial_alarm`, `ground_alarm`, `aerial_response`, `ground_response`
- Evans, Macedonia, Marler (1993). Effects of apparent size and speed on the response of chickens, Gallus gallus, to computer-generated simulations of aerial predators. *Animal Behaviour* 46(1): 1-11. [doi:10.1006/anbe.1993.1156](https://doi.org/10.1006/anbe.1993.1156) — эксперимент; правила: `aerial_alarm`, `aerial_response`
- Evans, Evans (1999). Chicken food calls are functionally referential. *Animal Behaviour* 58(2): 307-319. [doi:10.1006/anbe.1999.1143](https://doi.org/10.1006/anbe.1999.1143) — эксперимент с воспроизведением; правила: `food_call`
- Marler, Dufty, Pickert (1986). Vocal communication in the domestic chicken: I. Does a sender communicate information about the quality of a food referent to a receiver?. *Animal Behaviour* 34: 188-193. [doi:10.1016/0003-3472(86)90022-9](https://doi.org/10.1016/0003-3472(86)90022-9) — эксперимент; правила: `food_call`
- Marler, Dufty, Pickert (1986). Vocal communication in the domestic chicken: II. Is a sender sensitive to the presence and nature of a receiver?. *Animal Behaviour* 34: 194-198. [doi:10.1016/0003-3472(86)90023-0](https://doi.org/10.1016/0003-3472(86)90023-0) — эксперимент; правила: `food_call`
- Marler, Pickert, Gyger (1987). Semantics of an Avian Alarm Call System: the Male Domestic Fowl, Gallus Domesticus. *Behaviour* 102(1-2): 15-39. [doi:10.1163/156853986x00027](https://doi.org/10.1163/156853986x00027) — наблюдения и эксперименты; правила: `aerial_alarm`, `ground_alarm`
- Karakashian, Gyger, Marler (1988). Audience effects on alarm calling in chickens (Gallus gallus).. *Journal of Comparative Psychology* 102(2): 129-135. [doi:10.1037/0735-7036.102.2.129](https://doi.org/10.1037/0735-7036.102.2.129) — эксперимент; правила: `aerial_alarm`
- Wilson, Evans (2008). Mating success increases alarm-calling effort in male fowl, Gallus gallus. *Animal Behaviour* 76(6): 2029-2035. [doi:10.1016/j.anbehav.2008.08.021](https://doi.org/10.1016/j.anbehav.2008.08.021) — эксперимент; правила: `aerial_alarm`
- Zimmerman, Koene, van Hooff (2000). The vocal expression of feeding motivation and frustration in the domestic laying hen, Gallus gallus domesticus. *Applied Animal Behaviour Science* 69(4): 265-273. [doi:10.1016/S0168-1591(00)00136-2](https://doi.org/10.1016/S0168-1591(00)00136-2) — эксперимент; правила: `gakel_frustration`
- Zimmerman, Koene (1998). The effect of frustrative nonreward on vocalisations and behaviour in the laying hen, Gallus gallus domesticus. *Behavioural Processes* 44(1): 73-79. [doi:10.1016/S0376-6357(98)00035-7](https://doi.org/10.1016/S0376-6357(98)00035-7) — эксперимент; правила: `gakel_frustration`, `pacing_frustration`
- McGrath, Dunlop, Dwyer и др. (2017). Hens vary their vocal repertoire and structure when anticipating different types of reward. *Animal Behaviour* 130: 79-96. [doi:10.1016/j.anbehav.2017.05.025](https://doi.org/10.1016/j.anbehav.2017.05.025) — эксперимент; правила: `gakel_frustration`
- Edgar, Lowe, Paul и др. (2011). Avian maternal response to chick distress. *Proceedings of the Royal Society B: Biological Sciences* 278(1721): 3129-3134. [doi:10.1098/rspb.2010.2701](https://doi.org/10.1098/rspb.2010.2701) — эксперимент; правила: `maternal_alert`
- Collias (1987). The Vocal Repertoire of the Red Junglefowl: A Spectrographic Classification and the Code of Communication. *The Condor* 89(3): 510. [doi:10.2307/1368641](https://doi.org/10.2307/1368641) — описательная работа; правила: `ground_alarm`
- Duncan, Wood-Gush (1972). Thwarting of feeding behaviour in the domestic fowl. *Animal Behaviour* 20(3): 444-451. [doi:10.1016/S0003-3472(72)80007-1](https://doi.org/10.1016/S0003-3472(72)80007-1) — эксперимент; правила: `pacing_frustration`
- Olsson, Keeling (2005). Why in earth? Dustbathing behaviour in jungle and domestic fowl reviewed from a Tinbergian and animal welfare perspective. *Applied Animal Behaviour Science* 93(3-4): 259-282. [doi:10.1016/j.applanim.2004.11.018](https://doi.org/10.1016/j.applanim.2004.11.018) — обзор; правила: `dustbathing`

### Результат `scripts/verify-sources.js`

Скрипт заново запрашивает каждый DOI в Crossref и сравнивает название, год, наличие первого автора среди авторов Crossref и журнал. Код выхода 1 при любом расхождении.

```
✓ humphrey2020         2020 Humphrey           The role of cat eye narrowing movements in cat–human communication
✓ cafazzo2009          2009 Cafazzo            The social function of tail up in the domestic cat (Felis silvestris c
✓ nicastro2004         2004 Nicastro           Perceptual and Acoustic Evidence for Species-Level Differences in Meow
✓ nicastro_owren2003   2003 Nicastro           Classification of domestic cat (Felis catus) vocalizations by naive an
✓ mccomb2009           2009 McComb             The cry embedded within the purr
…
✓ duncan1972           1972 Duncan             Thwarting of feeding behaviour in the domestic fowl
✓ olsson2005           2005 Olsson             Why in earth? Dustbathing behaviour in jungle and domestic fowl review

Итого: 55/55 источников подтверждены Crossref.
```

<details><summary>Полный вывод</summary>

```
✓ humphrey2020         2020 Humphrey           The role of cat eye narrowing movements in cat–human communication
✓ cafazzo2009          2009 Cafazzo            The social function of tail up in the domestic cat (Felis silvestris c
✓ nicastro2004         2004 Nicastro           Perceptual and Acoustic Evidence for Species-Level Differences in Meow
✓ nicastro_owren2003   2003 Nicastro           Classification of domestic cat (Felis catus) vocalizations by naive an
✓ mccomb2009           2009 McComb             The cry embedded within the purr
✓ tavernier2020        2020 Tavernier          Feline vocal communication
✓ bennett2017          2017 Bennett            Facial correlates of emotional behaviour in the domestic cat (Felis ca
✓ evangelista2019      2019 Evangelista        Facial expressions of pain in cats: the development and validation of 
✓ finka2019            2019 Finka              Geometric morphometrics for the study of facial expressions in non-hum
✓ ellis2015            2015 Ellis              The influence of body region, handler familiarity and order of region 
✓ saito2013            2013 Saito              Vocal recognition of owners by domestic cats (Felis catus)
✓ dawson2019           2019 Dawson             Humans can identify cats’ affective states from subtle facial expressi
✓ quaranta2007         2007 Quaranta           Asymmetric tail-wagging responses by dogs to different emotive stimuli
✓ siniscalchi2013      2013 Siniscalchi        Seeing Left- or Right-Asymmetric Tail Wagging Produces Different Emoti
✓ artelle2011          2011 Artelle            Behavioural responses of dogs to asymmetrical tail wagging of a roboti
✓ bekoff1995           1995 Bekoff             Play Signals as Punctuation: the Structure of Social Play in Canids
✓ byosiere2016         2016 Byosiere           Investigating the function of play bows in adult pet dogs (Canis lupus
✓ rooney2001           2001 Rooney             Do dogs respond to play signals given by humans?
✓ farago2010           2010 Faragó             ‘The bone is mine’: affective and referential aspects of dog growls
✓ pongracz2005         2005 Pongrácz           Human Listeners Are Able to Classify Dog (Canis familiaris) Barks Reco
✓ yin2004              2004 Yin                Barking in domestic dogs: context specificity and individual identific
✓ beerda1998           1998 Beerda             Behavioural, saliva cortisol and heart rate responses to different typ
✓ firnkes2017          2017 Firnkes            Appeasement signals used by dogs during dog–human communication
✓ mariti2017           2017 Mariti             Analysis of the intraspecific visual communication in the domestic dog
✓ kaminski2017         2017 Kaminski           Human attention affects facial expressions in domestic dogs
✓ horowitz2009         2009 Horowitz           Disambiguating the “guilty look”: Salient prompts to a familiar dog be
✓ lund1999             1999 Lund               Behaviour patterns and time course of activity in dogs with separation
✓ owczarczak2018       2018 Owczarczak-Garstecka Online videos indicate human and dog behaviour preceding dog bites and
✓ wathan_mccomb2014    2014 Wathan             The eyes and ears are visual indicators of attention in domestic horse
✓ wathan2015           2015 Wathan             EquiFACS: The Equine Facial Action Coding System
✓ briefer2015          2015 Briefer            Segregation of information about emotional arousal and valence in hors
✓ dallacosta2014       2014 Dalla Costa        Development of the Horse Grimace Scale (HGS) as a Pain Assessment Tool
✓ gleerup2015          2015 Gleerup            An equine pain face
✓ smith2016            2016 Smith              Functionally relevant responses to human facial expressions of emotion
✓ stomp2018            2018 Stomp              An unexpected acoustic indicator of positive emotions in horses
✓ fureix2012           2012 Fureix             Towards an Ethological Animal Model of Depression? A Study on Horses
✓ mcdonnell1995        1995 McDonnell          Agonistic ethogram of the equid bachelor band
✓ lansade2018          2018 Lansade            Facial expression and oxytocin as possible markers of positive emotion
✓ merkies2019          2019 Merkies            Eye Blink Rates and Eyelid Twitches as a Non-Invasive Measure of Stres
✓ proops2009           2009 Proops             Cross-modal individual recognition in domestic horses ( Equus caballus
✓ evans1993a           1993 Evans              On the meaning of alarm calls: functional reference in an avian vocal 
✓ evans1993b           1993 Evans              Effects of apparent size and speed on the response of chickens, Gallus
✓ evans1999            1999 Evans              Chicken food calls are functionally referential
✓ marler1986a          1986 Marler             Vocal communication in the domestic chicken: I. Does a sender communic
✓ marler1986b          1986 Marler             Vocal communication in the domestic chicken: II. Is a sender sensitive
✓ gyger1987            1987 Marler             Semantics of an Avian Alarm Call System: the Male Domestic Fowl, Gallu
✓ karakashian1988      1988 Karakashian        Audience effects on alarm calling in chickens (Gallus gallus).
✓ wilson2008           2008 Wilson             Mating success increases alarm-calling effort in male fowl, Gallus gal
✓ zimmerman2000        2000 Zimmerman          The vocal expression of feeding motivation and frustration in the dome
✓ zimmerman1998        1998 Zimmerman          The effect of frustrative nonreward on vocalisations and behaviour in 
✓ mcgrath2017          2017 McGrath            Hens vary their vocal repertoire and structure when anticipating diffe
✓ edgar2011            2011 Edgar              Avian maternal response to chick distress
✓ collias1987          1987 Collias            The Vocal Repertoire of the Red Junglefowl: A Spectrographic Classific
✓ duncan1972           1972 Duncan             Thwarting of feeding behaviour in the domestic fowl
✓ olsson2005           2005 Olsson             Why in earth? Dustbathing behaviour in jungle and domestic fowl review

Итого: 55/55 источников подтверждены Crossref.
```

</details>

## Логика сопоставления

1. **Ввод.** Вид (обязателен), признаки из селекторов (звук, хвост или перья, уши, глаза и морда, поза), свободный текст и контексты (игра, кормление, незнакомец, ветеринар, одиночество…). Контексты у каждого вида свои: у курицы есть «хищник» и «гнездо», у собаки — «человек ругает» и «человек смотрит».
2. **Разбор текста** (`lib/parser.js`). Текст приводится к нижнему регистру, `ё → е`, режется на фразы по знакам препинания и союзам «и/а/но». Ключевые слова — регулярные выражения от начала слова. Составные ключи (`хвост&труб`) требуют, чтобы все части встретились в одной фразе не дальше 50 символов друг от друга. Отрицание прямо перед словом («не мурлычет») отменяет совпадение. Словарь общий для всех видов, поэтому признак другого вида распознаётся и помечается как «чужой». Если одна и та же фраза есть в словаре у двух видов («замер» у собаки и у курицы), чужой вариант отбрасывается. Если часть тела упомянута, а признак не распознан («хвост как-то странно»), появляется подсказка уточнить.
3. **Проверка вида.** Признаки, не описанные для выбранного вида, в расчёт не идут. Они показываются отдельно: «не учтено — признак другого вида».
4. **Импликации.** «Виляет с уклоном вправо» ⇒ «виляет», «низкий частый лай» ⇒ «лай».
5. **Оценка правил только выбранного вида.** Правило рассматривается, если найден хотя бы один его ключевой признак (или минимум `minKeys` для составных правил вроде шкал боли). Затем считается уверенность (ниже). Правила сортируются по уверенности, при равенстве — по «сырой» оценке до потолка.
6. **Ответ.**
   - `ok`: лучшая трактовка ≥ 30%, плюс до 4 альтернатив ≥ 18%. Если две лучшие отличаются меньше чем на 5 п. п. и сырые оценки близки, показывается предупреждение о неоднозначности (например, «мурлыканье» без контекста даёт три равные трактовки).
   - `insufficient` с причиной: `foreign_features` (признаки только другого вида), `context_only` (есть ситуация, нет сигнала), `no_signal` (ничего не распознано), `no_matching_rules` (признак распознан, но ни одно правило не использует его как ключевой), `low_confidence` (лучшее совпадение ниже 30%; слабые совпадения показываются свёрнуто с пометкой «не являются ответом»). Во всех случаях выводится список «что известно о виде» с ключевыми признаками правил. По клику признаки правила подставляются в форму.

## Формула уверенности и её смысл

```
совпадение    = 0.65·K + 0.35·S
  K = min(1, найдено_ключевых / minKeys)          (K = 0 → правило не рассматривается)
  S = найдено_подкрепляющих / min(число_подкрепляющих, 2)   (у правила нет подкрепляющих → 0.5)
связность     = 0.7 + 0.3 · (признаки, объяснённые правилом / все введённые признаки)
противоречия  = 0.6 ^ (число признаков из списка contra правила)
контекст      = среднее множителей правила для указанных контекстов (0.5–1.3; контекст не указан → 0.9;
                контекст, о котором правило молчит → 1.0)
доказательность = 1.0 / 0.85 / 0.7          (сильные / умеренные / слабые)
адаптация     = вес (0.8–1.2) · (1 + поправка контекста, ±0.1) · (1 + бонус источников, ≤ 0.1)

уверенность   = min(потолок, совпадение · связность · противоречия · контекст · доказательность · адаптация)
потолок       = 0.85 / 0.70 / 0.50          (сильные / умеренные / слабые)
```

**Что означает число.** Это не вероятность того, что животное «думает» именно так. Это мера согласия вашего описания с условиями, в которых сигнал изучался (найдены ли ключевые и сопутствующие признаки, подходит ли ситуация, нет ли противоречий), умноженная на силу самих исследований. Потолок по уровню доказательности означает, что даже идеальное описание сигнала, изученного в одной небольшой работе, не даст больше 50%. Поэтому «виляние с уклоном вправо» (слабые данные) уступает более общей, но лучше обоснованной трактовке «возбуждение и готовность к взаимодействию» (умеренные данные). Это проверяется тестом.

Шкала в интерфейсе: ≥ 65% — «высокая (в пределах имеющихся данных)», 45–65% — «умеренная», 30–45% — «низкая», < 30% — «недостаточно данных».

## Адаптация

**Сигналы адаптации.**
1. Отзыв «👍 Подходит / 👎 Не подходит» к конкретной трактовке (основной или альтернативной) в описанной ситуации. Ситуация (признаки, контексты, текст) сохраняется вместе с отзывом.
2. Новый источник по DOI, проверенный живым запросом в Crossref и привязанный к правилу с описанием утверждения.

**Начальные параметры.** Вес каждого правила 1.00, поправки контекста 0, бонус источников 0. Множители контекста и уровни доказательности берутся из `rules.json`.

**Правила изменения.**

| Событие | Что меняется | Шаг | Пределы |
|---|---|---|---|
| «Подходит» | вес правила | +0.04 | 0.80–1.20 |
| «Подходит» | поправка правила для каждого указанного контекста | +0.03 | −0.10…+0.10 |
| «Не подходит» | вес правила | −0.06 | 0.80–1.20 |
| «Не подходит» | поправка для контекста | −0.05 | −0.10…+0.10 |
| Источник, найденный в Crossref, в названии/аннотации/ключевых словах которого упомянут вид | бонус поддержки правила | +0.05 | суммарно ≤ +0.10 |
| Источник без упоминания вида | сохраняется, но не усиливает правило | 0 | — |

Отрицательный шаг больше положительного: опровержению я доверяю больше, чем подтверждению. Отзыв к правилу другого вида или к правилу, не связанному с описанным сигналом, отклоняется.

**Чего адаптация не может.** Она не меняет уровень доказательности и его потолок: правило со слабыми данными не превысит 50%, сколько бы раз его ни подтвердили. Она не добавляет новых правил и признаков. Пользовательский источник показывается с пометкой «добавлено пользователем»: метаданные подтверждены Crossref, но соответствие статьи утверждению вручную не проверялось. Так обратная связь не превращает предположение в «подтверждённый факт».

**Где видно, что данные изменили поведение.** В таблице «Почему» у каждого результата есть строка «Адаптация» с текущими весом, поправкой и бонусом и пометкой «изменено отзывами/источниками». После отзыва под кнопками показывается «вес 1.00 → 1.04, уверенность 61% → 65%». На вкладке «Адаптация» видны счётчики сигналов, таблица параметров «сейчас / по умолчанию» с диапазоном, журнал (время, правило, параметр, до → после, причина с описанием ситуации) и последние отзывы с уверенностью до и после.

## Где хранится состояние и как сбросить

- База SQLite: `data/04-animal-translator/translator.sqlite` в корне репозитория (каталог `data/` корня в `.gitignore`). Таблицы знаний: `species, contexts, features, sources, rules, rule_sources`. Состояние: `rule_adaptation, rule_context_adj`, пользовательские строки `sources/rule_sources`, `feedback, adaptation_log, queries`, `meta` (хэш сида).
- Исходная база знаний — JSON в `apps/04-animal-translator/data/` (под git). Если JSON изменился (SHA-256), сидовые строки пересоздаются при запуске, а адаптация и пользовательские источники сохраняются.
- Ввод формы (вид, признаки, текст) запоминается в `localStorage` браузера.
- **Сброс в интерфейсе:** вкладка «Адаптация» → «Сбросить адаптацию». Веса, поправки и пользовательские источники вернутся к исходным. Отзывы помечаются как архивные, журнал сохраняется: по нему видно, что было до сброса и почему. Я решил не удалять историю, чтобы результат можно было объяснить и после сброса. «Полный сброс с историей» удаляет ещё отзывы, журнал и историю запросов.
- **Сброс через API:** `POST /api/04-animal-translator/adaptation/reset` с телом `{"mode":"weights"}` или `{"mode":"all"}`.
- **Полностью с нуля:** остановить сервер и удалить `data/04-animal-translator/`. При запуске база создастся из JSON.

## API

| Метод | Путь (`/api/04-animal-translator`) | Назначение |
|---|---|---|
| GET | `/bootstrap` | виды, признаки, контексты, параметры формулы, сводка проверки источников |
| POST | `/parse` | `{species, text}` → распознанные признаки, контексты, фрагменты, подсказки |
| POST | `/interpret` | `{species, features[], contexts[], text}` → `ok` или `insufficient`, top, альтернативы, разбор формулы, источники |
| POST | `/feedback` | `{…ввод, ruleId, verdict: fit or misfit}` → изменения «до → после», уверенность до и после |
| POST | `/sources` | `{ruleId, doi, claim}` → проверка DOI в Crossref, сохранение, бонус |
| DELETE | `/rules/:rule/sources/:source` | отвязать пользовательский источник |
| GET | `/knowledge/:species`, `/sources?species=` | правила, словарь, источники |
| GET | `/adaptation` | параметры, сигналы, журнал, отзывы |
| POST | `/adaptation/reset` | сброс (`weights` или `all`) |

## Внешние сервисы

- **Crossref REST API** (`https://api.crossref.org/works/{doi}`): бесплатный, без ключа. Используется скриптом `verify-sources.js` и при добавлении источника пользователем. Без сети добавить источник нельзя: интерфейс покажет ошибку «Crossref недоступен», всё остальное продолжит работать. В запросах отправляется только DOI и нейтральный User-Agent.
- Языковые модели, платные API и CDN не используются.

## Тесты

`node --test "apps/04-animal-translator/tests/*.test.js"` запускает 30 тестов (сеть не нужна, Crossref в тестах подменён):
- `data.test.js` проверяет целостность базы: ≥ 3 вида, у каждого правила признаки своего вида, существующие контексты и источники про тот же вид; у каждого источника DOI, метаданные, резюме и ограничения; правило с «сильными данными» опирается минимум на 2 источника; отчёт сверки без расхождений.
- `engine.test.js` проверяет разбор (отрицание, чужие признаки, подсказки), «мурлыканье у собаки» → недостаточно данных, влияние контекста, неоднозначность, потолок уверенности при максимальной адаптации, границы отзывов, примеры для всех видов.
- `service.test.js` прогоняет сквозные сценарии на настоящей SQLite во временном каталоге: отзыв → журнал → сохранение после перезапуска; источник (неверный DOI, не найден, дубликат, без упоминания вида, лимит бонуса, отвязка); оба вида сброса.

## Известные ограничения

- **Звук не анализируется.** Пользователь описывает звук словами. Выводы исследований, основанные на частотах (ржание по Briefer et al., «плач» в мурлыканье по McComb et al.), используются только через контекст, о чём сказано в оговорках правил.
- **Разбор текста — словарный.** Он не понимает сложных конструкций, порядок слов учитывается грубо, отрицание распознаётся только прямо перед словом. Распознанное всегда подсвечивается, нераспознанное можно выбрать вручную.
- **База ограничена 4 видами и 45 правилами.** Многие бытовые сигналы (например, поза хвоста лошади при разных аллюрах, «моргание» собаки) не описаны: на них приложение честно отвечает «недостаточно данных».
- **Ключевые и подкрепляющие признаки, множители контекста и уровни доказательности — экспертное решение автора** по прочитанным выводам статей, а не мета-анализ. Резюме написаны по памяти о содержании работ и сверены по названиям и метаданным Crossref. Полные тексты в рамках прототипа не перечитывались, поэтому формулировки намеренно осторожные.
- **Адаптация глобальная** (одна на сервер). Отзывы не привязаны к пользователю и не защищены от накрутки, но ограничены пределами весов и потолками.
- **Релевантность пользовательского источника** проверяется только по упоминанию вида в метаданных. Соответствие статьи заявленному утверждению не проверяется (это помечено в интерфейсе).
- Приложение не заменяет ветеринара: правила о боли прямо отправляют к специалисту.

## Ключевые решения

- **Честность важнее покрытия.** Пять разных причин «недостаточно данных», порог 30% и потолки по уровню доказательности. Признак другого вида никогда не подбирается к «похожему» правилу.
- **Общий словарь признаков для всех видов**, а правила раздельные. Благодаря этому «мурлыканье» у собаки распознаётся и даёт объяснимый отказ, а один и тот же признак («уши прижаты назад») у кошки и у лошади ведёт к разным правилам.
- **Прозрачная мультипликативная формула** вместо «чёрного ящика». Каждый множитель показан в таблице «Почему», поэтому любой результат можно пересчитать вручную.
- **Сид в JSON, состояние в SQLite.** JSON удобно читать и сравнивать в git, а SQLite даёт транзакции, журнал и сохранность после перезапуска. Хэш сида позволяет обновлять базу знаний, не теряя адаптацию.
- **Адаптация не трогает доказательность.** Отзывы меняют вес в узком коридоре, а источники дают ограниченный бонус. Уровень данных и потолок задаются только курированием JSON.
- **Дизайн «полевого дневника натуралиста».** Бумага с линовкой, красная линия полей, штампы видов (SVG-печать с латинским названием), штамп «Недостаточно данных», карточки источников как библиографические вырезки. Сигнал, контекст, трактовка, сравнение и источники разнесены в отдельные блоки с цветными метками, чтобы было видно, что повлияло на ответ. Только системные шрифты, адаптивная сетка от 1400 до 380 px, роли ARIA для вкладок, переключатели с `aria-pressed`, `aria-live` для результата и разбора текста, учёт `prefers-reduced-motion`.

## Структура

```
apps/04-animal-translator/
  app.json, server.js            маршруты API
  lib/parser.js                  разбор текста по словарю
  lib/engine.js                  правила, формула уверенности, шаги адаптации (чистые функции)
  lib/db.js                      SQLite: схема, импорт сида, адаптация, журнал, сброс
  lib/service.js                 прикладной слой (используется сервером и тестами)
  lib/crossref.js                запросы и сверка с Crossref
  data/*.json                    база знаний (сид) и отчёт проверки источников
  scripts/verify-sources.js      сверка всех DOI с Crossref (--fill записывает метаданные)
  public/                        интерфейс (index.html, styles.css, app.js, translator.js, library.js, adaptation.js, util.js, api.js, stamps.js)
  tests/*.test.js                node:test
```
