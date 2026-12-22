import { useEffect, useState } from 'react';
import { serializeCanvas, unpackCanvas, type CanvasData } from '@atlas/core';
import { Btn, Icon } from '@atlas/editor';
import { CanvasView } from '@atlas/renderer';
import { BrowserWorkspace, cleanName, freeId } from './workspace';
import { usePrefs } from './Settings';

/** 링크로 받은 지도. 고칠 수는 없고, 내 지도로 가져가면 고칠 수 있습니다. */
export function SharedView({ packed, embed, onTake }: { packed: string; embed: boolean; onTake: (id: string) => void }) {
  const [prefs, setPrefs] = usePrefs();
  const [map, setMap] = useState<{ canvas: CanvasData; title?: string }>();
  const [fail, setFail] = useState(false);
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const theme = prefs.theme === 'system' ? (dark ? 'dark' : 'light') : prefs.theme;
  useEffect(() => {
    const m = matchMedia('(prefers-color-scheme: dark)');
    const on = () => setDark(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    setFail(false);
    setMap(undefined);
    unpackCanvas(packed).then(setMap, () => setFail(true));
  }, [packed]);
  useEffect(() => {
    if (map?.title) document.title = map.title;
    return () => {
      document.title = 'atlas';
    };
  }, [map]);

  const home = location.origin + import.meta.env.BASE_URL;
  const take = async () => {
    const ws = new BrowserWorkspace();
    const id = freeId(cleanName(map!.title ?? '', '받은 지도'), new Set((await ws.list()).maps.map((m) => m.id)));
    await ws.write(id, serializeCanvas(map!.canvas));
    onTake(id);
  };
  if (fail || !map)
    return (
      <div className="app-blank atlas-root" data-theme={theme}>
        <div className="app-blank-body">
          {fail && (
            <>
              <strong>링크가 중간에 잘린 것 같아요</strong>
              <p className="app-help">보낸 분께 링크를 다시 받거나 .canvas 파일로 받아 주세요.</p>
              {!embed && (
                <a className="app-primary" href={home}>
                  내 지도로 가기
                </a>
              )}
            </>
          )}
        </div>
      </div>
    );
  return (
    <CanvasView canvas={map.canvas} theme={theme} className="app-shared" controls label={map.title ?? '공유받은 지도'}>
      {embed ? (
        <a className="app-shared-open" data-ui href={home + location.hash} target="_blank" rel="noopener noreferrer">
          크게 보기
        </a>
      ) : (
        <div className="app-shared-bar" data-ui>
          <strong>{map.title ?? '공유받은 지도'}</strong>
          <Btn label={theme === 'dark' ? '밝게' : '어둡게'} onClick={() => setPrefs({ theme: theme === 'dark' ? 'light' : 'dark' })}>
            {theme === 'dark' ? <Icon.Sun /> : <Icon.Moon />}
          </Btn>
          <button type="button" className="app-primary" onClick={take}>
            내 지도로 가져오기
          </button>
        </div>
      )}
    </CanvasView>
  );
}
