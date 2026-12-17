import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, tokenize, TOPICS } from '../public/lib/topics.js';
import { migrate, defaultState, loadState, saveState, STORAGE_KEY } from '../public/lib/state.js';

test('классификация по словарям, рубрикам и теме ленты', () => {
  assert.equal(classify({ title: 'Хоккеисты ЦСКА выиграли матч КХЛ' }).topics[0], 'sport');
  assert.equal(classify({ title: 'OpenAI представила новую нейросеть' }).topics[0], 'tech');
  assert.equal(classify({ title: 'Лукашенко встретился с послом', categories: ['В мире'] }).topics[0], 'world');
  assert.equal(classify({ title: 'Гидравлика систем отопления' }, 'tech').topics[0], 'tech', 'без совпадений — тема ленты');
  assert.deepEqual(classify({ title: 'Что-то совсем непонятное' }).topics, ['society']);
  const r = classify({ title: 'Премьера сериала по мотивам книги', description: 'Режиссёр рассказал о съёмках' });
  assert.equal(r.topics[0], 'cinema');
  assert.ok(r.matched.cinema.length >= 2);
});

test('точные слова не срабатывают на похожих', () => {
  assert.ok(!classify({ title: 'Если вы хотите поэтому' }).topics.includes('world'));
  assert.ok(!classify({ title: 'Автор книги о поэтах' }).topics.includes('auto'));
});

test('токенизация: регистр, ё, дефисы', () => {
  assert.deepEqual(tokenize('Учёные из Санкт-Петербурга'), ['ученые', 'из', 'санкт-петербурга', 'санкт', 'петербурга']);
  assert.equal(TOPICS.length, 15);
});

test('миграция: мусор → значения по умолчанию', () => {
  assert.deepEqual(migrate(null), defaultState());
  assert.deepEqual(migrate('строка'), defaultState());
  const m = migrate({ profile: { birthDate: '2020-02-31', interests: ['sport', 'nonsense'], keywords: [1, ' Шахматы '] }, habits: [{ id: 5 }], dice: { sides: 7, rolls: [{ value: 9, sides: 6 }] }, tarot: { '2026-12-17': { cardId: 99 } } });
  assert.equal(m.profile.birthDate, '');
  assert.deepEqual(m.profile.interests, ['sport']);
  assert.deepEqual(m.profile.keywords, ['шахматы']);
  assert.deepEqual(m.habits, []);
  assert.equal(m.dice.sides, 6);
  assert.deepEqual(m.dice.rolls, []);
  assert.deepEqual(m.tarot, {});
});

test('миграция с версии 0: отметки внутри привычек переносятся по дням', () => {
  const m = migrate({ habits: [{ id: 'h1', name: 'Бег', done: ['2026-12-10', '2026-12-11', 'плохо'] }] });
  assert.equal(m.version, 1);
  assert.deepEqual(Object.keys(m.checks).sort(), ['2026-12-10', '2026-12-11']);
  assert.equal(m.habits[0].createdAt, '2026-12-10', 'дата начала = первая отметка');
});

test('сохранение и загрузка через хранилище; битые данные не теряются', () => {
  const mem = new Map();
  const storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const s = defaultState();
  s.profile.name = 'Аня';
  s.habits.push({ id: 'h', name: 'Вода', emoji: '💧', createdAt: '2026-12-01' });
  s.checks['2026-12-17'] = { h: 1 };
  assert.equal(saveState(s, storage), null);
  assert.deepEqual(loadState(storage).state, s);
  mem.set(STORAGE_KEY, '{oops');
  const r = loadState(storage);
  assert.ok(r.error);
  assert.deepEqual(r.state, defaultState());
  assert.equal(mem.get(`${STORAGE_KEY}.corrupt`), '{oops');
});
