import { useEffect, useState } from "react";
import {
  CircleAlert,
  ImagePlus,
  Images,
  Link2,
  Plus,
  Replace,
  Trash2,
  Upload,
  X,
} from "lucide-react";

const MAX_CAROUSEL_SLIDES = 8;

function CarouselSlideEditor({ slide, onClose, onSave }) {
  const [sourceType, setSourceType] = useState(slide?.sourceType || "url");
  const [imageUrl, setImageUrl] = useState(
    slide?.sourceType === "url" && /^https?:\/\//i.test(slide.image)
      ? slide.image
      : "",
  );
  const [imageFile, setImageFile] = useState(null);
  const [uploadPreview, setUploadPreview] = useState("");
  const [preview, setPreview] = useState(slide?.image || "");
  const [alt, setAlt] = useState(slide?.alt || "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => () => {
    if (uploadPreview) URL.revokeObjectURL(uploadPreview);
  }, [uploadPreview]);

  const selectImage = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setError("Choose an image no larger than 8 MB.");
      event.target.value = "";
      return;
    }
    if (!["image/avif", "image/gif", "image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPEG, PNG, WebP, GIF, or AVIF image.");
      event.target.value = "";
      return;
    }

    if (uploadPreview) URL.revokeObjectURL(uploadPreview);
    const filePreview = URL.createObjectURL(file);
    setImageFile(file);
    setUploadPreview(filePreview);
    setPreview(filePreview);
    setError("");
  };

  const submit = async (event) => {
    event.preventDefault();
    const description = alt.trim();
    if (!description) {
      setError("Add a short description for accessibility.");
      return;
    }

    let image;
    let imageBlob;
    if (sourceType === "url") {
      try {
        const parsedUrl = new URL(imageUrl.trim());
        if (!["http:", "https:"].includes(parsedUrl.protocol)) {
          throw new Error("Unsupported image URL protocol.");
        }
        image = parsedUrl.href;
      } catch {
        setError("Enter a valid http or https image URL.");
        return;
      }
    } else {
      imageBlob = imageFile || slide?.imageBlob;
      if (!imageBlob && !(slide?.sourceType === "upload" && slide.image.startsWith("/uploads/"))) {
        setError("Choose an image file from your computer.");
        return;
      }
      image = imageFile ? uploadPreview : slide.image;
    }

    const nextSlide = {
      ...(slide || {
        id: `carousel-${Date.now()}`,
        eyebrow: "THE RAJA COLLECTION",
        title: "Discover your",
        emphasis: "next favourite.",
        description: "Find a style for every occasion in the Raja collection.",
        cta: "Explore all styles",
        href: "/products?all=1",
        badge: `Collection ${Date.now()}`,
        copySide: "right",
        mobilePosition: "50%",
      }),
      image,
      imageBlob,
      sourceType,
      alt: description,
    };

    setSaving(true);
    try {
      const saved = await onSave(nextSlide);
      if (saved) onClose();
      else setError("Carousel changes could not be saved. Please try again.");
    } catch (saveError) {
      setError(saveError.message || "Carousel changes could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="admin-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        className="admin-product-modal admin-carousel-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-carousel-dialog-title"
      >
        <div className="admin-modal-heading">
          <div>
            <span className="admin-overline">{slide ? "HOMEPAGE CAROUSEL" : "NEW CAROUSEL IMAGE"}</span>
            <h2 id="admin-carousel-dialog-title">{slide ? "Change image" : "Add an image"}</h2>
          </div>
          <button type="button" className="admin-icon-button" aria-label="Close dialog" onClick={onClose} disabled={saving}>
            <X size={20} />
          </button>
        </div>

        <form className="admin-product-form admin-carousel-form" onSubmit={submit}>
          <div className="admin-carousel-source-tabs" role="group" aria-label="Image source">
            <button
              type="button"
              className={sourceType === "url" ? "is-selected" : ""}
              aria-pressed={sourceType === "url"}
              onClick={() => {
                setSourceType("url");
                setPreview(imageUrl || slide?.image || "");
                setError("");
              }}
            >
              <Link2 size={17} /> Image URL
            </button>
            <button
              type="button"
              className={sourceType === "upload" ? "is-selected" : ""}
              aria-pressed={sourceType === "upload"}
              onClick={() => {
                setSourceType("upload");
                setPreview(imageFile ? uploadPreview : slide?.image || "");
                setError("");
              }}
            >
              <Upload size={17} /> Upload image
            </button>
          </div>

          {sourceType === "url" ? (
            <label>
              Image URL
              <input
                type="url"
                value={imageUrl}
                onChange={(event) => {
                  setImageUrl(event.target.value);
                  setPreview(event.target.value);
                  setError("");
                }}
                placeholder="https://example.com/image.jpg"
                aria-label="Image URL"
                required
              />
            </label>
          ) : (
            <label>
              Choose an image
              <span className="admin-carousel-file-picker">
                <Upload size={19} />
                <strong>{imageFile?.name || "Browse files on your computer"}</strong>
                <small>Image files only</small>
                <input type="file" accept=".avif,.gif,.jpg,.jpeg,.png,.webp,image/avif,image/gif,image/jpeg,image/png,image/webp" onChange={selectImage} aria-label="Upload an image from your computer" />
              </span>
            </label>
          )}

          <div className="admin-carousel-preview">
            {preview ? <img src={preview} alt="Carousel image preview" /> : <ImagePlus size={27} />}
          </div>

          <label>
            Image description
            <input
              value={alt}
              onChange={(event) => { setAlt(event.target.value); setError(""); }}
              maxLength="160"
              placeholder="Describe the image for shoppers"
              aria-label="Image description"
              required
            />
          </label>

          {error && <p className="admin-form-error" role="alert">{error}</p>}
          <div className="admin-modal-actions">
            <button type="button" className="admin-secondary-button" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="admin-primary-button" disabled={saving}>
              {saving ? "Saving…" : slide ? "Save image" : "Add to carousel"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default function CarouselManager({ slides, onSlidesChange }) {
  const [editingSlide, setEditingSlide] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [notice, setNotice] = useState("");

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingSlide(null);
  };

  const openAddDialog = () => {
    if (slides.length >= MAX_CAROUSEL_SLIDES) {
      setNotice("The homepage carousel is at its 8-image limit. Remove an image before adding another.");
      return;
    }
    setNotice("");
    setEditingSlide(null);
    setDialogOpen(true);
  };

  const saveSlide = async (nextSlide) => {
    const exists = slides.some((slide) => slide.id === nextSlide.id);
    if (!exists && slides.length >= MAX_CAROUSEL_SLIDES) {
      setNotice("The homepage carousel cannot contain more than 8 images.");
      return false;
    }
    const nextSlides = exists
      ? slides.map((slide) => slide.id === nextSlide.id ? nextSlide : slide)
      : [...slides, nextSlide];
    try {
      const saved = await onSlidesChange(nextSlides);
      if (saved) setNotice(exists ? "Carousel image updated." : "Image added to the homepage carousel.");
      else setNotice("Carousel changes could not be saved. Please try again.");
      return saved;
    } catch (saveError) {
      console.error("Could not save carousel image.", saveError);
      setNotice(`Carousel changes could not be saved: ${saveError.message || "Please try again."}`);
      throw saveError;
    }
  };

  const removeSlide = async (slide) => {
    if (slides.length <= 1) {
      setNotice("Keep at least one image in the homepage carousel.");
      return;
    }
    if (!window.confirm("Remove this image from the homepage carousel?")) return;
    try {
      if (await onSlidesChange(slides.filter((item) => item.id !== slide.id))) {
        setNotice("Image removed from the homepage carousel.");
      } else {
        setNotice("Carousel changes could not be saved. Please try again.");
      }
    } catch (saveError) {
      console.error("Could not remove carousel image.", saveError);
      setNotice("Carousel changes could not be saved. Please try again.");
    }
  };

  return (
    <section className="admin-carousel-manager">
      <div className="admin-page-heading">
        <div>
          <span className="admin-overline">STOREFRONT CONTENT</span>
          <h1>Homepage carousel<span>.</span></h1>
          <p>Add, replace, or remove the images shown on your storefront homepage.</p>
        </div>
        <button
          className="admin-primary-button"
          type="button"
          onClick={openAddDialog}
          disabled={slides.length >= MAX_CAROUSEL_SLIDES}
        >
          <Plus size={19} /> Add image
        </button>
      </div>

      <div className="admin-carousel-limit">
        <Images size={19} />
        <span><strong>{slides.length} of {MAX_CAROUSEL_SLIDES} images</strong><small>Maximum 8 homepage carousel images.</small></span>
        <span className="admin-carousel-limit-track" aria-hidden="true"><i style={{ width: `${(slides.length / MAX_CAROUSEL_SLIDES) * 100}%` }} /></span>
      </div>

      {notice && (
        <div className="admin-notice" role="status">
          <CircleAlert size={18} />
          <span>{notice}</span>
          {notice && <button type="button" aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={16} /></button>}
        </div>
      )}

      <div className="admin-carousel-grid">
        {slides.map((slide, index) => (
          <article className="admin-carousel-card" key={slide.id}>
            <div className="admin-carousel-card-image">
              <img src={slide.image} alt={slide.alt} loading="lazy" />
              <span>SLIDE {String(index + 1).padStart(2, "0")}</span>
            </div>
            <div className="admin-carousel-card-content">
              <div className="admin-carousel-card-info">
                <strong>{slide.badge || slide.alt}</strong>
                <span>{slide.sourceType === "upload" ? "Uploaded from computer" : "Image URL"}</span>
              </div>
              <div className="admin-carousel-card-actions">
                <button
                  type="button"
                  className="admin-secondary-button"
                  onClick={() => { setEditingSlide(slide); setDialogOpen(true); setNotice(""); }}
                >
                  <Replace size={17} /> Change
                </button>
                <button
                  type="button"
                  className="admin-carousel-remove"
                  onClick={() => removeSlide(slide)}
                  aria-label={`Delete carousel image ${index + 1}`}
                  disabled={slides.length <= 1}
                >
                  <Trash2 size={18} /> Delete
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      <p className="admin-carousel-footnote"><CircleAlert size={16} /> Carousel images are stored in the backend and shown to all storefront visitors. Uploaded image files are limited to 8 MB each.</p>

      {dialogOpen && (
        <CarouselSlideEditor
          key={editingSlide?.id || "new-carousel-slide"}
          slide={editingSlide}
          onClose={closeDialog}
          onSave={saveSlide}
        />
      )}
    </section>
  );
}
