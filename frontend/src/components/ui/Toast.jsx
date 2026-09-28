import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import IconButton from "./IconButton";

const ToastContext = createContext(null);

/**
 * Wrap the app once in <ToastProvider>. Then in any component:
 *   const toast = useToast();
 *   toast("Advisor added. Email sent.");            // success
 *   toast("Could not save term", { tone: "danger" });
 * Messages are past tense and short. Auto-dismiss after 4 s.
 * Blocking errors inside a form should be an <Alert>, not a toast.
 */
export function ToastProvider({ children, duration = 4000 }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const show = useCallback(
    (message, { tone = "success", icon } = {}) => {
      const id = nextId.current++;
      setToasts((list) => [...list, { id, message, tone, icon }]);
      setTimeout(() => dismiss(id), duration);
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
          <Toast key={t.id} message={t.message} tone={t.tone} icon={t.icon} onClose={() => dismiss(t.id)} />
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

export default function Toast({ message, tone = "success", icon, onClose }) {
  return (
    <div className={`ot-toast${tone === "danger" ? " ot-toast--danger" : ""}`} role="status">
      <Icon name={icon ?? (tone === "danger" ? "alert" : "checkCircle")} size={17} />
      <span>{message}</span>
      {onClose && <IconButton icon="x" label="Dismiss" onClick={onClose} />}
    </div>
  );
}
