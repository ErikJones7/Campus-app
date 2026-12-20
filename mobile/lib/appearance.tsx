import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { applyScheme, scheme as currentScheme, type Appearance, type Scheme } from '@/constants/theme';

const KEY = 'appearance';
const Ctx = createContext<{ appearance: Appearance; scheme: Scheme; setAppearance: (a: Appearance) => void }>({
  appearance: 'system',
  scheme: 'light',
  setAppearance: () => {},
});

// Light, Dark, or Match my phone (the default). When the palette changes the whole app
// remounts under a new key so every screen redraws with the new colors.
export function AppearanceProvider({ children }: { children: (scheme: Scheme) => ReactNode }) {
  const system = useColorScheme();
  const [appearance, setAppearanceState] = useState<Appearance>('system');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (v === 'light' || v === 'dark' || v === 'system') setAppearanceState(v);
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const scheme: Scheme = appearance === 'system' ? (system === 'dark' ? 'dark' : 'light') : appearance;
  if (scheme !== currentScheme) applyScheme(scheme);

  function setAppearance(a: Appearance) {
    setAppearanceState(a);
    AsyncStorage.setItem(KEY, a).catch(() => {});
  }

  if (!loaded) return null;
  return <Ctx.Provider value={{ appearance, scheme, setAppearance }}>{children(scheme)}</Ctx.Provider>;
}

export const useAppearance = () => useContext(Ctx);
