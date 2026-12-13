const canUseStorage = (kind) => {
  try {
    const test = `${kind}-test`;
    window[kind].setItem(test, '1');
    window[kind].removeItem(test);
    return true;
  } catch {
    return false;
  }
};

const makeStore = (kind) => {
  const available = () => typeof window !== 'undefined' && canUseStorage(kind);

  return {
    get(key, fallback = null) {
      if (!available()) return fallback;
      try {
        const raw = window[kind].getItem(key);
        if (!raw) return fallback;
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      if (!available()) return false;
      try {
        window[kind].setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
    remove(key) {
      if (!available()) return;
      try {
        window[kind].removeItem(key);
      } catch {
        /* ignore */
      }
    },
  };
};

export const local = makeStore('localStorage');
export const session = makeStore('sessionStorage');
