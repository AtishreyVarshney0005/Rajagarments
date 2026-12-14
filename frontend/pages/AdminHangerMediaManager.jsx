import { useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Trash2, UploadCloud } from "lucide-react";
import {
  deleteAdminAiHangerMedia,
  saveAdminAiHangerMediaOrder,
  uploadAdminAiHangerMedia,
} from "../adminApi.js";
import "./AdminHangerMediaManager.css";

const MAX_HANGER_GIF_BYTES = 8 * 1024 * 1024;
const MAX_HANGER_GIFS = 10;

function isGif(file) {
  return file.type === "image/gif" || /\.gif$/i.test(file.name);
}

export default function AdminHangerMediaManager({ media = [], onMediaChange }) {
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const runAction = async (action, successMessage) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await action();
      onMediaChange(result.media);
      setNotice(successMessage);
      return true;
    } catch (actionError) {
      setError(actionError.message || "The hanger GIF could not be updated.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const selectFiles = (event) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    setError("");
    setNotice("");
    setFiles([]);
    if (!selected.length) return;
    if (selected.length + media.length > MAX_HANGER_GIFS) {
      setError(`The hanger section can contain up to ${MAX_HANGER_GIFS} GIFs.`);
    } else if (selected.some((file) => !isGif(file))) {
      setError("Choose GIF files only. Static images and videos are not supported.");
    } else if (selected.some((file) => file.size > MAX_HANGER_GIF_BYTES)) {
      setError("Each GIF must be no larger than 8 MB.");
    } else {
      setFiles(selected);
    }
  };

  const upload = async () => {
    if (!files.length || busy) return;
    const uploaded = await runAction(
      () => uploadAdminAiHangerMedia(files),
      `${files.length} hanger ${files.length === 1 ? "GIF was" : "GIFs were"} uploaded.`,
    );
    if (uploaded) setFiles([]);
  };

  const replace = (gif, event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!isGif(file)) {
      setError("Choose a GIF file. Static images and videos are not supported.");
    } else if (file.size > MAX_HANGER_GIF_BYTES) {
      setError("Each GIF must be no larger than 8 MB.");
    } else {
      runAction(
        () => uploadAdminAiHangerMedia([file], gif.id),
        "Hanger GIF replaced.",
      );
    }
  };

  const remove = (gif) => {
    if (!window.confirm("Delete this hanger GIF?")) return;
    runAction(() => deleteAdminAiHangerMedia(gif.id), "Hanger GIF deleted.");
  };

  const move = (index, offset) => {
    const next = [...media];
    const target = index + offset;
    [next[index], next[target]] = [next[target], next[index]];
    runAction(
      () => saveAdminAiHangerMediaOrder(next.map((gif) => gif.id)),
      "Hanger GIF order saved.",
    );
  };

  return (
    <section className="admin-panel admin-hanger-panel">
      <div className="admin-panel-heading">
        <div>
          <h2>Hanger GIFs</h2>
          <p>Upload GIF animations to display on the storefront. Add up to 10 GIFs, each up to 8 MB.</p>
        </div>
      </div>
      <div className="admin-hanger-manager">
        <div className="admin-hanger-controls">
          <label className="admin-secondary-button admin-hanger-file-button">
            <ImagePlus size={17} aria-hidden="true" />
            {files.length ? `${files.length} GIF${files.length === 1 ? "" : "s"} selected` : "Choose GIFs"}
            <input
              type="file"
              accept=".gif,image/gif"
              multiple
              onChange={selectFiles}
              disabled={busy || media.length >= MAX_HANGER_GIFS}
            />
          </label>
          {files.length > 0 && (
            <p className="admin-hanger-selected-files">{files.map((file) => file.name).join(", ")}</p>
          )}
          <button
            className="admin-primary-button"
            type="button"
            onClick={upload}
            disabled={!files.length || busy}
          >
            <UploadCloud size={17} aria-hidden="true" />
            {busy ? "Saving..." : "Upload GIFs"}
          </button>
          {error && <p className="admin-form-error" role="alert">{error}</p>}
          {notice && <p className="admin-hanger-notice" role="status">{notice}</p>}
          {media.length >= MAX_HANGER_GIFS && <p>Maximum of {MAX_HANGER_GIFS} GIFs reached.</p>}
        </div>
        {media.length ? (
          <div className="admin-hanger-list">
            {media.map((gif, index) => (
              <article className="admin-hanger-item" key={gif.id}>
                <div className="admin-hanger-preview">
                  <img src={gif.url} alt={`Hanger GIF ${index + 1} preview`} />
                </div>
                <div className="admin-hanger-item-actions">
                  <span>GIF {index + 1}</span>
                  <label className="admin-secondary-button" aria-label={`Replace GIF ${index + 1}`}>
                    Replace
                    <input
                      type="file"
                      accept=".gif,image/gif"
                      onChange={(event) => replace(gif, event)}
                      disabled={busy}
                    />
                  </label>
                  <button
                    className="admin-secondary-button"
                    type="button"
                    onClick={() => move(index, -1)}
                    disabled={busy || index === 0}
                    aria-label={`Move GIF ${index + 1} up`}
                  >
                    <ArrowUp size={16} aria-hidden="true" />
                  </button>
                  <button
                    className="admin-secondary-button"
                    type="button"
                    onClick={() => move(index, 1)}
                    disabled={busy || index === media.length - 1}
                    aria-label={`Move GIF ${index + 1} down`}
                  >
                    <ArrowDown size={16} aria-hidden="true" />
                  </button>
                  <button
                    className="admin-secondary-button"
                    type="button"
                    onClick={() => remove(gif)}
                    disabled={busy}
                    aria-label={`Delete GIF ${index + 1}`}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="admin-hanger-empty" role="status">
            No hanger GIFs uploaded. Choose GIFs to add them to the storefront.
          </div>
        )}
      </div>
    </section>
  );
}
