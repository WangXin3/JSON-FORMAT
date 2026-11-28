import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from 'react';

type Props = {
  x: number;
  y: number;
  label: string;
  options: { label: string; disabled: boolean; onSelect: () => void }[];
  onDismiss: (restoreFocus?: boolean) => void;
};

export function TabContextMenu({ x, y, label, options, onDismiss }: Props) {
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const menu = menuRef.current!;
    const { width, height } = menu.getBoundingClientRect();
    const margin = 4;
    menu.style.left = `${Math.max(margin, Math.min(x, window.innerWidth - width - margin))}px`;
    menu.style.top = `${Math.max(margin, Math.min(y, window.innerHeight - height - margin))}px`;
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [x, y, label]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onDismiss();
    };
    const dismiss = () => onDismiss();
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('blur', dismiss);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('blur', dismiss);
      window.removeEventListener('resize', dismiss);
    };
  }, [onDismiss]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      onDismiss(true);
      return;
    }

    const { key } = event;
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return;
    event.preventDefault();
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = key === 'Home' ? 0 : key === 'End' ? items.length - 1
      : (index + (key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
    items[next]?.focus({ preventScroll: true });
  }

  return <div className="tab-context-menu" role="menu" aria-label={label} ref={menuRef}
    onContextMenu={(event) => event.preventDefault()} onKeyDown={onKeyDown}>
    {options.map((option) => <button type="button" role="menuitem" tabIndex={-1} key={option.label}
      disabled={option.disabled} onClick={option.onSelect}>{option.label}</button>)}
  </div>;
}
