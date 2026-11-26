// Remembers whether the user turned on hands-free, so the listen reopens on the next visit.
// createHandsFreeMemory({ storage, key }) -> { load, save }.
// storage: { getItem, setItem } (localStorage); any failure is swallowed (private mode, no storage)
// so the page keeps working. load() -> boolean, save(on) -> void.

const DEFAULT_KEY = 'studio.voice.handsFree';

export function createHandsFreeMemory({ storage, key = DEFAULT_KEY } = {}) {
  return {
    load() {
      try {
        return storage?.getItem(key) === '1';
      } catch (error) {
        console.warn('hands-free memory: no se pudo leer la elección', error);
        return false;
      }
    },
    save(on) {
      try {
        storage?.setItem(key, on ? '1' : '0');
      } catch (error) {
        console.warn('hands-free memory: no se pudo guardar la elección', error);
      }
    },
  };
}