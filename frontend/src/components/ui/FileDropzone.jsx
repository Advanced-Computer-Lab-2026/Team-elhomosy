import { useRef, useState } from "react";
import Icon from "./Icon";
import Button from "./Button";

/**
 * Drag-and-drop or Browse for one file (CSV import, Req 128).
 * onFile(file) gets the File object; show validation results in an <Alert> under it.
 */
export default function FileDropzone({ accept = ".csv", fileName, meta, onFile }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const take = (file) => file && onFile?.(file);

  return (
    <div
      className="ot-dropzone"
      style={dragging ? { borderColor: "var(--primary)", background: "var(--accent-soft)" } : undefined}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        take(e.dataTransfer.files?.[0]);
      }}
    >
      <Icon name="file" size={28} />
      <div style={{ flex: 1 }}>
        <div className="ot-dropzone__name">{fileName ?? `Drop a ${accept.replace(".", "").toUpperCase()} file here`}</div>
        <div className="ot-dropzone__meta">{meta ?? "or choose one from your computer"}</div>
      </div>
      <input ref={inputRef} type="file" accept={accept} hidden onChange={(e) => take(e.target.files?.[0])} />
      <Button onClick={() => inputRef.current?.click()}>{fileName ? "Replace file" : "Browse"}</Button>
    </div>
  );
}
