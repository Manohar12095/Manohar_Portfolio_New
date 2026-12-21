import { useRef, useState } from "react";
import { Copy, Database, Download, RotateCcw, ShieldAlert, Upload } from "lucide-react";
import { useContent } from "../context/ContentContext";
import { copyText } from "../lib/clipboard";

const MAX_IMPORT = 2 * 1024 * 1024; // 2 MB of text is far more than a portfolio needs

function Msg({ m }) {
  if (!m) return null;
  return (
    <p className={m.ok ? "adm-ok" : "adm-err"} role={m.ok ? "status" : "alert"}>
      {m.text}
    </p>
  );
}

/** A button that needs a second press to confirm. */
function ConfirmButton({ label, confirmLabel, onConfirm, icon }) {
  const [armed, setArmed] = useState(false);
  return armed ? (
    <span className="adm-inline">
      <button type="button" className="adm-btn adm-btn-danger" onClick={() => (onConfirm(), setArmed(false))}>
        {confirmLabel}
      </button>
      <button type="button" className="adm-btn" onClick={() => setArmed(false)}>
        Keep my data
      </button>
    </span>
  ) : (
    <button type="button" className="adm-btn" onClick={() => setArmed(true)}>
      {icon} {label}
    </button>
  );
}

export default function DataTools({ isSuperUser = false }) {
  const { adapter, exportDoc, importDoc, resetContent, resetThemes, dirty } = useContent();
  const [exportMsg, setExportMsg] = useState(null);
  const [importMsg, setImportMsg] = useState(null);
  const [paste, setPaste] = useState("");
  const [resetMsg, setResetMsg] = useState(null);
  const fileRef = useRef(null);

  if (!isSuperUser) {
    return (
      <div className="adm-access-denied-card" style={{ padding: "48px 24px", textAlign: "center", background: "rgba(15, 23, 42, 0.6)", borderRadius: "16px", border: "1px solid rgba(239, 68, 68, 0.25)", margin: "20px auto", maxWidth: "600px" }}>
        <ShieldAlert size={48} color="#ef4444" style={{ margin: "0 auto 16px", display: "block" }} />
        <h3 style={{ color: "#f87171", margin: "0 0 10px" }}>Access Restricted: Super User Only</h3>
        <p style={{ color: "var(--text-soft)", fontSize: "14px", lineHeight: "1.6", margin: 0 }}>
          Database configuration, database backups, and restore operations are strictly reserved for Manohar (Super User).
        </p>
      </div>
    );
  }

  /* ------------------------------- export ------------------------------- */
  const json = () => JSON.stringify(exportDoc(), null, 2);

  function download() {
    if (!isSuperUser) {
      alert("Access Restricted: Only the Super User can download database backups.");
      return;
    }
    const url = URL.createObjectURL(new Blob([json()], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `portfolio-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExportMsg({ ok: true, text: "Backup downloaded." });
  }
  async function copy() {
    if (!isSuperUser) {
      alert("Access Restricted: Only the Super User can copy database data.");
      return;
    }
    try {
      const ok = await copyText(json());
      if (!ok) throw new Error("copy failed");
      setExportMsg({ ok: true, text: "Copied to the clipboard." });
    } catch {
      setExportMsg({ ok: false, text: "This browser blocked copying. Use Download instead." });
    }
  }

  /* ------------------------------- import ------------------------------- */
  function run(text) {
    if (text.length > MAX_IMPORT) return setImportMsg({ ok: false, text: "That file is too large to be a portfolio backup." });
    let raw;
    try {
      raw = JSON.parse(text);
    } catch {
      return setImportMsg({ ok: false, text: "That is not valid JSON. Use a file made by “Download backup”." });
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || (!raw.content && !raw.themes)) {
      return setImportMsg({ ok: false, text: "This file does not look like a portfolio backup (no content or themes found)." });
    }
    importDoc(raw);
    setPaste("");
    setImportMsg({ ok: true, text: "Imported. Anything missing or invalid was repaired. Check the site, then press Save to keep it." });
  }
  function onFile(e) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > MAX_IMPORT) return setImportMsg({ ok: false, text: "That file is too large to be a portfolio backup." });
    const r = new FileReader();
    r.onload = () => run(String(r.result || ""));
    r.onerror = () => setImportMsg({ ok: false, text: "Could not read that file." });
    r.readAsText(f);
  }

  const size = typeof adapter.sizeKb === "function" ? adapter.sizeKb() : null;

  return (
    <div className="adm-data">
      <section className="adm-block" aria-labelledby="d-store">
        <h3 className="adm-block-title" id="d-store">
          <Database size={17} /> Where your data is saved
        </h3>
        <p>
          <strong>{adapter.name || "Custom storage"}</strong>
          {size !== null && <> · {size} KB saved</>}
        </p>
        {adapter.local ? (
          <p className="adm-help">
            Right now everything is saved in this browser only, so another device or browser will show the default content until you import a backup
            or connect a database. The saved data is plain text plus image and video links, so it fits a database table easily. See{" "}
            <code>docs/DATABASE.md</code>.
          </p>
        ) : (
          <p className="adm-help">
            Your content is saved through a connected database. It stores only text and image or video links. Use “Back up” below before big changes.
          </p>
        )}
        {dirty && <p className="adm-warn">You have unsaved changes. Press Save at the top to store them.</p>}
      </section>

      <section className="adm-block" aria-labelledby="d-export">
        <h3 className="adm-block-title" id="d-export">
          <Download size={17} /> Back up
        </h3>
        <p className="adm-help">Downloads everything on this screen: content, section order and your custom themes. Keep a copy before big changes.</p>
        <div className="adm-inline">
          <button type="button" className="adm-btn adm-btn-primary" onClick={download}>
            <Download size={16} /> Download backup
          </button>
          <button type="button" className="adm-btn" onClick={copy}>
            <Copy size={16} /> Copy as text
          </button>
        </div>
        <Msg m={exportMsg} />
      </section>

      <section className="adm-block" aria-labelledby="d-import">
        <h3 className="adm-block-title" id="d-import">
          <Upload size={17} /> Restore from a backup
        </h3>
        <p className="adm-help">Replaces what you see now. Nothing is saved until you press Save, so you can look first and press Discard to undo.</p>
        <div className="adm-inline">
          <input ref={fileRef} type="file" accept="application/json,.json" onChange={onFile} hidden aria-label="Choose a backup file" />
          <button type="button" className="adm-btn" onClick={() => fileRef.current?.click()}>
            <Upload size={16} /> Choose backup file
          </button>
        </div>
        <label htmlFor="d-paste" className="adm-label-sm">
          Or paste the backup text
        </label>
        <textarea id="d-paste" rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder='{ "version": 1, "content": { … } }' spellCheck={false} />
        <div className="adm-inline">
          <button type="button" className="adm-btn" disabled={!paste.trim()} onClick={() => run(paste)}>
            Import pasted text
          </button>
        </div>
        <Msg m={importMsg} />
      </section>

      <section className="adm-block" aria-labelledby="d-reset">
        <h3 className="adm-block-title" id="d-reset">
          <RotateCcw size={17} /> Reset
        </h3>
        <p className="adm-help">Goes back to the starting content from <code>src/data/content.js</code>. You still have to press Save, and “Discard” brings your old version back until then.</p>
        <div className="adm-inline">
          <ConfirmButton label="Reset all content" confirmLabel="Yes, reset content" onConfirm={() => (resetContent(), setResetMsg({ ok: true, text: "Content reset. Press Save to keep this, or Discard to undo." }))} />
          <ConfirmButton label="Reset themes" confirmLabel="Yes, reset themes" onConfirm={() => (resetThemes(), setResetMsg({ ok: true, text: "Themes reset (your custom themes are removed). Press Save to keep this, or Discard to undo." }))} />
        </div>
        <Msg m={resetMsg} />
      </section>

      <section className="adm-block adm-security" aria-labelledby="d-sec">
        <h3 className="adm-block-title" id="d-sec">
          <ShieldAlert size={17} /> Security &amp; Access Policy
        </h3>
        <ul className="adm-bullets">
          <li>Admin Portal and Personal Space are strictly protected by Supabase Email + Password authentication and PostgreSQL Row-Level Security (RLS).</li>
          <li>Local browser passcodes have been permanently disabled.</li>
          <li>Only Manohar (Super User) can access Personal Space, User Control, Telemetry, and Database Backups.</li>
          <li>Never put database passwords or API service secrets into public portfolio text fields.</li>
        </ul>
      </section>
    </div>
  );
}
