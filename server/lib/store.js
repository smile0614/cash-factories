import fs from 'node:fs';
import path from 'node:path';

/**
 * Простое JSON-хранилище в файле с атомарной записью (tmp + rename).
 * const s = jsonStore(path.join(dataDir, 'state.json'), () => ({ ...defaults }));
 * s.get(); s.set(obj); s.update(fn); s.reset();
 */
export function jsonStore(file, defaults = () => ({})) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let value;
  function load() {
    if (value !== undefined) return value;
    try { value = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { value = defaults(); }
    return value;
  }
  function save(v) {
    value = v;
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(v, null, 2));
    fs.renameSync(tmp, file);
    return v;
  }
  return {
    file,
    get: load,
    set: save,
    update(fn) { const cur = load(); const next = fn(cur) ?? cur; return save(next); },
    reset() { return save(defaults()); },
  };
}
