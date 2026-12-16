import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  clearHistory,
  deleteItem,
  hideWindow,
  listHistory,
  onHistoryChanged,
  onHistoryOpen,
  readImage,
  togglePin,
  useItem as applyItem,
  type HistoryItem,
} from "../api";
import { relativeTime } from "./time";
import "./History.css";

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function History() {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [selected, setSelected] = useState(0);
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const queryRef = useRef(query);
  const itemsRef = useRef(items);
  const requestRef = useRef(0);
  const hadFocusRef = useRef(false);
  const thumbsRef = useRef<Record<number, string>>({});
  const loadingRef = useRef(new Set<number>());

  const selectedRef = useRef(selected);

  queryRef.current = query;
  itemsRef.current = items;
  selectedRef.current = selected;

  /** Carrega a lista; keepId tenta manter a seleção no mesmo item. */
  const load = useCallback(async (q: string, keepId?: number) => {
    const req = ++requestRef.current;
    try {
      const list = await listHistory(q);
      if (req !== requestRef.current) return;
      setItems(list);
      setError(null);
      setSelected((cur) => {
        const idx = keepId === undefined ? -1 : list.findIndex((i) => i.id === keepId);
        if (idx >= 0) return idx;
        return keepId === undefined ? 0 : Math.min(cur, Math.max(list.length - 1, 0));
      });
    } catch (e) {
      if (req === requestRef.current) setError(`Não foi possível carregar: ${errorText(e)}`);
    }
  }, []);

  const focusSearch = () => inputRef.current?.focus();
  /** Botões não roubam o foco da busca, que recebe todo o teclado. */
  const keepFocus = (e: React.MouseEvent) => e.preventDefault();

  // Busca com debounce.
  useEffect(() => {
    const t = setTimeout(() => load(query), 80);
    return () => clearTimeout(t);
  }, [query, load]);

  // Eventos do backend e foco da janela.
  useEffect(() => {
    focusSearch();
    const unlisteners = [
      onHistoryOpen(() => {
        hadFocusRef.current = false;
        setConfirmClear(false);
        setQuery("");
        queryRef.current = "";
        load("");
        focusSearch();
      }),
      onHistoryChanged(() => {
        load(queryRef.current, itemsRef.current[selectedRef.current]?.id);
      }),
      getCurrentWindow().onFocusChanged(({ payload: focused }) => {
        if (focused) {
          hadFocusRef.current = true;
          focusSearch();
        } else if (hadFocusRef.current) {
          hadFocusRef.current = false;
          hideWindow("history").catch(() => {});
        }
      }),
    ];
    return () => {
      unlisteners.forEach((p) => p.then((un) => un()).catch(() => {}));
    };
  }, [load]);

  // Miniaturas: carrega as que faltam e revoga as de itens que saíram da lista.
  useEffect(() => {
    const ids = new Set(items.map((i) => i.id));
    const cache = thumbsRef.current;
    let changed = false;
    for (const key of Object.keys(cache)) {
      const id = Number(key);
      if (!ids.has(id)) {
        URL.revokeObjectURL(cache[id]);
        delete cache[id];
        changed = true;
      }
    }
    if (changed) setThumbs({ ...cache });

    for (const item of items) {
      if (item.kind !== "image" || cache[item.id] || loadingRef.current.has(item.id)) continue;
      loadingRef.current.add(item.id);
      readImage(item.id)
        .then((bytes) => {
          const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/png" }));
          if (!itemsRef.current.some((i) => i.id === item.id)) {
            URL.revokeObjectURL(url);
            return;
          }
          thumbsRef.current[item.id] = url;
          setThumbs({ ...thumbsRef.current });
        })
        .catch(() => {})
        .finally(() => loadingRef.current.delete(item.id));
    }
  }, [items]);

  useEffect(
    () => () => {
      Object.values(thumbsRef.current).forEach((url) => URL.revokeObjectURL(url));
      thumbsRef.current = {};
    },
    [],
  );

  // Mantém o item selecionado visível.
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${selected}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selected, items]);

  const run = async (action: () => Promise<void>, failMsg: string) => {
    try {
      await action();
      setError(null);
    } catch (e) {
      setError(`${failMsg}: ${errorText(e)}`);
    }
    focusSearch();
  };

  const use = (item: HistoryItem, paste: boolean) =>
    run(() => applyItem(item.id, paste), paste ? "Não foi possível colar" : "Não foi possível copiar");
  const pin = (item: HistoryItem) =>
    run(async () => {
      await togglePin(item.id);
      await load(queryRef.current, item.id);
    }, "Não foi possível fixar");
  const remove = (item: HistoryItem) =>
    run(async () => {
      await deleteItem(item.id);
      // O id removido não existe mais: a seleção fica na mesma posição.
      await load(queryRef.current, item.id);
    }, "Não foi possível remover");
  const clear = () =>
    run(async () => {
      setConfirmClear(false);
      await clearHistory();
      await load(queryRef.current);
    }, "Não foi possível limpar");

  const onKeyDown = (e: React.KeyboardEvent) => {
    const item = items[selected];
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setSelected((s) => Math.min(s + 1, items.length - 1));
        return;
      case "ArrowUp":
        e.preventDefault();
        setSelected((s) => Math.max(s - 1, 0));
        return;
      case "Enter":
        if (!item) return;
        e.preventDefault();
        use(item, !e.shiftKey);
        return;
      case "Escape":
        e.preventDefault();
        if (confirmClear) setConfirmClear(false);
        else hideWindow("history").catch((err) => setError(errorText(err)));
        return;
      case "Delete":
        // Com texto na busca, Delete apaga texto; Shift/Ctrl+Delete sempre remove o item.
        if (!item || (query !== "" && !e.shiftKey && !e.ctrlKey)) return;
        e.preventDefault();
        remove(item);
        return;
    }
    if (e.ctrlKey && e.key.toLowerCase() === "p" && item) {
      e.preventDefault();
      pin(item);
    }
  };

  return (
    <div className="jh-root" onKeyDown={onKeyDown}>
      <div className="jh-search">
        <input
          ref={inputRef}
          type="text"
          placeholder="Buscar no histórico"
          aria-label="Buscar no histórico"
          aria-controls="jh-list"
          aria-activedescendant={items[selected] ? `jh-item-${items[selected].id}` : undefined}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
          spellCheck={false}
        />
      </div>

      {error && (
        <div className="jh-error" role="alert">
          {error}
        </div>
      )}

      {items.length === 0 ? (
        <div className="jh-empty">
          {query ? (
            <>
              <p className="jh-empty-title">Nada encontrado</p>
              <p className="jh-empty-hint">Nenhum item contém “{query}”.</p>
            </>
          ) : (
            <>
              <p className="jh-empty-title">Nada copiado ainda</p>
              <p className="jh-empty-hint">Copie um texto ou imagem e ele aparece aqui.</p>
            </>
          )}
        </div>
      ) : (
        <ul id="jh-list" ref={listRef} className="jh-list" role="listbox" aria-label="Histórico">
          {items.map((item, index) => (
            <li
              key={item.id}
              id={`jh-item-${item.id}`}
              data-index={index}
              role="option"
              aria-selected={index === selected}
              className="jh-item"
              onMouseDown={keepFocus}
              onMouseMove={() => index !== selected && setSelected(index)}
              onClick={() => use(item, true)}
            >
              <div className="jh-content">
                {item.kind === "image" ? (
                  thumbs[item.id] ? (
                    <img className="jh-thumb" src={thumbs[item.id]} alt="Imagem copiada" />
                  ) : (
                    <div className="jh-thumb jh-thumb-loading">Imagem</div>
                  )
                ) : (
                  <p className="jh-text">{item.preview}</p>
                )}
              </div>
              <div className="jh-meta">
                {item.pinned && (
                  <svg className="jh-pinned" viewBox="0 0 16 16" aria-label="Fixado" role="img">
                    <path d="M10 1.5 14.5 6l-2 .5-2.5 2.5.5 3-1.5 1.5L6 10.5 2.5 14 2 13.5 5.5 10 2.5 7 4 5.5l3 .5L9.5 3.5z" />
                  </svg>
                )}
                <span className="jh-source">{item.source || "desconhecido"}</span>
                <span className="jh-dot" aria-hidden="true">·</span>
                <span>{relativeTime(item.usedAt)}</span>
              </div>
              <div className="jh-actions">
                <button
                  type="button"
                  onMouseDown={keepFocus}
                  className="jh-btn"
                  aria-label={item.pinned ? "Desafixar" : "Fixar"}
                  title={item.pinned ? "Desafixar (Ctrl+P)" : "Fixar (Ctrl+P)"}
                  tabIndex={-1}
                  onClick={(e) => {
                    e.stopPropagation();
                    pin(item);
                  }}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path
                      d="M10 1.5 14.5 6l-2 .5-2.5 2.5.5 3-1.5 1.5L6 10.5 2.5 14 2 13.5 5.5 10 2.5 7 4 5.5l3 .5L9.5 3.5z"
                      fill={item.pinned ? "currentColor" : "none"}
                      stroke="currentColor"
                      strokeWidth="1.2"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  onMouseDown={keepFocus}
                  className="jh-btn"
                  aria-label="Remover"
                  title="Remover (Delete)"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.stopPropagation();
                    remove(item);
                  }}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path
                      d="M4 4l8 8M12 4l-8 8"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <footer className="jh-footer">
        <span className="jh-keys">
          <kbd>Enter</kbd> colar · <kbd>Shift+Enter</kbd> copiar · <kbd>Ctrl+P</kbd> fixar ·{" "}
          <kbd>Del</kbd> remover (com busca: <kbd>Shift+Del</kbd>)
        </span>
        {confirmClear ? (
          <span className="jh-confirm">
            Limpar? Fixados ficam.
            <button type="button"
                  onMouseDown={keepFocus} className="jh-link jh-danger" onClick={clear}>
              Sim
            </button>
            <button
              type="button"
                  onMouseDown={keepFocus}
              className="jh-link"
              onClick={() => {
                setConfirmClear(false);
                focusSearch();
              }}
            >
              Não
            </button>
          </span>
        ) : (
          <button
            type="button"
                  onMouseDown={keepFocus}
            className="jh-link"
            disabled={items.length === 0}
            onClick={() => setConfirmClear(true)}
          >
            Limpar
          </button>
        )}
      </footer>
    </div>
  );
}
