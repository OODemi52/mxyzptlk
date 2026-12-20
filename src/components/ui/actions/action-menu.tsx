import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { CheckIcon } from "@phosphor-icons/react/dist/ssr";
import { areWritesPaused, mixRevision } from "@/services/latest-write";
import { closeMenu, type OpenMenu, useOverlays } from "./menu";
import { nextMenuIndex, menuPosition } from "./position";
import { ActionDialog } from "./action-dialog";
import "./actions.css";

export function ActionOverlays() {
  const { menu, dialog, prompt } = useOverlays();
  if (!menu && !dialog && !prompt) return null;
  return createPortal(
    <>
      {menu && <MenuList menu={menu} />}
      {dialog}
      {prompt && (
        <ActionDialog
          alert
          title={prompt.title}
          detail={prompt.detail}
          onClose={() => prompt.finish(false)}
        >
          <p>{prompt.message}</p>
          <footer>
            <button type="button" data-initial-focus onClick={() => prompt.finish(false)}>
              Cancel
            </button>
            <button type="button" className="primary" onClick={() => prompt.finish(true)}>
              {prompt.accept}
            </button>
          </footer>
        </ActionDialog>
      )}
    </>,
    document.body,
  );
}

function MenuList({ menu }: { menu: OpenMenu }) {
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const enabled = menu.items.map((item) => !item.disabled);
  const focus = (index: number) => {
    const root = list.current;
    if (!root) return;
    const item = root.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]')[index];
    (item ?? root).focus({ preventScroll: true });
    item?.scrollIntoView({ block: "nearest" });
  };

  useLayoutEffect(() => {
    const root = list.current!;
    const pos = menuPosition(
      menu.x,
      menu.y,
      root.offsetWidth,
      root.offsetHeight,
      innerWidth,
      innerHeight,
    );
    root.style.left = pos.left + "px";
    root.style.top = pos.top + "px";
    focus(menu.items.findIndex((item) => !item.disabled));
    const dismiss = () => closeMenu(false);
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", dismiss);
    document.addEventListener("visibilitychange", dismiss);
    return () => {
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", dismiss);
      document.removeEventListener("visibilitychange", dismiss);
    };
  }, [menu]);

  return (
    <div
      className="action-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) event.preventDefault();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) closeMenu();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        if (!event.ctrlKey) closeMenu();
      }}
    >
      <div
        ref={list}
        tabIndex={-1}
        className="action-menu"
        aria-label={menu.title}
        role="menu"
        onKeyDown={(event) => {
          event.stopPropagation();
          const { key } = event;
          if (key === "Escape" || key === "Tab") {
            event.preventDefault();
            closeMenu();
            return;
          }
          const index = Number((event.target as HTMLElement).dataset.index ?? -1);
          if (["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) {
            event.preventDefault();
            focus(nextMenuIndex(enabled, index, key));
          } else if (
            key.length === 1 &&
            key !== " " &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.altKey
          ) {
            event.preventDefault();
            const at = performance.now();
            const prefix = at - typed.current.at > 650 ? "" : typed.current.text;
            const text = prefix + key.toLowerCase();
            typed.current = { at, text };
            const match = menu.items.findIndex(
              (item) => !item.disabled && item.label.toLowerCase().startsWith(text),
            );
            if (match >= 0) focus(match);
          }
        }}
      >
        <div className="action-title">
          <strong>{menu.title}</strong>
          {menu.detail && <span>{menu.detail}</span>}
        </div>
        {menu.items.map(
          ({ label, description, icon: Icon, disabled, divider, checked, run }, index) => (
            <button
              key={index}
              role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
              aria-checked={checked}
              type="button"
              data-index={index}
              data-divider={divider || undefined}
              disabled={disabled}
              tabIndex={-1}
              onPointerMove={(event) => {
                if (!disabled && document.activeElement !== event.currentTarget) {
                  event.currentTarget.focus({ preventScroll: true });
                }
              }}
              onClick={() => {
                const current = useOverlays.getState().menu;
                if (current !== menu) return;
                const valid =
                  !areWritesPaused() &&
                  mixRevision() === menu.revision &&
                  menu.anchor.isConnected &&
                  (!menu.valid || menu.valid());
                closeMenu();
                if (valid && !disabled) run();
              }}
            >
              {Icon ? <Icon size={16} /> : <i aria-hidden="true" />}
              <span>
                {label}
                {description && <small>{description}</small>}
              </span>
              {checked && <CheckIcon weight="bold" size={15} />}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
