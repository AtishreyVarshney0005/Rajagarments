import { useEffect, useState } from "react";
import { ImagePlus, UploadCloud } from "lucide-react";
import hangerAnimation from "../assets/ai-hanger-collection.webp";
import { uploadAdminAiHangerMedia } from "../adminApi.js";
import "./AdminHangerMediaManager.css";

function isGif(file) {
  return file.type === "image/gif" || /\.gif$/i.test(file.name);
}

function isSupportedAnimation(file) {
  return isGif(file) || /\.(mp4|webm)$/i.test(file.name) ||
    ["video/mp4", "video/webm"].includes(file.type);
}

export default function AdminHangerMediaManager({ media, onMediaChange }) {
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!file) {
      setPreviewUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const selectFile = (event) => {
    const selected = event.target.files?.[0] || null;
    event.target.value = "";
    setError("");
    setNotice("");
    if (!selected) return;
    setFile(null);
    const maxSize = isGif(selected) ? 8 * 1024 * 1024 : 25 * 1024 * 1024;
    if (!isSupportedAnimation(selected)) {
      setError("Choose a GIF, MP4, or WebM animation.");
    } else if (selected.size > maxSize) {
      setError(`This file is larger than ${maxSize / 1024 / 1024} MB.`);
    } else {
      setFile(selected);
    }
  };

  const upload = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await uploadAdminAiHangerMedia(file);
      onMediaChange(result.media);
      setFile(null);
      setNotice("Background removed and hanger animation updated.");
    } catch (uploadError) {
      setError(uploadError.message || "The animation could not be processed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="admin-panel admin-hanger-panel">
      <div className="admin-panel-heading">
        <div>
          <h2>AI hanger animation</h2>
          <p>Upload an animation; the background is removed on this server before it is saved.</p>
        </div>
      </div>
      <div className="admin-hanger-manager">
        <div className="admin-hanger-preview">
          {file && !isGif(file) ? (
            <video src={previewUrl} muted autoPlay loop playsInline aria-label="Selected animation preview" />
          ) : (
            <img src={previewUrl || media || hangerAnimation} alt="Current AI hanger animation preview" />
          )}
        </div>
        <div className="admin-hanger-controls">
          <p>GIF, MP4, or WebM · GIF up to 8 MB, video up to 25 MB · 15 seconds maximum</p>
          <label className="admin-secondary-button admin-hanger-file-button">
            <ImagePlus size={17} aria-hidden="true" />
            {file ? file.name : "Choose animation"}
            <input
              type="file"
              accept=".gif,.mp4,.webm,image/gif,video/mp4,video/webm"
              onChange={selectFile}
              disabled={busy}
            />
          </label>
          <button
            className="admin-primary-button"
            type="button"
            onClick={upload}
            disabled={!file || busy}
          >
            <UploadCloud size={17} aria-hidden="true" />
            {busy ? "Removing background..." : "Remove background & update"}
          </button>
          {error && <p className="admin-form-error" role="alert">{error}</p>}
          {notice && <p className="admin-hanger-notice" role="status">{notice}</p>}
          {busy && <p className="admin-hanger-progress" role="status">Processing locally can take a few minutes for a longer animation.</p>}
        </div>
      </div>
    </section>
  );
}
