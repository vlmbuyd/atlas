import { useState } from 'react';
import type { Update } from './desktop';

/** 새 버전이 있을 때 화면 아래에 뜨는 알림. 누르면 받아서 설치하고 다시 시작합니다. */
export function UpdateBanner({ update, theme, onLater, onFlush }: { update: Update; theme: string; onLater: () => void; onFlush: () => Promise<void> }) {
  const [progress, setProgress] = useState<number>();
  const [fail, setFail] = useState<string>();
  const install = async () => {
    setFail(undefined);
    setProgress(0);
    try {
      await onFlush();
      await update.install(setProgress);
    } catch (e) {
      setProgress(undefined);
      setFail('업데이트를 받지 못했어요. ' + (e instanceof Error ? e.message : ''));
    }
  };
  return (
    <div className="app-update atlas-root" data-theme={theme} role="status">
      <div className="app-update-text">
        <strong>atlas {update.version}이 나왔어요</strong>
        <span>{fail ?? (progress === undefined ? '지금 받으면 저장한 뒤 다시 시작합니다.' : `받는 중 ${Math.round(progress * 100)}%`)}</span>
      </div>
      {progress === undefined && (
        <div className="app-update-actions">
          <button type="button" className="app-secondary" onClick={onLater}>
            나중에
          </button>
          <button type="button" className="app-primary" onClick={install}>
            업데이트
          </button>
        </div>
      )}
    </div>
  );
}
