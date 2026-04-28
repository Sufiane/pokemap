// ────────────────────────────────────────────────────────────────────────────
// Timeouts and paths
// ────────────────────────────────────────────────────────────────────────────

export const DEBUG_DIR = "data/debug";
export const NAV_TIMEOUT_MS = 30_000;
export const SAVE_BUTTON_TIMEOUT_MS = 15_000;

// ────────────────────────────────────────────────────────────────────────────
// FlowError
// ────────────────────────────────────────────────────────────────────────────

export class FlowError extends Error {
  constructor(
    public reason: string,
    message?: string,
  ) {
    super(message ?? reason);

    this.name = "FlowError";
  }
}

// ────────────────────────────────────────────────────────────────────────────
// Context-destroyed guard
// ────────────────────────────────────────────────────────────────────────────

export function isContextDestroyed(e: unknown): boolean {
  return /Execution context was destroyed|Target closed|Cannot find context|detached Frame|Frame got detached|Session closed/i.test(
    String(e),
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Multilingual labels and regexes
// ────────────────────────────────────────────────────────────────────────────

export const SAVE_LABELS = [
  // Unsaved
  "Save",
  "Enregistrer",
  "Speichern",
  "Guardar",
  "Salva",
  "Salvar",
  "保存",
  "저장",
  // Saved
  "Saved",
  "Enregistré",
  "Enregistrée",
  "Gespeichert",
  "Guardado",
  "Salvato",
  "Salvado",
  "保存済み",
  "저장됨",
];

export const SAVE_LABEL_REGEX = new RegExp(`^(${SAVE_LABELS.join("|")})(\\b|$|\\s)`, "i");

export const NEW_LIST_LABELS = [
  "New list",
  "+ New list",
  "Nouvelle liste",
  "Neue Liste",
  "Nueva lista",
  "Nuova lista",
  "Nova lista",
  "新しいリスト",
  "새 목록",
];

export const NEW_LIST_REGEX = /new list|nouvelle liste|neue liste|nueva lista|新しいリスト|새 목록/i;

export const CREATE_LABELS = ["Create", "Save", "Créer", "Erstellen", "Crear", "Crea", "Criar", "作成", "만들기"];

export const CREATE_REGEX = /^(Create|Save|Créer|Erstellen|Crear|Crea|Criar|作成|만들기)$/i;

export const ACCOUNT_REGEX = /Google Account|Compte Google|Google アカウント|Cuenta de Google/i;
