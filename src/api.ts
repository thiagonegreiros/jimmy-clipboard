// Contrato entre o frontend e os comandos Tauri em src-tauri/src/commands.rs.
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export type ItemKind = "text" | "image";

export interface HistoryItem {
  id: number;
  kind: ItemKind;
  /** Primeiros 500 caracteres do texto; null para imagem. */
  preview: string | null;
  /** wm_class do app de origem, pode ser vazio. */
  source: string;
  pinned: boolean;
  /** Epoch em milissegundos. */
  createdAt: number;
  usedAt: number;
}

export const listHistory = (query: string) =>
  invoke<HistoryItem[]>("list_history", { query });

/** PNG da imagem do item, em bytes. */
export const readImage = async (id: number) =>
  new Uint8Array(await invoke<ArrayBuffer>("read_image", { id }));

/** Esconde o histórico e põe o item no clipboard; com paste=true também cola no app anterior. */
export const useItem = (id: number, paste: boolean) =>
  invoke<void>("use_item", { id, paste });

export const deleteItem = (id: number) => invoke<void>("delete_item", { id });
export const togglePin = (id: number) => invoke<void>("toggle_pin", { id });
export const clearHistory = () => invoke<void>("clear_history");

/** Esconde a janela atual ("history" ou "capture"). */
export const hideWindow = (label: "history" | "capture") =>
  invoke<void>("hide_window", { label });

/** PNG do print congelado, em bytes. */
export const readCapture = async (path: string) =>
  new Uint8Array(await invoke<ArrayBuffer>("read_capture", { path }));

/**
 * Caminho do print aberto que ainda não terminou, ou null. Chame ao montar, depois de registrar
 * onCaptureOpen: se o app acabou de subir por causa do print, o evento pode ter saído antes.
 * Ignore se for o mesmo caminho que já está carregado.
 */
export const pendingCapture = () => invoke<string | null>("pending_capture");

/** Põe a janela de captura em tela cheia e a mostra. Chamar depois que a imagem carregou. */
export const presentCapture = () => invoke<void>("present_capture");

/**
 * Entrega o recorte final. action "copy": clipboard + histórico; "save": grava em
 * ~/Pictures/Screenshots e devolve o caminho; "save_path": grava como "save" e põe o caminho
 * absoluto do arquivo no clipboard (texto). "cancel": png vazio. Sempre esconde a janela
 * e apaga o PNG temporário.
 */
export const finishCapture = (
  png: Uint8Array,
  action: "copy" | "save" | "save_path" | "cancel",
) =>
  invoke<string | null>("finish_capture", png, { headers: { action } });

/** Eventos emitidos pelo Rust. */
export const onHistoryOpen = (cb: () => void): Promise<UnlistenFn> =>
  listen("history:open", () => cb());
export const onHistoryChanged = (cb: () => void): Promise<UnlistenFn> =>
  listen("history:changed", () => cb());
export const onCaptureOpen = (cb: (path: string) => void): Promise<UnlistenFn> =>
  listen<{ path: string }>("capture:open", (e) => cb(e.payload.path));

// --- Instalador (janela "welcome", só no modo boas-vindas do AppImage) ---

export type InstallState = "not_installed" | "same_version" | "other_version" | "unsupported";

export interface InstallStatus {
  state: InstallState;
  /** Versão deste AppImage, ex. "0.1.0". */
  runningVersion: string;
  /** Versão registrada em install.json, ou null. */
  installedVersion: string | null;
  /** Em "unsupported": o motivo em pt-BR, ex. "Sessão detectada: KDE (x11). O Jimmy Clipboard é feito para GNOME 50 no Wayland." */
  unsupportedReason: string | null;
  /** Valor atual de org.gnome.shell.keybindings toggle-message-tray, ex. ["<Super>v", "<Super>m"]. */
  messageTray: string[];
  /** Se o Super+V vai ser tirado da bandeja (está na lista hoje). */
  freesSuperV: boolean;
  /** Caminho de destino, ex. "/home/fulano/Applications/jimmy-clipboard.AppImage". */
  target: string;
}

export interface InstallStep {
  /** Texto do passo em pt-BR, ex. "Copiar o app para ~/Applications". */
  label: string;
  ok: boolean;
  /** Detalhe ou erro, pode ser vazio. */
  detail: string;
}

export interface InstallReport {
  ok: boolean;
  steps: InstallStep[];
  /** Se os arquivos da extensão mudaram (pede sair e entrar na sessão). */
  needsRelogin: boolean;
  /** Caminho do binário antigo dos scripts (~/.local/bin/jimmy-clipboard) se existir, senão null. */
  legacyBinary: string | null;
}

export const installStatus = () => invoke<InstallStatus>("install_status");
/** Instala ou atualiza. Nunca rejeita por um passo que falhou: o passo vem com ok=false. */
export const runInstall = () => invoke<InstallReport>("run_install");
/** Roda gnome-session-quit --logout (o GNOME pede confirmação). */
export const logout = () => invoke<void>("logout");
/** Encerra o processo (no modo boas-vindas não há mais nada rodando). */
export const quitApp = () => invoke<void>("quit_app");
