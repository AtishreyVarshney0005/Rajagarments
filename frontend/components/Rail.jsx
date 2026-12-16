import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { gsap } from "gsap";
import { ArrowRight, ShoppingBag, X, Zap } from "lucide-react";
import { discount, fabricOf, inr, stockStatusFor } from "../data.js";
import { cropTransparentImage } from "../imageUtils.js";
import "./Rail.css";

const RAIL_HEIGHT = 3.392;
const HANGER_HANG_HEIGHT = RAIL_HEIGHT + 0.045;
const RAIL_LENGTH = 9.2;
const RAIL_SPACING = 1.32;

function createFabricGeometry(width, height) {
  const geometry = new THREE.PlaneGeometry(width, height, 20, 32);
  const positions = geometry.attributes.position;
  const baseDepth = new Float32Array(positions.count);
  const basePositions = new Float32Array(positions.count * 3);

  for (let vertex = 0; vertex < positions.count; vertex += 1) {
    const x = positions.getX(vertex) / (width / 2);
    const y = positions.getY(vertex) / (height / 2);
    const centerBulge = (1 - x * x) * 0.075;
    const softFold = Math.sin((y + 1) * Math.PI * 1.5) * (1 - Math.abs(x)) * 0.018;
    baseDepth[vertex] = centerBulge + softFold;
    positions.setZ(vertex, baseDepth[vertex]);
    basePositions[vertex * 3] = positions.getX(vertex);
    basePositions[vertex * 3 + 1] = positions.getY(vertex);
    basePositions[vertex * 3 + 2] = baseDepth[vertex];
  }

  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  return { geometry, baseDepth, basePositions };
}

