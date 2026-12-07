import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export default function CopyableIdentifier({ value, label, className, t, onCopy }) {
  const [copied, setCopied] = useState(null);
  const popupRef = useRef(null);

  useEffect(() => {
    if (!copied) return undefined;
    const timeout = setTimeout(() => setCopied(null), 3000);
    return () => clearTimeout(timeout);
  }, [copied]);

  useLayoutEffect(() => {
    if (!copied) return;
    const popup = popupRef.current;
    popup.style.bottom = '';
    popup.style.top = '';
    popup.style.left = '';
    const table = popup.closest('.table-scroll')?.getBoundingClientRect();
    const content = popup.closest('.page-content')?.getBoundingClientRect();
    const bounds = {
      left: Math.max(0, table?.left ?? 0, content?.left ?? 0),
      right: Math.min(window.innerWidth, table?.right ?? window.innerWidth, content?.right ?? window.innerWidth),
      top: Math.max(0, table?.top ?? 0, content?.top ?? 0),
    };
    const rect = popup.getBoundingClientRect();
    if (rect.top < bounds.top) {
      popup.style.bottom = 'auto';
      popup.style.top = 'calc(100% + 5px)';
    }
    const offset = Math.max(0, bounds.left - rect.left) - Math.max(0, rect.right - bounds.right);
    if (offset) popup.style.left = `calc(50% + ${offset}px)`;
  }, [copied]);

  return (
    <span className="copyable-identifier">
      <button type="button" className={`copy-identifier ${className}`} dir="ltr"
        title={t.copyIdentifier(label)} aria-label={`${t.copyIdentifier(label)}: ${value}`}
        onClick={async () => { setCopied(null); if (await onCopy(value)) setCopied({}); }}>{value}</button>
      <span ref={popupRef} className="copy-confirmation" role="status" aria-live="polite" dir="auto">{copied && t.identifierCopied}</span>
    </span>
  );
}
