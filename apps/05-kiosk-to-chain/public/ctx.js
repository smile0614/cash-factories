// Общий контекст интерфейса: текущая игра, выбранный магазин и сервисные функции.
// Функции (act, toast, showTab, …) назначает app.js при запуске — так модули панелей и диалогов
// не зависят друг от друга циклически.
import { getShop } from './engine.js';

export const ctx = {
  g: null,
  shopId: 's1',
  tab: 'products',
  speed: 0,
  simulating: false,
  shop() { return getShop(this.g, this.shopId) || this.g.shops[0]; },
  flag(name) { (this.g.flags ||= {})[name] = true; this.dirty?.(); },
  // назначаются в app.js
  act: null, toast: null, showTab: null, renderAll: null, dirty: null, setSpeed: null, selectShop: null, simulate: null, newGame: null,
};
