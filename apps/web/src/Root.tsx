import { useEffect, useState } from 'react';
import { App, LAST_KEY } from './App';
import { SharedView } from './SharedView';
import { isEmbed, sharedFromUrl } from './share';
import { isDesktop } from './workspace';

/** 주소에 지도가 담겨 있으면 보기 화면을, 아니면 편집기를 엽니다. */
export function Root() {
  const [packed, setPacked] = useState(() => (isDesktop() ? undefined : sharedFromUrl()));
  useEffect(() => {
    if (isDesktop()) return;
    const on = () => setPacked(sharedFromUrl());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  if (!packed) return <App />;
  return (
    <SharedView
      packed={packed}
      embed={isEmbed()}
      onTake={(id) => {
        // 가져온 지도는 이 브라우저 저장소에 있으므로, 폴더를 열어 두었어도 이번에는 여기서 엽니다.
        localStorage.setItem(LAST_KEY, `browser:${id}`);
        sessionStorage.setItem('atlas:open-browser', '1');
        history.replaceState(null, '', location.pathname);
        setPacked(undefined);
      }}
    />
  );
}