export default function Rail({
  category,
  products = [],
  onClose,
  onShopAll,
  addToCart,
  buyNow,
}) {
  const railProducts = useMemo(
    () => products.filter((product) => (
      product.category === category && (product.images?.front || product.image)
    )),
    [category, products],
  );
  const canvasRef = useRef(null);
  const selectPieceRef = useRef(null);
  const activeIndexRef = useRef(null);
  const hoverIndexRef = useRef(-1);
  const scrollOffsetRef = useRef(0);
  const scrollLimitRef = useRef(0);
  const [isReady, setIsReady] = useState(false);
  const [renderError, setRenderError] = useState("");
  const [hoverIndex, setHoverIndex] = useState(-1);
  const [activeIndex, setActiveIndex] = useState(null);
  activeIndexRef.current = activeIndex;
  hoverIndexRef.current = hoverIndex;
  const activeProduct = activeIndex === null ? null : railProducts[activeIndex];
  const previewProduct = hoverIndex >= 0 ? railProducts[hoverIndex] : activeProduct;
  const previewStock = previewProduct ? stockStatusFor(previewProduct) : null;
  const previewFabric = previewProduct ? fabricOf(previewProduct) : "";
  const canPurchase = previewProduct &&
    Number.isFinite(previewProduct.price) &&
    previewProduct.price > 0;
  const previewDiscount = canPurchase && previewProduct.mrp > previewProduct.price
    ? discount(previewProduct)
    : 0;

  const createCartItem = (product) => ({
    ...product,
    size: product.sizes?.[0] || "One size",
    color: product.color,
    quantity: 1,
  });

  useEffect(() => {
    setActiveIndex(null);
    setHoverIndex(-1);
  }, [railProducts]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = canvas?.parentElement;
    if (!canvas || !stage) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
      });
    } catch (error) {
      console.error("Could not initialize the 3D clothing rail.", error);
      setRenderError("The 3D rail could not be displayed in this browser.");
      return undefined;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 2.1, 10.2);
    camera.lookAt(0, 1.12, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    const resources = [];
    const pieces = [];
    const entranceTimelines = [];
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const itemMeshes = [];
    let isMounted = true;
    let inView = false;
    let assetsReady = railProducts.length === 0;
    let settledRailImages = 0;
    let initialSequenceStarted = false;
    let initialSequenceComplete = false;
    const metal = new THREE.MeshStandardMaterial({
      color: 0xc4c8ce,
      metalness: 0.88,
      roughness: 0.22,
    });
    resources.push(metal);

    scene.add(new THREE.AmbientLight(0xffffff, 1.25));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
    keyLight.position.set(-3, 5, 6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0xc9d2df, 1.6);
    rimLight.position.set(4, 3, -3);
    scene.add(rimLight);

    const spacing = railProducts.length > 1 ? RAIL_SPACING : 0;
    const railLength = Math.max(
      RAIL_LENGTH,
      (railProducts.length - 1) * spacing + 2.4,
    );
    const rail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, railLength, 24),
      metal,
    );
    resources.push(rail.geometry);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, RAIL_HEIGHT, 0);
    scene.add(rail);

    const startX = -((railProducts.length - 1) * spacing) / 2;
    const textureLoader = new THREE.TextureLoader();
    const startEntranceSequence = () => {
      if (!isMounted || initialSequenceStarted || !inView || !assetsReady) return;
      initialSequenceStarted = true;

      if (!pieces.length) {
        initialSequenceComplete = true;
        return;
      }

      let completedPieces = 0;
      pieces.forEach((piece, index) => {
        const photo = itemMeshes[index];
        const timeline = gsap.timeline({
          delay: 0.35 + index * 0.36,
          onStart: () => {
            piece.userData.dropStartedAt = performance.now() / 1000;
          },
        });
        timeline
          .to(piece.position, {
            y: HANGER_HANG_HEIGHT - 0.055,
            duration: 0.82,
            ease: "power2.in",
          })
          .to(piece.position, {
            y: HANGER_HANG_HEIGHT + 0.04,
            duration: 0.18,
            ease: "power1.out",
          })
          .to(piece.position, {
            y: HANGER_HANG_HEIGHT,
            duration: 0.26,
            ease: "power2.out",
          });
        timeline.to(photo.userData, {
          unfold: 1,
          duration: 0.76,
          ease: "power3.out",
        }, 1.26);
        timeline.to(piece.userData, {
          frontFacing: 1,
          duration: 0.86,
          ease: "power2.inOut",
          onStart: () => {
            piece.userData.turnStartedAt = performance.now() / 1000;
          },
        }, 2.12);
        timeline.call(() => {
          piece.userData.landedAt = performance.now() / 1000;
        }, null, 1.26);
        timeline.eventCallback("onComplete", () => {
          completedPieces += 1;
          if (completedPieces === pieces.length) initialSequenceComplete = true;
        });
        entranceTimelines.push(timeline);
      });
    };
    const markRailImageSettled = () => {
      settledRailImages += 1;
      if (settledRailImages >= railProducts.length) {
        assetsReady = true;
        startEntranceSequence();
      }
    };

    startEntranceSequence();

    railProducts.forEach((product, index) => {
      const group = new THREE.Group();
      const baseX = startX + index * spacing;
      group.position.set(baseX, 7.35 + (index % 2) * 0.16, 0);
      group.rotation.y = Math.PI / 2;
      group.userData.baseX = baseX;
      group.userData.index = index;
      group.userData.frontFacing = 0;
      scene.add(group);
      pieces.push(group);

      const photoMaterial = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        alphaTest: 0.025,
        roughness: 0.82,
        metalness: 0.01,
      });
      resources.push(photoMaterial);
      const photo = new THREE.Mesh(
        new THREE.PlaneGeometry(1.7, 1.14),
        photoMaterial,
      );
      photo.position.set(0, -1.1, 0.035);
      photo.userData.index = index;
      photo.userData.unfold = 0.08;
      group.add(photo);
      itemMeshes.push(photo);
      resources.push(photo.geometry);

      const imageSource = product.images?.front || product.image;
      textureLoader.load(
        imageSource,
        (texture) => {
          if (!isMounted) {
            texture.dispose();
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
          if (product.hangerAsset) {
            try {
              const crop = cropTransparentImage(texture.image);
              const croppedTexture = new THREE.CanvasTexture(crop.canvas);
              croppedTexture.colorSpace = THREE.SRGBColorSpace;
              croppedTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
              photo.geometry.dispose();
              const fabric = createFabricGeometry(
                1.65 * crop.width / crop.height,
                1.65,
              );
              photo.geometry = fabric.geometry;
              photo.userData.baseDepth = fabric.baseDepth;
              photo.userData.basePositions = fabric.basePositions;
              resources.push(photo.geometry);
              photo.position.y = -0.825;
              photoMaterial.map = croppedTexture;
              resources.push(croppedTexture);
              texture.dispose();
            } catch (error) {
              console.error(`Could not prepare rail image for ${product.name}.`, error);
              setRenderError("Some collection images could not be prepared.");
              texture.dispose();
              markRailImageSettled();
              return;
            }
          } else {
            photo.geometry.dispose();
            const imageRatio = texture.image.width / texture.image.height;
            const fabric = createFabricGeometry(1.65 * imageRatio, 1.65);
            photo.geometry = fabric.geometry;
            photo.userData.baseDepth = fabric.baseDepth;
            photo.userData.basePositions = fabric.basePositions;
            photo.position.y = -0.825;
            resources.push(photo.geometry);
            photoMaterial.map = texture;
            resources.push(texture);
          }
          photoMaterial.needsUpdate = true;
          markRailImageSettled();
        },
        undefined,
        (error) => {
          if (!isMounted) return;
          console.error(`Could not load rail image for ${product.name}.`, error);
          setRenderError("Some collection images could not be loaded.");
          markRailImageSettled();
        },
      );
    });

    const resize = () => {
      const width = Math.max(stage.clientWidth, 1);
      const height = Math.max(stage.clientHeight, 1);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      const railDepth = rail.position.clone()
        .sub(camera.position)
        .dot(camera.getWorldDirection(new THREE.Vector3()));
      const visibleWidth = 2 * railDepth
        * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
        * camera.aspect;
      const contentHalfWidth = railProducts.length
        ? ((railProducts.length - 1) * spacing) / 2 + 1.2
        : 0;
      const nextScrollLimit = Math.max(0, contentHalfWidth - visibleWidth / 2);
      const currentPan = scrollOffsetRef.current - scrollLimitRef.current;
      const nextScrollOffset = THREE.MathUtils.clamp(
        currentPan,
        -nextScrollLimit,
        nextScrollLimit,
      ) + nextScrollLimit;
      scrollLimitRef.current = nextScrollLimit;
      scrollOffsetRef.current = nextScrollOffset;
    };
    resize();

    const focusPiece = (index) => {
      pieces.forEach((piece, pieceIndex) => {
        const isFocused = pieceIndex === index;
        const photo = itemMeshes[pieceIndex];
        gsap.to(piece.position, {
          x: piece.userData.baseX,
          y: HANGER_HANG_HEIGHT,
          z: isFocused ? 0.9 : 0,
          duration: 0.62,
          ease: "power3.out",
          overwrite: true,
        });
        gsap.to(piece.scale, {
          x: isFocused ? 1.2 : 1,
          y: isFocused ? 1.2 : 1,
          z: isFocused ? 1.2 : 1,
          duration: 0.62,
          ease: "power3.out",
          overwrite: true,
        });
        gsap.to(photo.material, {
          opacity: index === null || isFocused ? 1 : 0.7,
          duration: 0.32,
          overwrite: true,
        });
      });
    };

    const updatePointer = (event) => {
      if (!initialSequenceComplete) return;
      const bounds = canvas.getBoundingClientRect();
      pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
      pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(itemMeshes, false)[0];
      const nextIndex = hit ? hit.object.userData.index : -1;
      const previousIndex = hoverIndexRef.current;
      hoverIndexRef.current = nextIndex;
      setHoverIndex((current) => current === nextIndex ? current : nextIndex);
      canvas.dataset.hover = String(nextIndex);
      canvas.style.cursor = nextIndex >= 0 ? "pointer" : "default";
      if (nextIndex !== previousIndex) focusPiece(nextIndex >= 0 ? nextIndex : null);
    };
    const clearPointer = () => {
      if (!initialSequenceComplete) return;
      hoverIndexRef.current = -1;
      setHoverIndex(-1);
      canvas.dataset.hover = "-1";
      canvas.style.cursor = "default";
      focusPiece(activeIndexRef.current);
    };
    const handleClick = (event) => {
      if (!initialSequenceComplete) return;
      updatePointer(event);
      const hit = raycaster.intersectObjects(itemMeshes, false)[0];
      if (hit) selectPieceRef.current?.(hit.object.userData.index);
    };
    const handleKeyDown = (event) => {
      if (!initialSequenceComplete) return;
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        if (!railProducts.length) return;
        event.preventDefault();
        const direction = event.key === "ArrowRight" ? 1 : -1;
        const current = activeIndexRef.current ?? -1;
        selectPieceRef.current?.((current + direction + railProducts.length) % railProducts.length);
      } else if (event.key === "Enter" && railProducts.length) {
        event.preventDefault();
        selectPieceRef.current?.(
          hoverIndexRef.current >= 0 ? hoverIndexRef.current : activeIndexRef.current ?? 0,
        );
      } else if (event.key === "Escape") {
        selectPieceRef.current?.(null);
      }
    };

    const selectPiece = (index) => {
      if (index !== null && (index < 0 || index >= pieces.length)) return;
      if (index !== null && scrollLimitRef.current > 0) {
        const nextOffset = THREE.MathUtils.clamp(
          pieces[index].userData.baseX + scrollLimitRef.current,
          0,
          scrollLimitRef.current * 2,
        );
        scrollOffsetRef.current = nextOffset;
      }
      activeIndexRef.current = index;
      setActiveIndex(index);
      focusPiece(hoverIndexRef.current >= 0 ? hoverIndexRef.current : index);
    };
    selectPieceRef.current = selectPiece;

    let tickerActive = false;
    let previousTime = 0;
    const renderFrame = () => {
      const now = performance.now() / 1000;
      const delta = previousTime ? Math.min(now - previousTime, 0.05) : 0;
      previousTime = now;
      camera.position.x = scrollOffsetRef.current - scrollLimitRef.current;
      camera.lookAt(camera.position.x, 1.12, 0);
      pieces.forEach((piece, index) => {
        const isHovered = index === Number(canvas.dataset.hover);
        const isSelected = index === activeIndexRef.current;
        const turnAge = piece.userData.turnStartedAt === undefined
          ? null
          : now - piece.userData.turnStartedAt;
        const turnSwing = turnAge === null
          ? 0
          : Math.sin(turnAge * 9) * 0.035 * Math.exp(-turnAge * 3);
        piece.rotation.y = Math.PI / 2 * (1 - piece.userData.frontFacing);
        const dropAge = piece.userData.dropStartedAt === undefined
          ? null
          : now - piece.userData.dropStartedAt;
        const settlingAge = piece.userData.landedAt === undefined
          ? null
          : now - piece.userData.landedAt;
        const dropSwing = dropAge !== null && settlingAge === null
          ? Math.sin(dropAge * 7 + index) * 0.045
          : 0;
        const settlingSwing = settlingAge === null
          ? 0
          : Math.sin(settlingAge * 7.5 + index) * 0.13 * Math.exp(-settlingAge * 2.8);
        piece.rotation.z = dropSwing + settlingSwing + turnSwing +
          Math.sin(now * 0.9 + index * 0.8) * (isHovered || isSelected ? 0.02 : 0.012);
        const photo = itemMeshes[index];
        const positions = photo.geometry.attributes.position;
        const baseDepth = photo.userData.baseDepth;
        const basePositions = photo.userData.basePositions;
        if (baseDepth && basePositions) {
          const foldAmount = 1 - photo.userData.unfold;
          const geometryHeight = photo.geometry.parameters.height;
          for (let vertex = 0; vertex < positions.count; vertex += 1) {
            const baseX = basePositions[vertex * 3];
            const baseY = basePositions[vertex * 3 + 1];
            const x = baseX / (photo.geometry.parameters.width / 2);
            const y = baseY / (geometryHeight / 2);
            const fabricWeight = THREE.MathUtils.clamp((0.62 - y) / 0.9, 0, 1);
            const xFold = 1 - foldAmount * fabricWeight * 0.48;
            const foldedY = baseY + (geometryHeight / 2 - baseY) *
              foldAmount * fabricWeight;
            const fabricMotion = Math.max(0, Math.min(1, (0.7 - y) * 1.2));
            const wave = Math.sin(now * 1.8 + index * 0.7 + y * 3.4) *
              Math.sin((x + 1) * Math.PI / 2) * fabricMotion * 0.009;
            const crease = Math.sin(x * 13 + y * 5) * foldAmount * fabricWeight * 0.025;
            positions.setX(vertex, baseX * xFold);
            positions.setY(vertex, foldedY);
            positions.setZ(vertex, baseDepth[vertex] + wave + crease);
          }
          positions.needsUpdate = true;
          photo.geometry.computeVertexNormals();
        }
      });
      renderer.render(scene, camera);
    };
    const startRendering = () => {
      if (tickerActive || document.hidden) return;
      tickerActive = true;
      previousTime = 0;
      gsap.ticker.add(renderFrame);
    };
    const stopRendering = () => {
      if (!tickerActive) return;
      tickerActive = false;
      gsap.ticker.remove(renderFrame);
    };
    const visibilityObserver = "IntersectionObserver" in window
      ? new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        if (inView) {
          startRendering();
          startEntranceSequence();
        } else {
          stopRendering();
        }
      })
      : null;
    const handleVisibilityChange = () => {
      if (document.hidden || !inView) stopRendering();
      else startRendering();
    };
    const handleWheel = (event) => {
      if (scrollLimitRef.current <= 0) return;
      const delta = event.deltaX || event.deltaY;
      if (!delta) return;
      const maxOffset = scrollLimitRef.current * 2;
      const nextOffset = THREE.MathUtils.clamp(
        scrollOffsetRef.current + delta * 0.008,
        0,
        maxOffset,
      );
      if (nextOffset === scrollOffsetRef.current) return;
      event.preventDefault();
      scrollOffsetRef.current = nextOffset;
    };

    canvas.addEventListener("pointermove", updatePointer);
    stage.addEventListener("pointerleave", clearPointer);
    canvas.addEventListener("click", handleClick);
    canvas.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    stage.addEventListener("wheel", handleWheel, { passive: false });
    visibilityObserver?.observe(stage);
    if (!visibilityObserver) {
      inView = true;
      startRendering();
      startEntranceSequence();
    }
    setIsReady(true);

    return () => {
      isMounted = false;
      visibilityObserver?.disconnect();
      stopRendering();
      canvas.removeEventListener("pointermove", updatePointer);
      stage.removeEventListener("pointerleave", clearPointer);
      canvas.removeEventListener("click", handleClick);
      canvas.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      stage.removeEventListener("wheel", handleWheel);
      selectPieceRef.current = null;
      pieces.forEach((piece) => gsap.killTweensOf([
        piece.position,
        piece.scale,
        itemMeshes[piece.userData.index].material,
      ]));
      entranceTimelines.forEach((timeline) => timeline.kill());
      resources.forEach((resource) => resource.dispose());
      renderer.dispose();
    };
  }, [railProducts]);

  const selectPiece = (index) => selectPieceRef.current?.(index);
  return (
    <section className="rail" aria-label={`${category} clothing rail`}>
      <header className="rail__head">
        <div>
          <h2 className="h2">Pick yours off the <em className="accent">{category} rail</em>.</h2>
          <p className="rail__hint">Hover over or select a piece to bring it forward.</p>
        </div>
        <div className="rail__actions">
          <button type="button" className="rail__shop-all" onClick={onShopAll}>
            Shop all {category} <ArrowRight aria-hidden="true" />
          </button>
          <button
            type="button"
            className="rail__dismiss"
            aria-label={`Close ${category} rail`}
            onClick={onClose}
          >
            <X aria-hidden="true" />
          </button>
        </div>
      </header>
      <div className="rail__stage">
        <canvas
          ref={canvasRef}
          className="rail__canvas"
          role="img"
          aria-label={`${railProducts.length} ${category} garments on a clothing rail; select one to bring it forward`}
          data-engine="three.js r186"
          width="1198"
          height="805"
          data-ready={isReady}
          data-hover={hoverIndex}
          tabIndex={0}
        />
        {!railProducts.length && (
          <p className="rail__empty">
            No {category.toLowerCase()} garments are available on this rail yet.
          </p>
        )}
        {renderError && <p className="rail__error" role="alert">{renderError}</p>}
        {previewProduct && (
          <aside className="rail__quick-view" aria-label={`${previewProduct.name} product details`}>
            <div className="rail__quick-heading">
              <span>{previewProduct.category}{previewFabric ? ` · ${previewFabric}` : ""}</span>
              <strong className={previewStock.isOutOfStock ? "is-out-of-stock" : ""}>
                {previewStock.label}
              </strong>
            </div>
            <h3>{previewProduct.name}</h3>
            {previewProduct.description && <p>{previewProduct.description}</p>}
            <div className="rail__quick-attributes">
              {previewProduct.color?.name && (
                <span>Colour: {previewProduct.color.name}</span>
              )}
              {previewProduct.sizes?.length > 0 && (
                <span>Sizes: {previewProduct.sizes.join(", ")}</span>
              )}
              {previewProduct.rating > 0 && (
                <span>{previewProduct.rating.toFixed(1)} ★ · {previewProduct.reviews || 0} reviews</span>
              )}
            </div>
            <div className="rail__quick-price">
              {canPurchase
                ? <strong>{inr(previewProduct.price)}</strong>
                : <strong>Price unavailable</strong>}
              {previewDiscount > 0 && (
                <>
                  <s>{inr(previewProduct.mrp)}</s>
                  <span>{previewDiscount}% OFF</span>
                </>
              )}
            </div>
            <div className="rail__quick-actions">
              <button
                type="button"
                onClick={() => addToCart(createCartItem(previewProduct))}
                disabled={!canPurchase || previewStock.isOutOfStock}
              >
                <ShoppingBag aria-hidden="true" />
                {previewStock.isOutOfStock
                  ? "Out of stock"
                  : canPurchase ? "Add to bag" : "Unavailable"}
              </button>
              <button
                type="button"
                onClick={() => buyNow(createCartItem(previewProduct))}
                disabled={!canPurchase || previewStock.isOutOfStock}
              >
                <Zap aria-hidden="true" />
                {canPurchase ? "Buy now" : "Unavailable"}
              </button>
            </div>
          </aside>
        )}
        <div className={`rail__detail${activeProduct ? " is-open" : ""}`} aria-hidden={!activeProduct}>
          <button
            type="button"
            className="rail__close"
            aria-label="Back to the rail"
            tabIndex={activeProduct ? 0 : -1}
            onClick={() => selectPiece(null)}
          >
            <span />
            <span />
          </button>
          <button
            type="button"
            className="rail__arrow rail__arrow--prev"
            aria-label="Previous piece"
            tabIndex={activeProduct ? 0 : -1}
            onClick={() => selectPiece((activeIndex - 1 + railProducts.length) % railProducts.length)}
            disabled={!railProducts.length}
          >
            ←
          </button>
          <button
            type="button"
            className="rail__arrow rail__arrow--next"
            aria-label="Next piece"
            tabIndex={activeProduct ? 0 : -1}
            onClick={() => selectPiece((activeIndex + 1) % railProducts.length)}
            disabled={!railProducts.length}
          >
            →
          </button>
        </div>
      </div>
    </section>
  );
}
