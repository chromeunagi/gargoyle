import React, { useEffect } from 'react';
import { SceneCanvas } from './components/SceneCanvas';
import { StorybookUI } from './components/StorybookUI';
import { RoomEditorUI } from './components/RoomEditorUI';
import { useHomeStore } from './store/useHomeStore';
import { useLayoutStore } from './store/useLayoutStore';

export const App: React.FC = () => {
  const editMode = useLayoutStore((s) => s.editMode);

  useEffect(() => {
    useLayoutStore.getState().loadLayout();
    void useHomeStore.getState().connectAutoHA();
  }, []);

  // Auto-bypass Home Assistant's 31-day /local/ HTTP cache on standalone iOS Home Screen app
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !window.location.pathname.startsWith('/local/') ||
      window.location.search.includes('auth_callback=')
    ) {
      return;
    }
    const checkForUpdate = async () => {
      try {
        const res = await fetch(`/local/storybook/version.json?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as { build?: string };
        if (
          data?.build &&
          data.build !== __APP_BUILD_ID__ &&
          sessionStorage.getItem('storybook_reloaded_build') !== data.build
        ) {
          sessionStorage.setItem('storybook_reloaded_build', data.build);
          window.location.replace(`${window.location.pathname}?v=${encodeURIComponent(data.build)}`);
        }
      } catch {
        // Ignore offline/transient checks
      }
    };
    void checkForUpdate();
    const onVis = () => {
      if (document.visibilityState === 'visible') void checkForUpdate();
    };
    const onFocus = () => void checkForUpdate();
    const pollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') void checkForUpdate();
    }, 30_000);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(pollId);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  return (
    <main className="relative w-screen h-[100dvh] overflow-hidden touch-none">
      <div className="relative z-0 isolate w-full h-full">
        <SceneCanvas />
      </div>
      {editMode ? <RoomEditorUI /> : <StorybookUI />}
    </main>
  );
};

export default App;
