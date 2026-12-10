/**
 * The pages bar at the top left: a button naming the open page (with the
 * page count), and the list of pages it opens. Editors add, rename, move and
 * delete pages from the list; viewers only switch, and see the bar only on a
 * board with more than one page.
 */

import { ConfirmDialog, cn } from '@openartifactsai/ui';
import { MAX_PAGES, type ListedPage, type PageId } from '@openartifactsai/whiteboard-core';
import { ChevronDown, Ellipsis } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { modKey } from '../lib/tools.ts';
import { canEditBoard } from '../services/actions.ts';
import {
  PAGE_MESSAGES,
  addPage,
  deletePage,
  listedPages,
  movePage,
  openPage,
  pageItemCount,
  pageMoves,
  pageStays,
  renamePage,
} from '../services/pages.ts';
import { useBoard } from '../state/board.ts';
import { Card, ChromeButton, ChromeMenu, ChromeMenuItem, ChromeMenuSeparator, ChromeSubmenu, Tip } from './chrome.tsx';

/** The row button of a page in the open list. */
function rowButton(list: HTMLElement | null, page: PageId): HTMLElement | null {
  return list?.querySelector<HTMLElement>(`[data-wb-page-row="${CSS.escape(page)}"] [data-wb-page-name]`) ?? null;
}

/** The pages bar and its list. */
export function PagesBar() {
  const readOnly = !canEditBoard();
  const content = useBoard((state) => state.whole.content);
  const open = useBoard((state) => state.page);
  const pages = listedPages(content);
  const [shown, setShown] = useState(false);
  const [renaming, setRenaming] = useState<PageId | null>(null);
  const [asking, setAsking] = useState<{ id: PageId; name: string; items: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const current = pages.find((page) => page.id === open) ?? pages[0];

  useEffect(() => {
    if (renaming !== null && !pages.some((page) => page.id === renaming)) setRenaming(null);
  }, [pages, renaming]);

  if (current === undefined || (readOnly && pages.length < 2)) return null;
  const full = pages.length >= MAX_PAGES;

  const close = (): void => {
    setShown(false);
    setRenaming(null);
    button.current?.focus({ preventScroll: true });
  };
  const focusRow = (page: PageId): void => void requestAnimationFrame(() => rowButton(list.current, page)?.focus({ preventScroll: true }));
  const add = (): void => {
    const page = addPage();
    if (page !== undefined) setRenaming(page);
  };
  const remove = (page: ListedPage): void => {
    const items = pageItemCount(page.id);
    if (items > 0) setAsking({ id: page.id, name: page.name, items });
    else if (deletePage(page.id)) focusRow(useBoard.getState().page);
  };

  const onListKey = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.target instanceof HTMLInputElement) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-wb-page-name]') ?? [])];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    event.preventDefault();
    rows[(at + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length]?.focus();
  };

  return (
    <>
      <Card data-wb-bar="pages" role="toolbar" aria-label={PAGE_MESSAGES.list} className="wb-pages h-9 px-1">
        <Tip label={readOnly ? PAGE_MESSAGES.tipView : PAGE_MESSAGES.tipEdit} disabled={shown}>
          <ChromeButton
            ref={button}
            data-wb-pages-button=""
            aria-expanded={shown}
            aria-label={PAGE_MESSAGES.button(current.name, pages.length)}
            className="min-w-0 gap-1.5 pl-2 pr-1.5"
            onClick={(event) => {
              if (shown) return close();
              setShown(true);
              // Opened from the keyboard: start on the open page's row.
              if (event.detail === 0) focusRow(open);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowDown' || !shown || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
              event.preventDefault();
              event.stopPropagation();
              rowButton(list.current, open)?.focus();
            }}
          >
            {pages.length > 1 ? (
              <span data-page-count="" className="min-w-4 rounded-full bg-chrome-hover px-1 text-center text-[11px] leading-4 tabular-nums text-chrome-muted">
                {pages.length}
              </span>
            ) : null}
            <bdi className="max-w-[clamp(6rem,100cqw-20rem,14rem)] truncate">{current.name}</bdi>
            <ChevronDown className="!size-3 text-chrome-muted" strokeWidth={2} aria-hidden="true" />
          </ChromeButton>
        </Tip>
      </Card>
      {shown ? (
        <Card
          ref={list}
          role="navigation"
          aria-label={PAGE_MESSAGES.list}
          data-wb-pages-list=""
          className="wb-pages-panel flex flex-col items-stretch gap-0.5 p-1.5"
          onKeyDown={onListKey}
          onBlur={(event) => {
            if (asking !== null || event.currentTarget.contains(event.relatedTarget as Node | null) || button.current === event.relatedTarget) return;
            if (event.relatedTarget instanceof Element && event.relatedTarget.closest('[role="menu"], [role="dialog"], [role="alertdialog"]')) return;
            setShown(false);
            setRenaming(null);
          }}
        >
          <div role="list" className="flex max-h-[min(60vh,420px)] flex-col gap-0.5 overflow-y-auto">
            {pages.map((page) => (
              <PageRow
                key={page.id}
                page={page}
                pages={pages}
                open={page.id === open}
                readOnly={readOnly}
                renaming={renaming === page.id}
                onOpen={() => {
                  openPage(page.id);
                  close();
                }}
                onRename={() => setRenaming(page.id)}
                onRenamed={(name) => {
                  if (name !== undefined) renamePage(page.id, name);
                  setRenaming(null);
                  focusRow(page.id);
                }}
                onMove={(direction) => {
                  movePage(page.id, direction);
                  focusRow(page.id);
                }}
                onDelete={() => remove(page)}
              />
            ))}
          </div>
          {readOnly ? null : <div aria-hidden="true" className="mx-2 my-1 h-px bg-chrome-line" />}
          {readOnly ? null : (
            <button
              type="button"
              data-wb-page-add=""
              aria-disabled={full || undefined}
              title={full ? PAGE_MESSAGES.full : undefined}
              className="flex h-8 items-center gap-2 rounded-lg px-2 text-left text-[13px] font-medium text-chrome-fg outline-none hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-accent aria-disabled:opacity-50"
              onClick={add}
            >
              {PAGE_MESSAGES.add}
            </button>
          )}
        </Card>
      ) : null}
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(next) => {
          if (!next) setAsking(null);
        }}
        title={asking ? PAGE_MESSAGES.removeTitle(asking.name) : ''}
        description={asking ? PAGE_MESSAGES.removeMessage(asking.items, `${modKey()}Z`) : ''}
        confirmLabel={PAGE_MESSAGES.confirmRemove}
        danger
        guardEarlyPress
        onConfirm={() => {
          const page = asking;
          setAsking(null);
          if (page !== null && deletePage(page.id)) focusRow(useBoard.getState().page);
        }}
      />
    </>
  );
}

