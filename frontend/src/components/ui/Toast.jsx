import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import IconButton from "./IconButton";

const ToastContext = createContext(null);

/**
 * Wrap the app once in <ToastProvider>. Then in any component:
 *   const toast = useToast();
 *   toast("Advisor added. Email sent.");            // success
 *   toast("Could not save term", { tone: "danger" });
 *   toast("Opened read-only", { id: "schedule-view-only" }); // optional id: ignored while one with that id shows
 * Optional: { action: { label: "Undo", onClick } } adds a text button that runs onClick and closes the toast; { duration: 8000 } (ms)
 * keeps it longer. Messages are past tense and short. Auto-dismiss after 4 s.
 * Blocking errors inside a form should be an <Alert>, not a toast.
 */
export function ToastProvider({ children, duration = 4000 }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);
  const shown = useRef(new Set()); // ids (the optional `id` option) of the toasts on screen

  const dismiss = useCallback(
    (id) =>
      setToasts((list) => {
        const gone = list.find((t) => t.id === id);
        if (gone?.key) shown.current.delete(gone.key);
        return list.filter((t) => t.id !== id);
      }),
    []
  );

  const show = useCallback(
    // key (optional, the `id` option): a second toast with the same key is ignored while the first one shows
    (message, { tone = "success", icon, id: key, action, duration: own } = {}) => {
      if (key) {
        if (shown.current.has(key)) return null;
        shown.current.add(key);
      }
      const id = nextId.current++;
      setToasts((list) => [...list, { id, key, message, tone, icon, action }]);
      setTimeout(() => dismiss(id), own ?? duration);
      return id;
    },
    [dismiss, duration]
  );

  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="ot-toasts" aria-live="polite">
        {toasts.map((t) => (
          <Toast key={t.id} message={t.message} tone={t.tone} icon={t.icon} action={t.action} onClose={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}

export default function Toast({ message, tone = "success", icon, action, onClose }) {
  return (
    <div className={`ot-toast${tone === "danger" ? " ot-toast--danger" : ""}`} role="status">
      <Icon name={icon ?? (tone === "danger" ? "alert" : "checkCircle")} size={17} />
      <span>{message}</span>
      {action && (
        <button
          type="button"
          className="ot-toast__action"
          onClick={() => {
            action.onClick?.();
            onClose?.();
          }}
        >
          {action.label}
        </button>
      )}
      {onClose && <IconButton icon="x" label="Dismiss" onClick={onClose} />}
    </div>
  );
}
