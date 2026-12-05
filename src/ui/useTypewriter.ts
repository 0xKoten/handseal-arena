import { useEffect, useState } from 'react';
import { utSfx } from '../audio/utSfx';

const SILENT_CHARS = /[\s*＊・·、，。！？「」《》（）…—\-.,!?]/;

/**
 * 打字機文字：文字改變時從頭逐字打出；instant 時直接顯示全文（減少動態）。
 * voice 指定時每個字播放 Undertale 打字嗶聲（空白與標點不出聲）。
 */
export function useTypewriter(text: string, instant = false, speedMs = 32, voice?: 'txt' | 'txtBoss'): string {
  const [n, setN] = useState(instant ? text.length : 0);
  useEffect(() => {
    if (instant) {
      setN(text.length);
      return;
    }
    setN(0);
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      setN(i);
      const ch = text[i - 1];
      if (voice && ch && !SILENT_CHARS.test(ch)) utSfx.blip(voice);
      if (i >= text.length) window.clearInterval(id);
    }, speedMs);
    return () => window.clearInterval(id);
  }, [text, instant, speedMs, voice]);
  return text.slice(0, n);
}