interface PageRowProps {
  page: ListedPage;
  pages: readonly ListedPage[];
  open: boolean;
  readOnly: boolean;
  renaming: boolean;
  onOpen(): void;
  onRename(): void;
  /** The new name, or `undefined` when renaming was cancelled. */
  onRenamed(name: string | undefined): void;
  onMove(direction: 'up' | 'down'): void;
  onDelete(): void;
}

/** One page in the list: its name (open it), and for editors its actions. */
function PageRow({ page, pages, open, readOnly, renaming, onOpen, onRename, onRenamed, onMove, onDelete }: PageRowProps) {
  const siblings = pages.filter((each) => each.under === page.under);
  const moves = pageMoves(page.id, pages);
  const stays = readOnly ? undefined : pageStays(page.id);
  return (
    <div
      role="listitem"
      aria-level={page.depth + 1}
      aria-posinset={siblings.indexOf(page) + 1}
      aria-setsize={siblings.length}
      data-wb-page-row={page.id}
      className="wb-prow group flex items-center gap-1"
      style={{ paddingInlineStart: page.depth * 16 }}
    >
      {renaming ? (
        <RenameField name={page.name} onDone={onRenamed} />
      ) : (
        <button
          type="button"
          data-wb-page-name=""
          aria-current={open ? 'page' : undefined}
          className={cn(
            'flex h-8 min-w-0 flex-1 items-center rounded-lg px-2 text-left text-[13px] outline-none hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-accent',
            open ? 'bg-chrome-hover text-chrome-fg' : 'text-chrome-muted hover:text-chrome-fg',
          )}
          onClick={onOpen}
          onDoubleClick={readOnly ? undefined : onRename}
        >
          <bdi className="truncate">{page.name}</bdi>
        </button>
      )}
      {readOnly || renaming ? null : (
        <ChromeMenu
          align="start"
          side="right"
          tip={{ label: PAGE_MESSAGES.actions(page.name) }}
          trigger={
            <ChromeButton
              aria-label={PAGE_MESSAGES.actions(page.name)}
              data-wb-page-menu=""
              className="size-7 shrink-0 justify-center p-0 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100"
            >
              <Ellipsis aria-hidden="true" />
            </ChromeButton>
          }
        >
          <ChromeMenuItem onSelect={onRename}>{PAGE_MESSAGES.rename}</ChromeMenuItem>
          {moves.up || moves.down ? (
            <>
              <ChromeMenuSeparator />
              <ChromeSubmenu label={PAGE_MESSAGES.move}>
                {moves.up ? <ChromeMenuItem onSelect={() => onMove('up')}>{PAGE_MESSAGES.moveUp}</ChromeMenuItem> : null}
                {moves.down ? <ChromeMenuItem onSelect={() => onMove('down')}>{PAGE_MESSAGES.moveDown}</ChromeMenuItem> : null}
              </ChromeSubmenu>
            </>
          ) : null}
          <ChromeMenuSeparator />
          <ChromeMenuItem danger disabled={stays !== undefined} reason={stays === undefined ? undefined : PAGE_MESSAGES[stays]} onSelect={onDelete}>
            {PAGE_MESSAGES.remove}
          </ChromeMenuItem>
        </ChromeMenu>
      )}
    </div>
  );
}

/** The inline name field: Enter keeps the name, Escape cancels, leaving keeps it too. */
function RenameField({ name, onDone }: { name: string; onDone(name: string | undefined): void }) {
  const field = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);
  const finish = (value: string | undefined): void => {
    if (done.current) return;
    done.current = true;
    onDone(value);
  };
  return (
    <input
      ref={field}
      aria-label={PAGE_MESSAGES.name}
      data-wb-page-rename=""
      defaultValue={name}
      maxLength={120}
      className="h-8 min-w-0 flex-1 rounded-lg border border-chrome-border bg-transparent px-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-accent"
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          finish(event.currentTarget.value);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          finish(undefined);
        }
      }}
      onBlur={(event) => finish(event.currentTarget.value)}
    />
  );
}
