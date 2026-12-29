(() => {
  "use strict";

  /* ---------------- Helper Functions ---------------- */
  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function getBaseName(fileName) {
    const idx = fileName.lastIndexOf(".");
    return idx > 0 ? fileName.slice(0, idx) : fileName;
  }

  function formatLabelFromMime(mime, fileName) {
    if (mime === "image/png") return "PNG";
    if (mime === "image/jpeg") return "JPG";
    if (mime === "image/webp") return "WEBP";
    if (mime === "image/bmp") return "BMP";
    if (mime === "image/x-icon" || mime === "image/vnd.microsoft.icon") return "ICO";
    if (mime === "image/tiff") return "TIFF";
    if (mime === "image/gif") return "GIF";
    if (mime && mime.startsWith("image/")) return mime.replace("image/", "").toUpperCase();
    const extIdx = fileName.lastIndexOf(".");
    return extIdx > 0 ? fileName.slice(extIdx + 1).toUpperCase() : "ẢNH";
  }

  function triggerDownload(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Không thể đọc file ảnh này. Hãy chọn file ảnh hợp lệ."));
      };
      img.src = objectUrl;
    });
  }

  function bindDropzone(dropzoneEl, inputEl, onFile) {
    dropzoneEl.addEventListener("click", () => inputEl.click());
    dropzoneEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        inputEl.click();
      }
    });
    ["dragenter", "dragover"].forEach((evt) => {
      dropzoneEl.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzoneEl.classList.add("dragover");
      });
    });
    ["dragleave", "drop"].forEach((evt) => {
      dropzoneEl.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzoneEl.classList.remove("dragover");
      });
    });
    dropzoneEl.addEventListener("drop", (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) onFile(file);
    });
    inputEl.addEventListener("change", () => {
      const file = inputEl.files?.[0];
      if (file) onFile(file);
      inputEl.value = "";
    });
  }

  function setupZoomController({ stageEl, targetEl, labelEl, zoomInBtn, zoomOutBtn, resetBtn, getBaseSize }) {
    const levels = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3];
    let currentScale = null;

    function centerScroll() {
      requestAnimationFrame(() => {
        stageEl.scrollLeft = Math.max(0, (stageEl.scrollWidth - stageEl.clientWidth) / 2);
        stageEl.scrollTop = Math.max(0, (stageEl.scrollHeight - stageEl.clientHeight) / 2);
      });
    }

    function apply(shouldCenter = false) {
      const size = getBaseSize();
      if (!size || currentScale === null) {
        stageEl.classList.remove("zoomed");
        targetEl.style.width = "";
        targetEl.style.height = "";
        labelEl.textContent = "Vừa khung";
        if (shouldCenter) {
          stageEl.scrollLeft = 0;
          stageEl.scrollTop = 0;
        }
        return;
      }
      stageEl.classList.add("zoomed");
      targetEl.style.width = `${Math.max(1, Math.round(size.w * currentScale))}px`;
      targetEl.style.height = `${Math.max(1, Math.round(size.h * currentScale))}px`;
      labelEl.textContent = `${Math.round(currentScale * 100)}%`;
      if (shouldCenter) centerScroll();
    }

    zoomInBtn.addEventListener("click", () => {
      if (currentScale === null) currentScale = 1;
      else currentScale = levels.find((l) => l > currentScale + 0.001) ?? levels[levels.length - 1];
      apply(true);
    });
    zoomOutBtn.addEventListener("click", () => {
      if (currentScale === null) currentScale = 0.75;
      else currentScale = [...levels].reverse().find((l) => l < currentScale - 0.001) ?? levels[0];
      apply(true);
    });
    resetBtn.addEventListener("click", () => {
      currentScale = null;
      apply(true);
    });

    return {
      apply: () => apply(false),
      reset() {
        currentScale = null;
        apply(true);
      },
    };
  }

  function traceRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  /* ---------------- Auto-Trim Outer White Margin + Smart Cutout ---------------- */
  const frameCache = new Map();

  function detectOuterWhiteCrop(data, w, h) {
    // Only trim pure/near-white empty columns/rows from the outer edges
    function isWhitePixel(idx) {
      return data[idx] >= 246 && data[idx + 1] >= 246 && data[idx + 2] >= 246;
    }

    let left = 0;
    while (left < w - 1) {
      let allWhite = true;
      for (let y = 0; y < h; y += 2) {
        if (!isWhitePixel((y * w + left) * 4)) {
          allWhite = false;
          break;
        }
      }
      if (!allWhite) break;
      left++;
    }

    let right = w - 1;
    while (right > left) {
      let allWhite = true;
      for (let y = 0; y < h; y += 2) {
        if (!isWhitePixel((y * w + right) * 4)) {
          allWhite = false;
          break;
        }
      }
      if (!allWhite) break;
      right--;
    }

    let top = 0;
    while (top < h - 1) {
      let allWhite = true;
      for (let x = left; x <= right; x += 2) {
        if (!isWhitePixel((top * w + x) * 4)) {
          allWhite = false;
          break;
        }
      }
      if (!allWhite) break;
      top++;
    }

    let bottom = h - 1;
    while (bottom > top) {
      let allWhite = true;
      for (let x = left; x <= right; x += 2) {
        if (!isWhitePixel((bottom * w + x) * 4)) {
          allWhite = false;
          break;
        }
      }
      if (!allWhite) break;
      bottom--;
    }

    const trimW = right - left + 1;
    const trimH = bottom - top + 1;
    // Apply crop only if we actually trimmed a meaningful margin
    if (trimW > w * 0.2 && trimH > h * 0.2 && (left > 4 || right < w - 5 || top > 4 || bottom < h - 5)) {
      return { x: left, y: top, w: trimW, h: trimH };
    }
    return { x: 0, y: 0, w, h };
  }

  function chromaKeyGreen(imgData) {
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const maxRB = Math.max(r, b);
      const greenExcess = g - maxRB;

      if (greenExcess > 75 && g > 155 && r < 110 && b < 110) {
        d[i + 3] = 0;
      } else if (greenExcess > 35 && g > 130 && r < 140 && b < 140) {
        const factor = 1 - (greenExcess - 35) / 40;
        d[i + 3] = Math.round(d[i + 3] * factor);
        d[i + 1] = maxRB;
      }
    }
  }

  function floodFillWhiteSlots(imgData, w, h, slots) {
    const d = imgData.data;
    const visited = new Uint8Array(w * h);

    function isHoleWhite(idx) {
      const r = d[idx];
      const g = d[idx + 1];
      const b = d[idx + 2];
      return r >= 242 && g >= 242 && b >= 242;
    }

    slots.forEach((slot) => {
      const minX = Math.max(0, Math.floor(slot.x));
      const maxX = Math.min(w - 1, Math.ceil(slot.x + slot.w));
      const minY = Math.max(0, Math.floor(slot.y));
      const maxY = Math.min(h - 1, Math.ceil(slot.y + slot.h));
      const seedX = Math.max(minX, Math.min(maxX, Math.floor((minX + maxX) / 2)));
      const seedY = Math.max(minY, Math.min(maxY, Math.floor((minY + maxY) / 2)));

      if (!isHoleWhite((seedY * w + seedX) * 4)) return;

      const stack = [seedX, seedY];
      visited[seedY * w + seedX] = 1;

      while (stack.length > 0) {
        const cy = stack.pop();
        const cx = stack.pop();
        const pIdx = (cy * w + cx) * 4;
        d[pIdx + 3] = 0;

        const neighbors = [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ];
        for (let k = 0; k < 4; k++) {
          const nx = neighbors[k][0];
          const ny = neighbors[k][1];
          if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
          const nPos = ny * w + nx;
          if (visited[nPos]) continue;
          const nIdx = nPos * 4;
          if (isHoleWhite(nIdx)) {
            visited[nPos] = 1;
            stack.push(nx, ny);
          } else {
            // Feather very slight anti-aliased edge pixel
            const r = d[nIdx], g = d[nIdx + 1], b = d[nIdx + 2];
            if (r >= 225 && g >= 225 && b >= 225) {
              d[nIdx + 3] = Math.round(d[nIdx + 3] * 0.35);
            }
          }
        }
      }
    });
  }

  function processFrameImage(img, tpl) {
    const rawCv = document.createElement("canvas");
    rawCv.width = img.naturalWidth;
    rawCv.height = img.naturalHeight;
    const rawCtx = rawCv.getContext("2d", { willReadFrequently: true });
    rawCtx.drawImage(img, 0, 0);

    const rawData = rawCtx.getImageData(0, 0, rawCv.width, rawCv.height);
    const crop = detectOuterWhiteCrop(rawData.data, rawCv.width, rawCv.height);

    // Draw trimmed frame tightly (no wasted outer white margin)
    const cv = document.createElement("canvas");
    cv.width = crop.w;
    cv.height = crop.h;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(rawCv, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);

    const imgData = ctx.getImageData(0, 0, cv.width, cv.height);
    const slots = tpl.getSlots(cv.width, cv.height);

    if (tpl.keyMode === "white") {
      floodFillWhiteSlots(imgData, cv.width, cv.height, slots);
    } else {
      chromaKeyGreen(imgData);
    }

    ctx.putImageData(imgData, 0, 0);
    return { canvas: cv, width: cv.width, height: cv.height, trimmed: crop.x > 0 || crop.w < rawCv.width };
  }

  function loadProcessedFrame(tplKey) {
    const tpl = TEMPLATES[tplKey];
    const src = tpl.frameSrc;
    if (frameCache.has(src)) {
      return Promise.resolve(frameCache.get(src));
    }
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const entry = processFrameImage(img, tpl);
          frameCache.set(src, entry);
          resolve(entry);
        } catch (err) {
          reject(new Error("Trình duyệt chặn đọc pixel từ file://. Hãy mở bằng Live Server hoặc python -m http.server."));
        }
      };
      img.onerror = () => {
        reject(new Error(`Không tìm thấy ảnh khung: ${src}. Kiểm tra đúng tên file trong thư mục frames/.`));
      };
      img.src = src;
    });
  }

  /* ---------------- Hand-Drawn Vector Motif Library (NO Emoji) ---------------- */
  const MOTIF_LIST = [
    { id: "strawberry", label: "Dâu tây" },
    { id: "bow", label: "Nơ ruy-băng" },
    { id: "flower", label: "Hoa đỏ trắng" },
    { id: "kitty", label: "Mèo nơ cute" },
    { id: "heart_glossy", label: "Tim bóng" },
    { id: "sparkle_y2k", label: "Sao 4 cánh" },
    { id: "star_chrome", label: "Sao kép Y2K" },
    { id: "butterfly", label: "Bướm nét mảnh" },
  ];

  function drawMotif(ctx, id, cx, cy, size) {
    const r = size / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    if (id === "strawberry") {
      const grad = ctx.createRadialGradient(-r * 0.25, -r * 0.15, r * 0.08, 0, r * 0.1, r * 0.95);
      grad.addColorStop(0, "#ff7b82");
      grad.addColorStop(0.55, "#e63b47");
      grad.addColorStop(1, "#b41d2e");
      ctx.fillStyle = grad;
      ctx.strokeStyle = "#7c1824";
      ctx.lineWidth = Math.max(1.2, r * 0.06);
      ctx.beginPath();
      ctx.moveTo(0, r * 0.88);
      ctx.bezierCurveTo(r * 0.72, r * 0.56, r * 0.86, -r * 0.22, r * 0.48, -r * 0.48);
      ctx.quadraticCurveTo(0, -r * 0.62, -r * 0.48, -r * 0.48);
      ctx.bezierCurveTo(-r * 0.86, -r * 0.22, -r * 0.72, r * 0.56, 0, r * 0.88);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.beginPath();
      ctx.ellipse(-r * 0.3, -r * 0.1, r * 0.12, r * 0.28, -0.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffe58a";
      [[-0.32,-0.18],[0,-0.2],[0.32,-0.16],[-0.4,0.14],[-0.14,0.1],[0.16,0.12],[0.4,0.16],[-0.22,0.42],[0.06,0.38],[0.28,0.42],[0,0.62]].forEach(([sx, sy]) => {
        ctx.beginPath();
        ctx.ellipse(sx * r, sy * r, r * 0.055, r * 0.09, 0.15, 0, Math.PI * 2);
        ctx.fill();
      });

      const leafGrad = ctx.createLinearGradient(0, -r * 0.85, 0, -r * 0.22);
      leafGrad.addColorStop(0, "#5fa84e");
      leafGrad.addColorStop(1, "#377431");
      ctx.fillStyle = leafGrad;
      ctx.strokeStyle = "#24521f";
      ctx.lineWidth = Math.max(1, r * 0.05);
      for (let i = -2; i <= 2; i++) {
        ctx.save();
        ctx.translate(0, -r * 0.48);
        ctx.rotate(i * 0.46);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(r * 0.18, -r * 0.25, 0, -r * 0.46);
        ctx.quadraticCurveTo(-r * 0.18, -r * 0.25, 0, 0);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = "#377431";
      ctx.lineWidth = Math.max(1.5, r * 0.09);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.56);
      ctx.quadraticCurveTo(r * 0.08, -r * 0.78, r * 0.18, -r * 0.88);
      ctx.stroke();
    } else if (id === "bow") {
      const ribGrad = ctx.createLinearGradient(0, -r * 0.55, 0, r * 0.55);
      ribGrad.addColorStop(0, "#ffbfd2");
      ribGrad.addColorStop(0.5, "#f0729a");
      ribGrad.addColorStop(1, "#d64e7a");
      ctx.fillStyle = ribGrad;
      ctx.strokeStyle = "#a83358";
      ctx.lineWidth = Math.max(1.2, r * 0.055);
      [-1, 1].forEach((dir) => {
        ctx.beginPath();
        ctx.moveTo(dir * r * 0.1, r * 0.1);
        ctx.quadraticCurveTo(dir * r * 0.45, r * 0.55, dir * r * 0.68, r * 0.74);
        ctx.lineTo(dir * r * 0.42, r * 0.72);
        ctx.lineTo(dir * r * 0.34, r * 0.88);
        ctx.quadraticCurveTo(dir * r * 0.18, r * 0.52, dir * r * 0.05, r * 0.16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });
      [-1, 1].forEach((dir) => {
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.08);
        ctx.bezierCurveTo(dir * r * 0.52, -r * 0.72, dir * r * 0.98, -r * 0.42, dir * r * 0.88, r * 0.06);
        ctx.bezierCurveTo(dir * r * 0.82, r * 0.48, dir * r * 0.32, r * 0.36, 0, r * 0.12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.beginPath();
        ctx.ellipse(dir * r * 0.46, -r * 0.2, r * 0.22, r * 0.08, dir * -0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = ribGrad;
      });
      ctx.fillStyle = "#f48aad";
      traceRoundedRect(ctx, -r * 0.2, -r * 0.22, r * 0.4, r * 0.44, r * 0.14);
      ctx.fill();
      ctx.stroke();
    } else if (id === "flower") {
      ctx.strokeStyle = "#3a262c";
      ctx.lineWidth = Math.max(1.2, r * 0.07);
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI * 2) / 5 - Math.PI / 2);
        ctx.fillStyle = "#e83b4c";
        ctx.beginPath();
        ctx.arc(0, -r * 0.46, r * 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = "#ffd95a";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.23, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (id === "kitty") {
      ctx.lineWidth = Math.max(1.3, r * 0.065);
      ctx.strokeStyle = "#34282e";
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(-r * 0.66, -r * 0.12);
      ctx.lineTo(-r * 0.72, -r * 0.78);
      ctx.quadraticCurveTo(-r * 0.42, -r * 0.66, -r * 0.26, -r * 0.48);
      ctx.quadraticCurveTo(0, -r * 0.55, r * 0.26, -r * 0.48);
      ctx.quadraticCurveTo(r * 0.42, -r * 0.66, r * 0.72, -r * 0.78);
      ctx.lineTo(r * 0.66, -r * 0.12);
      ctx.bezierCurveTo(r * 0.86, r * 0.35, r * 0.55, r * 0.74, 0, r * 0.74);
      ctx.bezierCurveTo(-r * 0.55, r * 0.74, -r * 0.86, r * 0.35, -r * 0.66, -r * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#34282e";
      ctx.beginPath();
      ctx.ellipse(-r * 0.3, r * 0.16, r * 0.075, r * 0.095, 0, 0, Math.PI * 2);
      ctx.ellipse(r * 0.3, r * 0.16, r * 0.075, r * 0.095, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffd65c";
      ctx.beginPath();
      ctx.ellipse(0, r * 0.28, r * 0.1, r * 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.save();
      ctx.translate(r * 0.42, -r * 0.48);
      ctx.rotate(0.45);
      ctx.fillStyle = "#e83b4c";
      ctx.beginPath();
      ctx.ellipse(-r * 0.22, 0, r * 0.2, r * 0.14, 0, 0, Math.PI * 2);
      ctx.ellipse(r * 0.22, 0, r * 0.2, r * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (id === "heart_glossy") {
      const grad = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.06, 0, 0, r * 0.95);
      grad.addColorStop(0, "#ffb5c9");
      grad.addColorStop(0.55, "#f05c84");
      grad.addColorStop(1, "#c72d58");
      ctx.fillStyle = grad;
      ctx.strokeStyle = "#8a1b3b";
      ctx.lineWidth = Math.max(1.2, r * 0.06);
      ctx.beginPath();
      ctx.moveTo(0, r * 0.78);
      ctx.bezierCurveTo(-r * 1.15, r * 0.12, -r * 0.85, -r * 0.82, 0, -r * 0.24);
      ctx.bezierCurveTo(r * 0.85, -r * 0.82, r * 1.15, r * 0.12, 0, r * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.58)";
      ctx.beginPath();
      ctx.ellipse(-r * 0.36, -r * 0.28, r * 0.16, r * 0.09, -0.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === "sparkle_y2k") {
      const grad = ctx.createLinearGradient(-r, -r, r, r);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(1, "#f2b6d2");
      ctx.fillStyle = grad;
      ctx.strokeStyle = "#a6859b";
      ctx.lineWidth = Math.max(1.2, r * 0.06);
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const rad = i % 2 === 0 ? r * 0.92 : r * 0.22;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === "star_chrome") {
      [1, 0.56].forEach((sc, idx) => {
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          const rad = (i % 2 === 0 ? r * 0.92 : r * 0.42) * sc;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fillStyle = idx === 0 ? "#ffffff" : "#ffd6eb";
        ctx.strokeStyle = idx === 0 ? "#9c94a3" : "#d97aa7";
        ctx.lineWidth = Math.max(1.1, r * (idx === 0 ? 0.07 : 0.045));
        ctx.fill();
        ctx.stroke();
      });
    } else if (id === "butterfly") {
      ctx.strokeStyle = "#6c5482";
      ctx.lineWidth = Math.max(1.2, r * 0.055);
      [-1, 1].forEach((dir) => {
        ctx.fillStyle = "#e6d8fb";
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.1);
        ctx.bezierCurveTo(dir * r * 0.86, -r * 0.82, dir * r * 1.05, r * 0.08, dir * r * 0.12, r * 0.1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffd6e6";
        ctx.beginPath();
        ctx.moveTo(0, r * 0.08);
        ctx.bezierCurveTo(dir * r * 0.78, r * 0.25, dir * r * 0.56, r * 0.84, dir * r * 0.06, r * 0.34);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });
      ctx.fillStyle = "#6c5482";
      ctx.beginPath();
      ctx.ellipse(0, r * 0.08, r * 0.08, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ---------------- Template Definitions (13 templates) ---------------- */
  const TEMPLATES = {
    single: {
      name: "Ảnh đơn",
      slotsCount: 1,
      defaultBg: "#fffaf4",
      defaultTopText: "",
      defaultBottomText: "",
      defaultTextColor: "#d97592",
    },
    y2k_strip: {
      name: "Photogenic",
      frameSrc: "frames/y2k.jpg",
      keyMode: "green",
      slotsCount: 4,
      defaultBg: "#ffd9ec",
      defaultTopText: "",
      defaultBottomText: "",
      defaultTextColor: "#f26da8",
      getSlots(w, h) {
        // Coordinates relative to auto-trimmed vertical pink strip
        return [
          { x: w * 0.12, y: h * 0.115, w: w * 0.76, h: h * 0.188 },
          { x: w * 0.12, y: h * 0.312, w: w * 0.76, h: h * 0.188 },
          { x: w * 0.12, y: h * 0.506, w: w * 0.76, h: h * 0.188 },
          { x: w * 0.12, y: h * 0.70, w: w * 0.76, h: h * 0.188 },
        ];
      },
    },
    polka_2x2: {
      name: "Polka Dot",
      frameSrc: "frames/chambi.jpg",
      keyMode: "green",
      slotsCount: 4,
      defaultBg: "#ff9cc2",
      defaultTopText: "",
      defaultBottomText: "",
      defaultTextColor: "#e63b4c",
      getSlots(w, h) {
        return [
          { x: w * 0.08, y: h * 0.068, w: w * 0.405, h: h * 0.422 },
          { x: w * 0.515, y: h * 0.068, w: w * 0.405, h: h * 0.422 },
          { x: w * 0.08, y: h * 0.512, w: w * 0.405, h: h * 0.422 },
          { x: w * 0.515, y: h * 0.512, w: w * 0.405, h: h * 0.422 },
        ];
      },
    },
    strawberry_strip: {
      name: "Dâu Kem",
      frameSrc: "frames/daukem.jpg",
      keyMode: "green",
      slotsCount: 4,
      defaultBg: "#ffd0dc",
      defaultTopText: "",
      defaultBottomText: "",
      defaultTextColor: "#e04868",
      getSlots(w, h) {
        // Coordinates relative to auto-trimmed vertical gingham strip
        return [
          { x: w * 0.12, y: h * 0.12, w: w * 0.76, h: h * 0.19 },
          { x: w * 0.12, y: h * 0.32, w: w * 0.76, h: h * 0.19 },
          { x: w * 0.12, y: h * 0.52, w: w * 0.76, h: h * 0.19 },
          { x: w * 0.12, y: h * 0.72, w: w * 0.76, h: h * 0.19 },
        ];
      },
    },
    doodle_strip: {
      name: "Sketchbook",
      frameSrc: "frames/sketchbook.jpg",
      keyMode: "green",
      slotsCount: 8,
      defaultBg: "#dff1ff",
      defaultTopText: "",
      defaultBottomText: "",
      defaultTextColor: "#3b82c4",
      getSlots(w, h) {
        return [
          { x: w * 0.08, y: h * 0.06, w: w * 0.365, h: h * 0.215 },
          { x: w * 0.08, y: h * 0.29, w: w * 0.365, h: h * 0.215 },
          { x: w * 0.08, y: h * 0.515, w: w * 0.365, h: h * 0.205 },
          { x: w * 0.08, y: h * 0.735, w: w * 0.365, h: h * 0.21 },
          { x: w * 0.555, y: h * 0.06, w: w * 0.365, h: h * 0.215 },
          { x: w * 0.555, y: h * 0.29, w: w * 0.365, h: h * 0.215 },
          { x: w * 0.555, y: h * 0.515, w: w * 0.365, h: h * 0.205 },
          { x: w * 0.555, y: h * 0.735, w: w * 0.365, h: h * 0.21 },
        ];
      },
    },
    shin_strip: {
      name: "Shinchan",
      frameSrc: "frames/shin.jpg",
      keyMode: "white",
      slotsCount: 4,
      defaultBg: "#ffd2e4",
      defaultTopText: "",
      defaultBottomText: "",
      defaultTextColor: "#e64a78",
      getSlots(w, h) {
        return [
          { x: w * 0.06, y: h * 0.025, w: w * 0.88, h: h * 0.218 },
          { x: w * 0.06, y: h * 0.258, w: w * 0.88, h: h * 0.218 },
          { x: w * 0.06, y: h * 0.486, w: w * 0.88, h: h * 0.218 },
          { x: w * 0.06, y: h * 0.712, w: w * 0.88, h: h * 0.218 },
        ];
      },
    },
    sweet_strip: {
      name: "Sweet Bear",
      frameSrc: "frames/sweet.jpg",
      keyMode: "white",
      slotsCount: 4,
      defaultBg: "#fff1dc",
      defaultTopText: "",
      defaultBottomText: "",
      defaultTextColor: "#b87a4e",
      getSlots(w, h) {
        return [
          { x: w * 0.075, y: h * 0.09, w: w * 0.85, h: h * 0.195 },
          { x: w * 0.075, y: h * 0.295, w: w * 0.85, h: h * 0.195 },
          { x: w * 0.075, y: h * 0.50, w: w * 0.85, h: h * 0.195 },
          { x: w * 0.075, y: h * 0.705, w: w * 0.85, h: h * 0.215 },
        ];
      },
    },
    ios_strip: {
      name: "iOS Hello",
      frameSrc: "frames/ios.jpg",
      keyMode: "white",
      slotsCount: 4,
      defaultBg: "#cfd6dd",
      defaultTopText: "",
      defaultBottomText: "",
      defaultTextColor: "#485866",
      getSlots(w, h) {
        return [
          { x: w * 0.055, y: h * 0.025, w: w * 0.89, h: h * 0.215 },
          { x: w * 0.055, y: h * 0.255, w: w * 0.89, h: h * 0.215 },
          { x: w * 0.055, y: h * 0.485, w: w * 0.89, h: h * 0.215 },
          { x: w * 0.055, y: h * 0.72, w: w * 0.89, h: h * 0.215 },
        ];
      },
    },
    doraemon_strip: {
      name: "Doraemon",
      frameSrc: "frames/doraemon.jpg",
      keyMode: "white",
      slotsCount: 4,
      defaultBg: "#cde8f8",
      defaultTopText: "",
      defaultBottomText: "",
      defaultTextColor: "#1d74b8",
      getSlots(w, h) {
        return [
          { x: w * 0.07, y: h * 0.065, w: w * 0.86, h: h * 0.22 },
          { x: w * 0.07, y: h * 0.295, w: w * 0.86, h: h * 0.22 },
          { x: w * 0.07, y: h * 0.525, w: w * 0.86, h: h * 0.22 },
          { x: w * 0.07, y: h * 0.755, w: w * 0.86, h: h * 0.215 },
        ];
      },
    },
    kuromi_strip: {
      name: "Kuromi",
      frameSrc: "frames/kuromi.jpg",
      keyMode: "white",
      slotsCount: 4,
      defaultBg: "#e2d5f3",
      defaultTopText: "",
      defaultBottomText: "",
      defaultTextColor: "#6d4c9c",
      getSlots(w, h) {
        return [
          { x: w * 0.07, y: h * 0.065, w: w * 0.86, h: h * 0.22 },
          { x: w * 0.07, y: h * 0.295, w: w * 0.86, h: h * 0.22 },
          { x: w * 0.07, y: h * 0.525, w: w * 0.86, h: h * 0.22 },
          { x: w * 0.07, y: h * 0.755, w: w * 0.86, h: h * 0.22 },
        ];
      },
    },
    matcha_strip: {
      name: "Matcha",
      frameSrc: "frames/matcha.jpg",
      keyMode: "white",
      slotsCount: 4,
      defaultBg: "#ffd9e3",
      defaultTopText: "",
      defaultBottomText: "",
      defaultTextColor: "#78a653",
      getSlots(w, h) {
        return [
          { x: w * 0.055, y: h * 0.025, w: w * 0.89, h: h * 0.215 },
          { x: w * 0.055, y: h * 0.255, w: w * 0.89, h: h * 0.215 },
          { x: w * 0.055, y: h * 0.485, w: w * 0.89, h: h * 0.215 },
          { x: w * 0.055, y: h * 0.715, w: w * 0.89, h: h * 0.215 },
        ];
      },
    },
    duo_horizontal: {
      name: "Polaroid đôi",
      width: 1200,
      height: 820,
      slotsCount: 2,
      defaultBg: "#fff8f0",
      defaultTopText: "",
      defaultBottomText: "Two of us",
      defaultTextColor: "#d97a96",
      getSlots() {
        return [
          { x: 64, y: 78, w: 504, h: 560, shape: "round", r: 12 },
          { x: 632, y: 78, w: 504, h: 560, shape: "round", r: 12 },
        ];
      },
    },
    grid_6: {
      name: "Kỷ niệm 6 ô",
      width: 1000,
      height: 1480,
      slotsCount: 6,
      defaultBg: "#f2eefc",
      defaultTopText: "Memories",
      defaultBottomText: "2026 Collection",
      defaultTextColor: "#7e6bc4",
      getSlots() {
        const w = 414, h = 368, gx = 48, gy = 38, x0 = 62, y0 = 152;
        const out = [];
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 2; c++) {
            out.push({ x: x0 + c * (w + gx), y: y0 + r * (h + gy), w, h, shape: "round", r: 16 });
          }
        }
        return out;
      },
    },
    custom_frame: {
      name: "Khung riêng",
      isCustomFrame: true,
      slotsCount: 1,
      defaultBg: "#ffffff",
      defaultTopText: "",
      defaultBottomText: "",
      defaultTextColor: "#d97592",
      getSlots(w, h) {
        return [{ x: 0, y: 0, w, h, shape: "rect" }];
      },
    },
  };

  function processCustomFrameImage(img) {
    const cv = document.createElement("canvas");
    cv.width = img.naturalWidth;
    cv.height = img.naturalHeight;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const imgData = ctx.getImageData(0, 0, cv.width, cv.height);
    const d = imgData.data;

    let transparentCount = 0;
    let greenCount = 0;
    const step = Math.max(4, Math.floor(d.length / 4 / 15000) * 4);
    let sampled = 0;
    for (let i = 0; i < d.length; i += step) {
      sampled++;
      const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
      if (a < 240) transparentCount++;
      if (g - Math.max(r, b) > 75 && g > 155 && r < 110 && b < 110) greenCount++;
    }

    let modeLabel = "Ảnh khung gốc";
    if (transparentCount > sampled * 0.015) {
      modeLabel = "PNG trong suốt";
    } else if (greenCount > sampled * 0.03) {
      chromaKeyGreen(imgData);
      ctx.putImageData(imgData, 0, 0);
      modeLabel = "Đã tách nền xanh lá";
    }

    return { canvas: cv, width: cv.width, height: cv.height, trimmed: false, modeLabel };
  }

  function traceSlotPath(ctx, slot) {
    if (slot.shape === "round") {
      traceRoundedRect(ctx, slot.x, slot.y, slot.w, slot.h, slot.r || 16);
      return;
    }
    ctx.beginPath();
    ctx.rect(slot.x, slot.y, slot.w, slot.h);
  }

  /* ---------------- Pure-JS Encoders (BMP, ICO, TIFF) ---------------- */
  function flattenCanvasWhite(sourceCanvas) {
    const w = sourceCanvas.width, h = sourceCanvas.height;
    const flat = document.createElement("canvas");
    flat.width = w; flat.height = h;
    const fCtx = flat.getContext("2d");
    fCtx.fillStyle = "#ffffff";
    fCtx.fillRect(0, 0, w, h);
    fCtx.drawImage(sourceCanvas, 0, 0);
    return fCtx.getImageData(0, 0, w, h).data;
  }

  function encodeCanvasToBMP(sourceCanvas) {
    const w = sourceCanvas.width, h = sourceCanvas.height;
    const imgData = flattenCanvasWhite(sourceCanvas);
    const rowSize = Math.floor((24 * w + 31) / 32) * 4;
    const pixelArraySize = rowSize * h;
    const buffer = new ArrayBuffer(54 + pixelArraySize);
    const view = new DataView(buffer);
    view.setUint8(0, 0x42); view.setUint8(1, 0x4d);
    view.setUint32(2, 54 + pixelArraySize, true);
    view.setUint32(10, 54, true); view.setUint32(14, 40, true);
    view.setInt32(18, w, true); view.setInt32(22, h, true);
    view.setUint16(26, 1, true); view.setUint16(28, 24, true);
    view.setUint32(34, pixelArraySize, true);
    view.setInt32(38, 2835, true); view.setInt32(42, 2835, true);
    let offset = 54;
    for (let y = h - 1; y >= 0; y--) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        view.setUint8(offset++, imgData[idx + 2]);
        view.setUint8(offset++, imgData[idx + 1]);
        view.setUint8(offset++, imgData[idx]);
      }
      for (let p = 0; p < rowSize - w * 3; p++) view.setUint8(offset++, 0);
    }
    return new Blob([buffer], { type: "image/bmp" });
  }

  function encodeCanvasToTIFF(sourceCanvas) {
    const w = sourceCanvas.width, h = sourceCanvas.height;
    const imgData = flattenCanvasWhite(sourceCanvas);
    const numTags = 11, headerSize = 8, bitsOffset = headerSize + 2 + numTags * 12 + 4, pixelOffset = bitsOffset + 6;
    const pixelByteCount = w * h * 3;
    const buffer = new ArrayBuffer(pixelOffset + pixelByteCount);
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);
    view.setUint8(0, 0x49); view.setUint8(1, 0x49);
    view.setUint16(2, 42, true); view.setUint32(4, headerSize, true);
    let pos = headerSize;
    view.setUint16(pos, numTags, true); pos += 2;
    const writeTag = (tag, type, count, value) => {
      view.setUint16(pos, tag, true); view.setUint16(pos + 2, type, true); view.setUint32(pos + 4, count, true);
      if (type === 3 && count === 1) { view.setUint16(pos + 8, value, true); view.setUint16(pos + 10, 0, true); }
      else view.setUint32(pos + 8, value, true);
      pos += 12;
    };
    writeTag(256, 4, 1, w); writeTag(257, 4, 1, h); writeTag(258, 3, 3, bitsOffset);
    writeTag(259, 3, 1, 1); writeTag(262, 3, 1, 2); writeTag(273, 4, 1, pixelOffset);
    writeTag(277, 3, 1, 3); writeTag(278, 4, 1, h); writeTag(279, 4, 1, pixelByteCount);
    writeTag(284, 3, 1, 1); writeTag(296, 3, 1, 1);
    view.setUint32(pos, 0, true);
    view.setUint16(bitsOffset, 8, true); view.setUint16(bitsOffset + 2, 8, true); view.setUint16(bitsOffset + 4, 8, true);
    let dst = pixelOffset;
    for (let i = 0; i < w * h * 4; i += 4) { bytes[dst++] = imgData[i]; bytes[dst++] = imgData[i + 1]; bytes[dst++] = imgData[i + 2]; }
    return new Blob([buffer], { type: "image/tiff" });
  }

  function encodeCanvasToICO(sourceCanvas) {
    return new Promise((resolve, reject) => {
      const scale = Math.min(1, 256 / Math.max(sourceCanvas.width, sourceCanvas.height));
      const outW = Math.max(1, Math.round(sourceCanvas.width * scale));
      const outH = Math.max(1, Math.round(sourceCanvas.height * scale));
      const icoCanvas = document.createElement("canvas");
      icoCanvas.width = outW; icoCanvas.height = outH;
      const ctx = icoCanvas.getContext("2d");
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
      ctx.drawImage(sourceCanvas, 0, 0, outW, outH);
      icoCanvas.toBlob(async (pngBlob) => {
        if (!pngBlob) return reject(new Error("Không thể tạo file ICO."));
        const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
        const icoBuffer = new ArrayBuffer(22 + pngBytes.length);
        const view = new DataView(icoBuffer);
        view.setUint16(2, 1, true); view.setUint16(4, 1, true);
        view.setUint8(6, outW >= 256 ? 0 : outW); view.setUint8(7, outH >= 256 ? 0 : outH);
        view.setUint16(10, 1, true); view.setUint16(12, 32, true);
        view.setUint32(14, pngBytes.length, true); view.setUint32(18, 22, true);
        new Uint8Array(icoBuffer, 22).set(pngBytes);
        resolve({ blob: new Blob([icoBuffer], { type: "image/x-icon" }), width: outW, height: outH });
      }, "image/png");
    });
  }

  /* ---------------- Tabs Navigation ---------------- */
  const tabButtons = [
    { btn: document.getElementById("tab-frame-btn"), panel: document.getElementById("panel-frame") },
    { btn: document.getElementById("tab-convert-btn"), panel: document.getElementById("panel-convert") },
  ];
  tabButtons.forEach(({ btn, panel }) => {
    btn.addEventListener("click", () => {
      tabButtons.forEach((item) => {
        const active = item.btn === btn;
        item.btn.classList.toggle("active", active);
        item.btn.setAttribute("aria-selected", String(active));
        item.panel.classList.toggle("active", active);
        item.panel.hidden = !active;
      });
    });
  });

  /* ---------------- TAB 1: STATE & DOM ---------------- */
  const templateMenu = document.getElementById("template-menu");
  const templateCatFilter = document.getElementById("template-cat-filter");
  const templateCountHint = document.getElementById("template-count-hint");
  const templateSearchInput = document.getElementById("template-search");
  const tplEmptyMsg = document.getElementById("tpl-empty-msg");
  const openTplModalBtn = document.getElementById("open-tpl-modal-btn");
  const tplModal = document.getElementById("tpl-modal");
  const tplModalBackdrop = document.getElementById("tpl-modal-backdrop");
  const closeTplModalBtn = document.getElementById("close-tpl-modal-btn");
  const tplModalSearchInput = document.getElementById("tpl-modal-search");
  const tplModalCatFilter = document.getElementById("tpl-modal-cat-filter");
  const tplModalGrid = document.getElementById("tpl-modal-grid");
  const tplModalCount = document.getElementById("tpl-modal-count");
  const tplModalEmptyMsg = document.getElementById("tpl-modal-empty-msg");
  const customFrameInput = document.getElementById("custom-frame-input");
  const uploadCustomFrameBtn = document.getElementById("upload-custom-frame-btn");
  const customFrameCard = document.getElementById("custom-frame-card");
  const customFrameThumbImg = document.getElementById("custom-frame-thumb-img");
  const customFrameCardName = document.getElementById("custom-frame-card-name");
  const framePreviewStage = document.getElementById("frame-preview-stage");
  const frameCanvas = document.getElementById("frame-canvas");
  const frameCtx = frameCanvas.getContext("2d");
  const frameMeta = document.getElementById("frame-meta");
  const toolEditBtn = document.getElementById("tool-edit-btn");
  const toolPanBtn = document.getElementById("tool-pan-btn");

  const accPhotoSummary = document.getElementById("acc-photo-summary");
  const accMotifSummary = document.getElementById("acc-motif-summary");
  const slotFileInput = document.getElementById("slot-file-input");
  const addPhotosBtn = document.getElementById("add-photos-btn");
  const replaceSlotBtn = document.getElementById("replace-slot-btn");
  const clearSlotBtn = document.getElementById("clear-slot-btn");
  const batchUploadMsg = document.getElementById("batch-upload-msg");
  const slotSelector = document.getElementById("slot-selector");
  const slotOrderList = document.getElementById("slot-order-list");

  const singleFrameOptions = document.getElementById("single-frame-options");
  const singleStyleGroup = document.getElementById("single-style-group");
  const frameModeGroup = document.getElementById("frame-mode-group");
  const frameScaleInput = document.getElementById("frame-scale");
  const frameScaleVal = document.getElementById("frame-scale-value");
  const photoScaleInput = document.getElementById("photo-scale");
  const photoScaleVal = document.getElementById("photo-scale-value");
  const resetPhotoPosBtn = document.getElementById("reset-photo-pos-btn");

  const frameTitleTopInput = document.getElementById("frame-title-top");
  const frameTitleBottomInput = document.getElementById("frame-title-bottom");
  const frameTextFontSelect = document.getElementById("frame-text-font");
  const frameTextColorInput = document.getElementById("frame-text-color");
  const frameTextColorCode = document.getElementById("frame-text-color-code");
  const frameTextStrokeInput = document.getElementById("frame-text-stroke");
  const frameTextStrokeCode = document.getElementById("frame-text-stroke-code");
  const frameTextSizeInput = document.getElementById("frame-text-size");
  const frameTextSizeVal = document.getElementById("frame-text-size-value");

  const customFrameColorInput = document.getElementById("custom-frame-color");
  const customFrameColorCode = document.getElementById("custom-frame-color-code");
  const customBorderStyleSelect = document.getElementById("custom-border-style");
  const resetBgColorBtn = document.getElementById("reset-bg-color-btn");
  const motifPalette = document.getElementById("motif-palette");
  const stickerSizeInput = document.getElementById("sticker-size");
  const stickerSizeVal = document.getElementById("sticker-size-val");
  const deleteStickerBtn = document.getElementById("delete-sticker-btn");
  const clearStickersBtn = document.getElementById("clear-stickers-btn");

  const wmTypeTextBtn = document.getElementById("wm-type-text-btn");
  const wmTypeLogoBtn = document.getElementById("wm-type-logo-btn");
  const wmTextControls = document.getElementById("wm-text-controls");
  const wmLogoControls = document.getElementById("wm-logo-controls");
  const wmLogoInput = document.getElementById("wm-logo-input");
  const wmLogoUploadBtn = document.getElementById("wm-logo-upload-btn");
  const wmLogoClearBtn = document.getElementById("wm-logo-clear-btn");
  const wmLogoName = document.getElementById("wm-logo-name");

  const watermarkInput = document.getElementById("watermark-text");
  const watermarkFontSelect = document.getElementById("watermark-font");
  const watermarkColorInput = document.getElementById("watermark-color");
  const watermarkColorCode = document.getElementById("watermark-color-code");
  const watermarkStyleSelect = document.getElementById("watermark-style");
  const watermarkSizeInput = document.getElementById("watermark-size");
  const watermarkSizeVal = document.getElementById("watermark-size-value");
  const watermarkOpacityInput = document.getElementById("watermark-opacity");
  const watermarkOpacityVal = document.getElementById("watermark-opacity-value");
  const watermarkPositionSelect = document.getElementById("watermark-position");
  const frameResetBtn = document.getElementById("frame-reset-btn");
  const frameDownloadBtn = document.getElementById("frame-download-btn");

  function createEmptySlot() {
    return { img: null, fileName: "", scale: 1, offX: 0, offY: 0 };
  }

  const state = {
    template: "single",
    slots: Array.from({ length: 8 }, () => createEmptySlot()),
    selectedSlot: 0,
    interactionMode: "edit", // "edit" | "pan"
    spaceHeld: false,

    activeKeyedFrame: null,
    customFrameEntry: null,
    customFrameFileName: "",
    customFrameThumbUrl: null,
    frameLoadError: "",

    singleStyle: "polaroid",
    singleMode: "inner",
    frameScale: 1,

    customBgColor: null,
    borderStyleOverride: "template",

    topText: "", bottomText: "", textFont: "cursive", textColor: "#d97592", textStroke: "#ffffff", textSizeScale: 1,
    topTextOffX: 0, topTextOffY: 0, bottomTextOffX: 0, bottomTextOffY: 0,

    motifs: [], selectedMotifId: null, nextMotifId: 1,

    wmType: "text", watermark: "", wmFont: "sans", wmColor: "#ffffff", wmStyle: "shadow",
    wmSizeScale: 1, wmOpacity: 0.92, wmPosition: "bottom-right", wmCustomX: null, wmCustomY: null, wmLogoImg: null,

    slotRects: [], motifHitBoxes: [], wmHitBox: null, topTextBox: null, bottomTextBox: null,
  };

  let replaceModeForUpload = false;

  const frameZoom = setupZoomController({
    stageEl: framePreviewStage,
    targetEl: frameCanvas,
    labelEl: document.getElementById("frame-zoom-label"),
    zoomInBtn: document.getElementById("frame-zoom-in"),
    zoomOutBtn: document.getElementById("frame-zoom-out"),
    resetBtn: document.getElementById("frame-zoom-reset"),
    getBaseSize: () => (frameCanvas.width ? { w: frameCanvas.width, h: frameCanvas.height } : null),
  });

  function isPanActive() {
    return state.interactionMode === "pan" || state.spaceHeld;
  }

  function updateInteractionModeUI() {
    const pan = isPanActive();
    toolEditBtn.classList.toggle("active", state.interactionMode === "edit");
    toolPanBtn.classList.toggle("active", state.interactionMode === "pan");
    framePreviewStage.classList.toggle("pan-mode", pan);
  }

  toolEditBtn.addEventListener("click", () => {
    state.interactionMode = "edit";
    updateInteractionModeUI();
  });
  toolPanBtn.addEventListener("click", () => {
    state.interactionMode = "pan";
    updateInteractionModeUI();
  });

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
      e.preventDefault();
      state.spaceHeld = true;
      updateInteractionModeUI();
    }
  });
  window.addEventListener("keyup", (e) => {
    if (e.code === "Space") {
      state.spaceHeld = false;
      updateInteractionModeUI();
    }
  });

  // Unified Template Filter (Category + Search) synced between Grid & Modal
  let currentTplCat = "all";
  let currentTplSearch = "";

  function applyTemplateFilters() {
    const q = currentTplSearch.trim().toLowerCase();

    const filterContainer = (containerEl, emptyEl, countEl) => {
      let shown = 0;
      containerEl.querySelectorAll(".tpl-card").forEach((card) => {
        if (card.id === "custom-frame-card" || card.dataset.template === "custom_frame") {
          const hasCustom = Boolean(state.customFrameEntry);
          const catMatch = currentTplCat === "all" || currentTplCat === "custom";
          const text = (card.dataset.search || "") + " " + (card.textContent || "");
          const searchMatch = !q || text.toLowerCase().includes(q);
          const visible = hasCustom && catMatch && searchMatch;
          card.classList.toggle("hidden", !visible);
          if (visible) shown++;
          return;
        }
        const cat = card.dataset.cat || "";
        const isUpload = card.classList.contains("tpl-upload-card");
        const catMatch = currentTplCat === "all" || cat === currentTplCat;
        const text = ((card.dataset.search || "") + " " + (card.textContent || "")).toLowerCase();
        const searchMatch = !q || text.includes(q);
        const visible = catMatch && searchMatch;
        card.classList.toggle("hidden", !visible);
        if (visible && !isUpload) shown++;
      });
      if (countEl) countEl.textContent = `${shown} mẫu`;
      if (emptyEl) emptyEl.classList.toggle("hidden", shown > 0);
    };

    templateCatFilter.querySelectorAll(".cat-pill").forEach((p) => p.classList.toggle("active", p.dataset.cat === currentTplCat));
    tplModalCatFilter.querySelectorAll(".cat-pill").forEach((p) => p.classList.toggle("active", p.dataset.cat === currentTplCat));
    if (templateSearchInput.value !== currentTplSearch) templateSearchInput.value = currentTplSearch;
    if (tplModalSearchInput.value !== currentTplSearch) tplModalSearchInput.value = currentTplSearch;

    filterContainer(templateMenu, tplEmptyMsg, templateCountHint);
    filterContainer(tplModalGrid, tplModalEmptyMsg, tplModalCount);
  }

  function syncActiveTemplateCards(tplKey) {
    [templateMenu, tplModalGrid].forEach((container) => {
      container.querySelectorAll(".tpl-card[data-template]").forEach((c) => {
        const active = c.dataset.template === tplKey;
        c.classList.toggle("active", active);
        c.setAttribute("aria-pressed", String(active));
      });
    });
  }

  function buildModalGallery() {
    tplModalGrid.innerHTML = "";
    templateMenu.querySelectorAll(".tpl-card").forEach((orig) => {
      const clone = orig.cloneNode(true);
      clone.removeAttribute("id");
      if (orig.classList.contains("tpl-upload-card")) {
        clone.dataset.isUpload = "true";
      }
      tplModalGrid.appendChild(clone);
    });
    applyTemplateFilters();
    syncActiveTemplateCards(state.template);
  }

  function openTplModal() {
    buildModalGallery();
    tplModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
    tplModalSearchInput.focus();
  }

  function closeTplModal() {
    tplModal.classList.add("hidden");
    document.body.style.overflow = "";
  }

  openTplModalBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openTplModal();
  });
  closeTplModalBtn.addEventListener("click", closeTplModal);
  tplModalBackdrop.addEventListener("click", closeTplModal);
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !tplModal.classList.contains("hidden")) {
      closeTplModal();
    }
  });

  [templateCatFilter, tplModalCatFilter].forEach((bar) => {
    bar.addEventListener("click", (e) => {
      const pill = e.target.closest(".cat-pill");
      if (!pill) return;
      currentTplCat = pill.dataset.cat;
      applyTemplateFilters();
    });
  });

  [templateSearchInput, tplModalSearchInput].forEach((input) => {
    input.addEventListener("input", () => {
      currentTplSearch = input.value;
      applyTemplateFilters();
    });
  });

  uploadCustomFrameBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    customFrameInput.click();
  });

  tplModalGrid.addEventListener("click", (e) => {
    const uploadBtn = e.target.closest(".tpl-upload-card");
    if (uploadBtn) {
      customFrameInput.click();
      return;
    }
    const card = e.target.closest(".tpl-card[data-template]");
    if (card) {
      applyTemplate(card.dataset.template);
      closeTplModal();
    }
  });

  customFrameInput.addEventListener("change", async () => {
    const file = customFrameInput.files?.[0];
    customFrameInput.value = "";
    if (!file || !file.type.startsWith("image/")) return;
    try {
      const img = await loadImageFromFile(file);
      const entry = processCustomFrameImage(img);
      if (state.customFrameThumbUrl) URL.revokeObjectURL(state.customFrameThumbUrl);
      state.customFrameThumbUrl = URL.createObjectURL(file);
      state.customFrameEntry = entry;
      state.customFrameFileName = file.name;

      customFrameThumbImg.src = state.customFrameThumbUrl;
      const shortName = getBaseName(file.name).slice(0, 18);
      customFrameCardName.textContent = shortName || "Khung riêng";
      customFrameCard.dataset.search = `khung riêng của bạn custom ${file.name.toLowerCase()}`;
      customFrameCard.classList.remove("hidden");

      buildModalGallery();
      applyTemplate("custom_frame");
      closeTplModal();
    } catch (err) {
      alert(err.message);
    }
  });

  function buildMotifPalette() {
    motifPalette.innerHTML = "";
    MOTIF_LIST.forEach((m) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "motif-btn";
      btn.dataset.motif = m.id;
      const cv = document.createElement("canvas");
      cv.width = 88; cv.height = 88;
      drawMotif(cv.getContext("2d"), m.id, 44, 44, 72);
      const label = document.createElement("span");
      label.textContent = m.label;
      btn.appendChild(cv); btn.appendChild(label);
      motifPalette.appendChild(btn);
    });
  }
  buildMotifPalette();

  function getFontFamily(fontKey) {
    if (fontKey === "serif") return 'Georgia, "Times New Roman", Times, serif';
    if (fontKey === "cursive") return '"Segoe Script", "Brush Script MT", "Comic Sans MS", cursive';
    if (fontKey === "mono") return '"Courier New", Consolas, monospace';
    return '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
  }

  function getContrastShadowColor(hexColor) {
    const hex = hexColor.replace("#", "");
    if (hex.length !== 6) return "rgba(40, 32, 36, 0.42)";
    const lum = (0.299 * parseInt(hex.slice(0, 2), 16) + 0.587 * parseInt(hex.slice(2, 4), 16) + 0.114 * parseInt(hex.slice(4, 6), 16)) / 255;
    return lum > 0.55 ? "rgba(35, 28, 32, 0.48)" : "rgba(255, 255, 255, 0.65)";
  }

  function triggerCanvasFade() {
    frameCanvas.classList.remove("canvas-fade-in");
    void frameCanvas.offsetWidth;
    frameCanvas.classList.add("canvas-fade-in");
  }

  let dragSlotIdx = null;
  function swapSlots(a, b) {
    const count = TEMPLATES[state.template].slotsCount;
    if (a === b || a < 0 || b < 0 || a >= count || b >= count) return;
    const tmp = state.slots[a];
    state.slots[a] = state.slots[b];
    state.slots[b] = tmp;
    if (state.selectedSlot === a) state.selectedSlot = b;
    else if (state.selectedSlot === b) state.selectedSlot = a;
    refreshSlotPills();
    syncPhotoScaleSlider();
    renderCanvas();
  }

  function renderSlotOrderList() {
    const count = TEMPLATES[state.template].slotsCount;
    if (count <= 1) {
      slotOrderList.classList.add("hidden");
      slotOrderList.innerHTML = "";
      return;
    }
    slotOrderList.classList.remove("hidden");
    slotOrderList.innerHTML = "";

    for (let i = 0; i < count; i++) {
      const s = state.slots[i];
      const card = document.createElement("div");
      card.className = "slot-order-card" + (i === state.selectedSlot ? " active" : "");
      card.draggable = true;
      card.dataset.idx = String(i);

      const thumb = document.createElement("div");
      thumb.className = "slot-order-thumb";
      const num = document.createElement("span");
      num.className = "slot-order-num";
      num.textContent = String(i + 1);
      thumb.appendChild(num);

      if (s.img) {
        const cv = document.createElement("canvas");
        cv.width = 96;
        cv.height = 72;
        cv.style.width = "100%";
        cv.style.height = "100%";
        cv.style.objectFit = "cover";
        cv.style.display = "block";
        const tCtx = cv.getContext("2d");
        const ir = s.img.naturalWidth / Math.max(1, s.img.naturalHeight);
        const br = cv.width / cv.height;
        let dw = cv.width, dh = cv.height;
        if (ir > br) { dh = cv.height; dw = dh * ir; }
        else { dw = cv.width; dh = dw / ir; }
        tCtx.drawImage(s.img, (cv.width - dw) / 2, (cv.height - dh) / 2, dw, dh);
        thumb.appendChild(cv);
      } else {
        const emp = document.createElement("span");
        emp.className = "slot-order-empty";
        emp.textContent = "Trống";
        thumb.appendChild(emp);
      }

      const arrows = document.createElement("div");
      arrows.className = "slot-order-arrows";
      const leftBtn = document.createElement("button");
      leftBtn.type = "button";
      leftBtn.className = "slot-arrow-btn";
      leftBtn.textContent = "←";
      leftBtn.setAttribute("aria-label", `Chuyển ô ${i + 1} sang trái`);
      leftBtn.disabled = i === 0;
      leftBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        swapSlots(i, i - 1);
      });

      const rightBtn = document.createElement("button");
      rightBtn.type = "button";
      rightBtn.className = "slot-arrow-btn";
      rightBtn.textContent = "→";
      rightBtn.setAttribute("aria-label", `Chuyển ô ${i + 1} sang phải`);
      rightBtn.disabled = i === count - 1;
      rightBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        swapSlots(i, i + 1);
      });

      arrows.appendChild(leftBtn);
      arrows.appendChild(rightBtn);
      card.appendChild(thumb);
      card.appendChild(arrows);

      card.addEventListener("click", () => {
        state.selectedSlot = i;
        syncPhotoScaleSlider();
        refreshSlotPills();
        renderCanvas();
      });

      card.addEventListener("dragstart", (e) => {
        dragSlotIdx = i;
        card.classList.add("dragging");
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", String(i));
        }
      });
      card.addEventListener("dragover", (e) => {
        e.preventDefault();
        if (dragSlotIdx !== null && dragSlotIdx !== i) card.classList.add("drag-over");
      });
      card.addEventListener("dragleave", () => card.classList.remove("drag-over"));
      card.addEventListener("drop", (e) => {
        e.preventDefault();
        card.classList.remove("drag-over");
        if (dragSlotIdx !== null && dragSlotIdx !== i) {
          swapSlots(dragSlotIdx, i);
        }
        dragSlotIdx = null;
      });
      card.addEventListener("dragend", () => {
        card.classList.remove("dragging");
        dragSlotIdx = null;
        slotOrderList.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
      });

      slotOrderList.appendChild(card);
    }
  }

  function refreshSlotPills() {
    const tpl = TEMPLATES[state.template];
    const count = tpl.slotsCount;
    if (state.selectedSlot >= count) state.selectedSlot = 0;
    let filled = 0;
    slotSelector.innerHTML = "";
    for (let i = 0; i < count; i++) {
      const s = state.slots[i];
      if (s.img) filled++;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "slot-pill";
      if (s.img) btn.classList.add("filled");
      if (i === state.selectedSlot) btn.classList.add("active");
      btn.textContent = count === 1 ? (s.img ? "Ảnh 1 (đã có)" : "Ảnh 1 (trống)") : `Ô ${i + 1}${s.img ? " ✓" : ""}`;
      btn.addEventListener("click", () => {
        state.selectedSlot = i;
        syncPhotoScaleSlider();
        refreshSlotPills();
        renderCanvas();
      });
      slotSelector.appendChild(btn);
    }
    accPhotoSummary.textContent = `${filled}/${count} ảnh`;
    clearSlotBtn.disabled = !state.slots[state.selectedSlot].img;
    singleFrameOptions.classList.toggle("hidden", state.template !== "single");
    renderSlotOrderList();
  }

  function syncPhotoScaleSlider() {
    const pct = Math.round((state.slots[state.selectedSlot]?.scale || 1) * 100);
    photoScaleInput.value = pct;
    photoScaleVal.textContent = `${pct}%`;
  }

  function getSinglePadding(w, h) {
    const minSide = Math.min(w, h), s = state.frameScale;
    if (state.singleStyle === "pastel") { const p = Math.max(4, Math.round(minSide * 0.042 * s)); return { top: p, right: p, bottom: p, left: p }; }
    if (state.singleStyle === "polaroid") { const side = Math.max(4, Math.round(minSide * 0.045 * s)); return { top: side, right: side, bottom: Math.max(14, Math.round(minSide * 0.12 * s)), left: side }; }
    if (state.singleStyle === "stars") { const p = Math.max(4, Math.round(minSide * 0.045 * s)); return { top: p, right: p, bottom: p, left: p }; }
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }

  function drawCoverImage(ctx, img, slot, x, y, w, h) {
    const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
    const boxRatio = w / Math.max(1, h);
    let baseW = w, baseH = h;
    if (imgRatio > boxRatio) { baseH = h; baseW = h * imgRatio; }
    else { baseW = w; baseH = w / imgRatio; }
    const drawW = baseW * slot.scale, drawH = baseH * slot.scale;
    ctx.drawImage(img, x + (w - drawW) / 2 + slot.offX, y + (h - drawH) / 2 + slot.offY, drawW, drawH);
  }

  function drawEmptyPlaceholder(ctx, slot) {
    ctx.fillStyle = "#f2ebe6";
    ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
    const cx = slot.x + slot.w / 2, cy = slot.y + slot.h / 2, s = Math.min(slot.w, slot.h);
    ctx.strokeStyle = "#cabab1";
    ctx.lineWidth = Math.max(2, s * 0.015);
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.08, cy); ctx.lineTo(cx + s * 0.08, cy);
    ctx.moveTo(cx, cy - s * 0.08); ctx.lineTo(cx, cy + s * 0.08);
    ctx.stroke();
    ctx.fillStyle = "#9d8d86";
    ctx.font = `600 ${Math.max(14, Math.round(s * 0.08))}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillText(`Ô ${slot.index + 1}`, cx, cy + s * 0.11);
  }

  function drawTemplateBackground(ctx, tplKey, w, h) {
    const baseColor = state.customBgColor || TEMPLATES[tplKey].defaultBg;
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, w, h);
    if (tplKey === "duo_horizontal") {
      ctx.strokeStyle = "#e7d8ce"; ctx.lineWidth = 4; ctx.strokeRect(18, 18, w - 36, h - 36);
      drawMotif(ctx, "bow", w / 2, 54, 72);
    } else if (tplKey === "grid_6") {
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      for (let i = 0; i < 16; i++) { ctx.beginPath(); ctx.arc((i * 97) % w, (i * 173) % h, 4, 0, Math.PI * 2); ctx.fill(); }
      drawMotif(ctx, "star_chrome", 54, 78, 48);
      drawMotif(ctx, "flower", w - 56, 78, 48);
      drawMotif(ctx, "bow", w / 2, h - 54, 58);
    }
  }

  function drawBorderAroundSlot(ctx, tplKey, slot, isSelected, showRings) {
    const mode = state.borderStyleOverride;
    ctx.save();
    traceSlotPath(ctx, slot);
    if (mode === "template" && (tplKey === "grid_6" || tplKey === "duo_horizontal")) {
      ctx.strokeStyle = "#d9cce8"; ctx.lineWidth = 4; ctx.stroke();
    } else if (mode === "solid") {
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 6; ctx.stroke();
    } else if (mode === "dashed") {
      ctx.strokeStyle = "#d98ca3"; ctx.lineWidth = 5; ctx.setLineDash([12, 8]); ctx.stroke(); ctx.setLineDash([]);
    } else if (mode === "double") {
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 9; ctx.stroke();
      ctx.strokeStyle = "#b58ca0"; ctx.lineWidth = 2.5; ctx.stroke();
    }
    if (showRings && isSelected && TEMPLATES[tplKey].slotsCount > 1) {
      ctx.strokeStyle = "#d87d8f"; ctx.lineWidth = 4; ctx.setLineDash([10, 6]); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawFrameTexts(ctx, w, h) {
    state.topTextBox = null; state.bottomTextBox = null;
    const baseSize = Math.round(Math.min(w, h) * 0.068 * state.textSizeScale);
    const fontFamily = getFontFamily(state.textFont);
    const drawOne = (text, defaultX, defaultY, offX, offY) => {
      const clean = text.trim();
      if (!clean) return null;
      ctx.save();
      ctx.font = `700 ${baseSize}px ${fontFamily}`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const x = defaultX + offX, y = defaultY + offY;
      ctx.lineJoin = "round"; ctx.lineWidth = Math.max(4, Math.round(baseSize * 0.22));
      ctx.strokeStyle = state.textStroke; ctx.strokeText(clean, x, y);
      ctx.fillStyle = state.textColor; ctx.fillText(clean, x, y);
      const tw = ctx.measureText(clean).width;
      ctx.restore();
      return { x: x - tw / 2 - 12, y: y - baseSize * 0.7, w: tw + 24, h: baseSize * 1.4 };
    };
    state.topTextBox = drawOne(state.topText, w / 2, state.template === "single" ? 42 : Math.round(h * 0.048), state.topTextOffX, state.topTextOffY);
    state.bottomTextBox = drawOne(state.bottomText, w / 2, state.template === "single" ? h - 38 : h - Math.round(h * 0.042), state.bottomTextOffX, state.bottomTextOffY);
  }

  function drawPlacedMotifs(ctx, w, h, showSelectionRing) {
    state.motifHitBoxes = [];
    state.motifs.forEach((m) => {
      const cx = m.xPct * w, cy = m.yPct * h;
      drawMotif(ctx, m.type, cx, cy, m.size);
      const box = { id: m.id, x: cx - m.size / 2, y: cy - m.size / 2, w: m.size, h: m.size };
      state.motifHitBoxes.push(box);
      if (showSelectionRing && m.id === state.selectedMotifId) {
        ctx.save(); ctx.strokeStyle = "#d87d8f"; ctx.lineWidth = Math.max(2, w * 0.004);
        ctx.setLineDash([6, 4]); ctx.strokeRect(box.x - 4, box.y - 4, box.w + 8, box.h + 8); ctx.setLineDash([]); ctx.restore();
      }
    });
    accMotifSummary.textContent = `${state.motifs.length} họa tiết`;
    deleteStickerBtn.disabled = state.selectedMotifId === null;
    clearStickersBtn.disabled = state.motifs.length === 0;
  }

  function drawWatermark(ctx, canvasW, canvasH, baseW, baseH, pad) {
    state.wmHitBox = null;
    const minSide = Math.min(baseW, baseH), inset = Math.max(12, Math.round(minSide * 0.028));
    const leftBound = pad.left + inset, rightBound = canvasW - pad.right - inset;
    const topBound = pad.top + inset, bottomBound = canvasH - pad.bottom - inset;

    if (state.wmType === "logo" && state.wmLogoImg) {
      const logo = state.wmLogoImg;
      const targetW = Math.max(24, Math.round(minSide * 0.18 * state.wmSizeScale));
      const targetH = Math.max(16, Math.round(targetW * (logo.naturalHeight / Math.max(1, logo.naturalWidth))));
      let x = rightBound - targetW, y = bottomBound - targetH;
      if (state.wmPosition === "custom" && state.wmCustomX !== null) { x = state.wmCustomX - targetW / 2; y = state.wmCustomY - targetH / 2; }
      else if (state.wmPosition === "bottom-left") { x = leftBound; y = bottomBound - targetH; }
      else if (state.wmPosition === "bottom-center") { x = (leftBound + rightBound - targetW) / 2; y = bottomBound - targetH; }
      else if (state.wmPosition === "top-right") { x = rightBound - targetW; y = topBound; }
      else if (state.wmPosition === "top-left") { x = leftBound; y = topBound; }
      ctx.save(); ctx.globalAlpha = state.wmOpacity; ctx.drawImage(logo, x, y, targetW, targetH); ctx.restore();
      state.wmHitBox = { x, y, w: targetW, h: targetH };
      return;
    }

    const clean = state.watermark.trim();
    if (!clean) return;
    const fontSize = Math.max(12, Math.round(minSide * 0.036 * state.wmSizeScale));
    ctx.save();
    ctx.font = `600 ${fontSize}px ${getFontFamily(state.wmFont)}`;
    const textW = Math.ceil(ctx.measureText(clean).width), textH = Math.ceil(fontSize * 1.15);
    let cx = rightBound - textW / 2, cy = bottomBound - textH / 2;
    if (state.wmPosition === "custom" && state.wmCustomX !== null) { cx = state.wmCustomX; cy = state.wmCustomY; }
    else if (state.wmPosition === "bottom-left") { cx = leftBound + textW / 2; cy = bottomBound - textH / 2; }
    else if (state.wmPosition === "bottom-center") { cx = (leftBound + rightBound) / 2; cy = bottomBound - textH / 2; }
    else if (state.wmPosition === "top-right") { cx = rightBound - textW / 2; cy = topBound + textH / 2; }
    else if (state.wmPosition === "top-left") { cx = leftBound + textW / 2; cy = topBound + textH / 2; }

    ctx.globalAlpha = state.wmOpacity; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const padX = state.wmStyle === "pill" ? Math.round(fontSize * 0.45) : 6;
    const padY = state.wmStyle === "pill" ? Math.round(fontSize * 0.25) : 4;
    if (state.wmStyle === "pill") {
      ctx.fillStyle = "rgba(35, 28, 32, 0.45)";
      traceRoundedRect(ctx, cx - textW / 2 - padX, cy - textH / 2 - padY, textW + padX * 2, textH + padY * 2, Math.round(textH * 0.6));
      ctx.fill();
    } else if (state.wmStyle === "shadow") {
      ctx.lineJoin = "round"; ctx.lineWidth = Math.max(2, Math.round(fontSize * 0.16));
      ctx.strokeStyle = getContrastShadowColor(state.wmColor); ctx.strokeText(clean, cx, cy);
    }
    ctx.fillStyle = state.wmColor; ctx.fillText(clean, cx, cy);
    ctx.restore();
    state.wmHitBox = { x: cx - textW / 2 - padX, y: cy - textH / 2 - padY, w: textW + padX * 2, h: textH + padY * 2 };
  }

  function renderSingleTemplate(showRings) {
    const slot = state.slots[0];
    const origW = slot.img ? slot.img.naturalWidth : 720;
    const origH = slot.img ? slot.img.naturalHeight : 820;
    const pad = getSinglePadding(origW, origH);
    const isOuter = state.singleStyle !== "none" && state.singleMode === "outer";
    const outW = isOuter ? origW + pad.left + pad.right : origW;
    const outH = isOuter ? origH + pad.top + pad.bottom : origH;
    frameCanvas.width = outW; frameCanvas.height = outH;
    frameCtx.clearRect(0, 0, outW, outH);

    const innerRect = { index: 0, x: pad.left, y: pad.top, w: Math.max(1, outW - pad.left - pad.right), h: Math.max(1, outH - pad.top - pad.bottom), shape: "rect" };
    state.slotRects = [innerRect];

    frameCtx.save();
    frameCtx.beginPath(); frameCtx.rect(innerRect.x, innerRect.y, innerRect.w, innerRect.h); frameCtx.clip();
    if (slot.img) { frameCtx.fillStyle = "#ffffff"; frameCtx.fillRect(innerRect.x, innerRect.y, innerRect.w, innerRect.h); drawCoverImage(frameCtx, slot.img, slot, innerRect.x, innerRect.y, innerRect.w, innerRect.h); }
    else drawEmptyPlaceholder(frameCtx, innerRect);
    frameCtx.restore();

    if (state.singleStyle !== "none") {
      const bg = state.customBgColor || (state.singleStyle === "pastel" ? "#f9d6de" : state.singleStyle === "stars" ? "#ece7fb" : "#fffaf4");
      frameCtx.save();
      frameCtx.fillStyle = bg;
      frameCtx.beginPath(); frameCtx.rect(0, 0, outW, outH); frameCtx.rect(innerRect.x, innerRect.y, innerRect.w, innerRect.h); frameCtx.fill("evenodd");
      const minSide = Math.min(outW, outH), lineW = Math.max(1.5, Math.round(minSide * 0.004)), off = isOuter ? -lineW / 2 : lineW / 2;
      frameCtx.strokeStyle = state.singleStyle === "stars" ? "#b9aee3" : state.singleStyle === "pastel" ? "#ffffff" : "#e5d8ce";
      frameCtx.lineWidth = lineW;
      if (state.singleStyle === "stars") frameCtx.setLineDash([8, 6]);
      frameCtx.strokeRect(innerRect.x + off, innerRect.y + off, innerRect.w - off * 2, innerRect.h - off * 2);
      frameCtx.setLineDash([]);
      if (state.singleStyle === "polaroid") drawMotif(frameCtx, "heart_glossy", outW / 2, outH - pad.bottom / 2, Math.max(18, Math.round(pad.bottom * 0.42)));
      else if (state.singleStyle === "stars") { const ms = Math.max(18, Math.round(pad.top * 0.65)); drawMotif(frameCtx, "sparkle_y2k", pad.left / 2, pad.top / 2, ms); drawMotif(frameCtx, "sparkle_y2k", outW - pad.right / 2, outH - pad.bottom / 2, ms); }
      else if (state.singleStyle === "pastel") drawMotif(frameCtx, "bow", outW / 2, pad.top / 2, Math.max(18, Math.round(pad.top * 0.85)));
      frameCtx.restore();
    }

    drawFrameTexts(frameCtx, outW, outH);
    drawPlacedMotifs(frameCtx, outW, outH, showRings);
    drawWatermark(frameCtx, outW, outH, origW, origH, pad);
    frameMeta.textContent = !slot.img ? "" : `${outW} × ${outH} px`;
  }

  function renderCanvas(showRings = true) {
    if (state.template === "single") { renderSingleTemplate(showRings); frameZoom.apply(); return; }
    const tpl = TEMPLATES[state.template];

    if (tpl.frameSrc || tpl.isCustomFrame) {
      if (state.frameLoadError) {
        frameCanvas.width = 720; frameCanvas.height = 420;
        frameCtx.fillStyle = "#fff8ef"; frameCtx.fillRect(0, 0, 720, 420);
        frameCtx.fillStyle = "#835627"; frameCtx.font = "600 22px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
        frameCtx.textAlign = "center"; frameCtx.textBaseline = "middle";
        frameCtx.fillText("Không nạp được ảnh khung", 360, 180);
        frameCtx.font = "15px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
        frameCtx.fillText(state.frameLoadError, 360, 225);
        frameMeta.textContent = state.frameLoadError;
        frameZoom.apply();
        return;
      }
      if (!state.activeKeyedFrame) { frameMeta.textContent = `Đang nạp và tách nền cho ${tpl.frameSrc}...`; return; }

      const w = state.activeKeyedFrame.width, h = state.activeKeyedFrame.height;
      frameCanvas.width = w; frameCanvas.height = h;
      frameCtx.clearRect(0, 0, w, h);
      frameCtx.fillStyle = state.customBgColor || "#ffffff";
      frameCtx.fillRect(0, 0, w, h);

      const slots = tpl.getSlots(w, h).map((s, idx) => ({ ...s, index: idx }));
      state.slotRects = slots;

      // Layer 1: User photos
      slots.forEach((slotRect, idx) => {
        const slotData = state.slots[idx];
        frameCtx.save();
        frameCtx.beginPath(); frameCtx.rect(slotRect.x, slotRect.y, slotRect.w, slotRect.h); frameCtx.clip();
        if (slotData.img) drawCoverImage(frameCtx, slotData.img, slotData, slotRect.x, slotRect.y, slotRect.w, slotRect.h);
        else drawEmptyPlaceholder(frameCtx, slotRect);
        frameCtx.restore();
      });

      // Layer 2: Auto-trimmed & keyed frame on TOP
      frameCtx.drawImage(state.activeKeyedFrame.canvas, 0, 0, w, h);

      if (showRings && slots[state.selectedSlot]) {
        const r = slots[state.selectedSlot];
        frameCtx.save();
        frameCtx.strokeStyle = "#d87d8f";
        frameCtx.lineWidth = Math.max(3, Math.round(Math.min(w, h) * 0.004));
        frameCtx.setLineDash([10, 6]);
        frameCtx.strokeRect(r.x, r.y, r.w, r.h);
        frameCtx.setLineDash([]);
        frameCtx.restore();
      }

      // Layer 3: Texts, motifs, watermark
      drawFrameTexts(frameCtx, w, h);
      drawPlacedMotifs(frameCtx, w, h, showRings);
      drawWatermark(frameCtx, w, h, w, h, { top: 20, right: 20, bottom: 20, left: 20 });

      const filledCount = state.slots.slice(0, tpl.slotsCount).filter((s) => s.img).length;
      frameMeta.textContent = `${tpl.name} • ${w} × ${h} px • ${filledCount}/${tpl.slotsCount}`;
      frameZoom.apply();
      return;
    }

    const w = tpl.width, h = tpl.height;
    frameCanvas.width = w; frameCanvas.height = h;
    drawTemplateBackground(frameCtx, state.template, w, h);
    const slots = tpl.getSlots(w, h).map((s, idx) => ({ ...s, index: idx }));
    state.slotRects = slots;
    slots.forEach((slotRect, idx) => {
      const slotData = state.slots[idx];
      frameCtx.save(); traceSlotPath(frameCtx, slotRect); frameCtx.clip();
      if (slotData.img) { frameCtx.fillStyle = "#ffffff"; frameCtx.fillRect(slotRect.x, slotRect.y, slotRect.w, slotRect.h); drawCoverImage(frameCtx, slotData.img, slotData, slotRect.x, slotRect.y, slotRect.w, slotRect.h); }
      else drawEmptyPlaceholder(frameCtx, slotRect);
      frameCtx.restore();
      drawBorderAroundSlot(frameCtx, state.template, slotRect, idx === state.selectedSlot, showRings);
    });
    drawFrameTexts(frameCtx, w, h);
    drawPlacedMotifs(frameCtx, w, h, showRings);
    drawWatermark(frameCtx, w, h, w, h, { top: 20, right: 20, bottom: 20, left: 20 });
    frameMeta.textContent = `${tpl.name} • ${w} × ${h} px • ${state.slots.slice(0, tpl.slotsCount).filter((s) => s.img).length}/${tpl.slotsCount} ảnh`;
    frameZoom.apply();
  }

  async function applyTemplate(tplKey) {
    state.template = tplKey;
    const tpl = TEMPLATES[tplKey];
    state.customBgColor = null; state.borderStyleOverride = "template";
    state.activeKeyedFrame = null; state.frameLoadError = "";
    customBorderStyleSelect.value = "template";
    customFrameColorInput.value = tpl.defaultBg;
    customFrameColorCode.textContent = tpl.defaultBg.toUpperCase();
    state.topText = tpl.defaultTopText; state.bottomText = tpl.defaultBottomText; state.textColor = tpl.defaultTextColor;
    state.topTextOffX = 0; state.topTextOffY = 0; state.bottomTextOffX = 0; state.bottomTextOffY = 0;
    frameTitleTopInput.value = state.topText; frameTitleBottomInput.value = state.bottomText;
    frameTextColorInput.value = state.textColor; frameTextColorCode.textContent = state.textColor.toUpperCase();

    syncActiveTemplateCards(tplKey);
    refreshSlotPills(); syncPhotoScaleSlider(); frameZoom.reset();

    if (tpl.isCustomFrame && state.customFrameEntry) {
      state.activeKeyedFrame = state.customFrameEntry;
    } else if (tpl.frameSrc) {
      frameMeta.textContent = `Đang nạp và tách nền cho ${tpl.frameSrc}...`;
      try {
        const entry = await loadProcessedFrame(tplKey);
        if (state.template !== tplKey) return;
        state.activeKeyedFrame = entry;
      } catch (err) {
        if (state.template !== tplKey) return;
        state.frameLoadError = err.message;
      }
    }
    renderCanvas();
    triggerCanvasFade();
  }

  /* ---------------- Pointer Drag: Stage Pan vs Edit Elements ---------------- */
  let drag = null;

  function getCanvasCoords(e) {
    const rect = frameCanvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (frameCanvas.width / Math.max(1, rect.width)),
      y: (e.clientY - rect.top) * (frameCanvas.height / Math.max(1, rect.height)),
    };
  }
  function inBox(px, py, box) { return box && px >= box.x && px <= box.x + box.w && py >= box.y && py <= box.y + box.h; }

  framePreviewStage.addEventListener("pointerdown", (e) => {
    // Allow panning entire zoomed frame via "Kéo khung", Space+drag, or middle mouse button
    if (isPanActive() || e.button === 1) {
      e.preventDefault();
      drag = {
        kind: "stagePan",
        sx: e.clientX,
        sy: e.clientY,
        scrollLeft: framePreviewStage.scrollLeft,
        scrollTop: framePreviewStage.scrollTop,
      };
      framePreviewStage.setPointerCapture(e.pointerId);
      framePreviewStage.classList.add("panning");
    }
  });

  framePreviewStage.addEventListener("pointermove", (e) => {
    if (!drag || drag.kind !== "stagePan") return;
    framePreviewStage.scrollLeft = drag.scrollLeft - (e.clientX - drag.sx);
    framePreviewStage.scrollTop = drag.scrollTop - (e.clientY - drag.sy);
  });

  framePreviewStage.addEventListener("pointerup", (e) => {
    if (drag && drag.kind === "stagePan") {
      try { framePreviewStage.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      drag = null;
      framePreviewStage.classList.remove("panning");
    }
  });

  frameCanvas.addEventListener("pointerdown", (e) => {
    if (isPanActive() || e.button === 1) return; // Bubble to stage pan handler
    const pt = getCanvasCoords(e);

    for (let i = state.motifHitBoxes.length - 1; i >= 0; i--) {
      const box = state.motifHitBoxes[i];
      if (inBox(pt.x, pt.y, box)) {
        const m = state.motifs.find((it) => it.id === box.id);
        if (m) {
          state.selectedMotifId = m.id;
          stickerSizeInput.value = Math.min(240, Math.max(20, m.size));
          stickerSizeVal.textContent = `${m.size}px`;
          drag = { kind: "motif", id: m.id, sx: pt.x, sy: pt.y, ox: m.xPct, oy: m.yPct };
          frameCanvas.setPointerCapture(e.pointerId); frameCanvas.classList.add("dragging"); renderCanvas(); return;
        }
      }
    }
    if (inBox(pt.x, pt.y, state.wmHitBox)) {
      state.selectedMotifId = null;
      const cx = state.wmHitBox.x + state.wmHitBox.w / 2, cy = state.wmHitBox.y + state.wmHitBox.h / 2;
      state.wmPosition = "custom"; watermarkPositionSelect.value = "custom"; state.wmCustomX = cx; state.wmCustomY = cy;
      drag = { kind: "watermark", sx: pt.x, sy: pt.y, ox: cx, oy: cy };
      frameCanvas.setPointerCapture(e.pointerId); frameCanvas.classList.add("dragging"); renderCanvas(); return;
    }
    if (inBox(pt.x, pt.y, state.topTextBox)) {
      state.selectedMotifId = null;
      drag = { kind: "topText", sx: pt.x, sy: pt.y, ox: state.topTextOffX, oy: state.topTextOffY };
      frameCanvas.setPointerCapture(e.pointerId); frameCanvas.classList.add("dragging"); return;
    }
    if (inBox(pt.x, pt.y, state.bottomTextBox)) {
      state.selectedMotifId = null;
      drag = { kind: "bottomText", sx: pt.x, sy: pt.y, ox: state.bottomTextOffX, oy: state.bottomTextOffY };
      frameCanvas.setPointerCapture(e.pointerId); frameCanvas.classList.add("dragging"); return;
    }
    for (let i = state.slotRects.length - 1; i >= 0; i--) {
      const r = state.slotRects[i];
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
        state.selectedMotifId = null; state.selectedSlot = r.index;
        refreshSlotPills(); syncPhotoScaleSlider();
        const slot = state.slots[r.index];
        if (!slot.img) {
          // Do NOT open file picker on pointerdown (prevents accidental opens while scrolling on mobile).
          // Wait for pointerup to verify it is a real tap (<= 8px move), not a swipe/scroll.
          drag = { kind: "emptySlotTap", idx: r.index, cx: e.clientX, cy: e.clientY, moved: false };
          renderCanvas();
          return;
        }
        drag = { kind: "slot", idx: r.index, sx: pt.x, sy: pt.y, ox: slot.offX, oy: slot.offY };
        frameCanvas.setPointerCapture(e.pointerId); frameCanvas.classList.add("dragging"); renderCanvas(); return;
      }
    }
  });

  frameCanvas.addEventListener("pointermove", (e) => {
    if (!drag || drag.kind === "stagePan") return;
    if (drag.kind === "emptySlotTap") {
      if (Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) > 8) {
        drag.moved = true;
      }
      return;
    }
    const pt = getCanvasCoords(e), dx = pt.x - drag.sx, dy = pt.y - drag.sy;
    if (drag.kind === "motif") {
      const m = state.motifs.find((it) => it.id === drag.id);
      if (m) { m.xPct = Math.max(0.02, Math.min(0.98, drag.ox + dx / frameCanvas.width)); m.yPct = Math.max(0.02, Math.min(0.98, drag.oy + dy / frameCanvas.height)); renderCanvas(); }
    } else if (drag.kind === "watermark") {
      state.wmCustomX = Math.max(0, Math.min(frameCanvas.width, drag.ox + dx)); state.wmCustomY = Math.max(0, Math.min(frameCanvas.height, drag.oy + dy)); renderCanvas();
    } else if (drag.kind === "topText") { state.topTextOffX = drag.ox + dx; state.topTextOffY = drag.oy + dy; renderCanvas(); }
    else if (drag.kind === "bottomText") { state.bottomTextOffX = drag.ox + dx; state.bottomTextOffY = drag.oy + dy; renderCanvas(); }
    else if (drag.kind === "slot") { const s = state.slots[drag.idx]; s.offX = drag.ox + dx; s.offY = drag.oy + dy; renderCanvas(); }
  });

  let lastEmptyTap = { idx: -1, time: 0 };
  const stopEditDrag = (e) => {
    if (!drag || drag.kind === "stagePan") return;
    if (drag.kind === "emptySlotTap") {
      const { idx, moved } = drag;
      drag = null;
      if (!moved && e.type === "pointerup") {
        const now = Date.now();
        state.selectedSlot = idx;
        refreshSlotPills();
        syncPhotoScaleSlider();
        renderCanvas();
        if (lastEmptyTap.idx === idx && now - lastEmptyTap.time < 350) {
          lastEmptyTap = { idx: -1, time: 0 };
          replaceModeForUpload = true;
          slotFileInput.click();
        } else {
          lastEmptyTap = { idx, time: now };
        }
      }
      return;
    }
    try { frameCanvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    drag = null; frameCanvas.classList.remove("dragging");
  };
  frameCanvas.addEventListener("pointerup", stopEditDrag);
  frameCanvas.addEventListener("pointercancel", stopEditDrag);

  frameCanvas.addEventListener("wheel", (e) => {
    if (isPanActive()) return;
    const slot = state.slots[state.selectedSlot];
    if (!slot || !slot.img) return;
    e.preventDefault();
    slot.scale = Math.max(0.4, Math.min(3.0, +(slot.scale + (e.deltaY < 0 ? 0.08 : -0.08)).toFixed(2)));
    syncPhotoScaleSlider(); renderCanvas();
  }, { passive: false });

  /* ---------------- UI Event Wiring ---------------- */
  templateMenu.addEventListener("click", (e) => {
    if (e.target.closest(".tpl-upload-card")) return;
    const card = e.target.closest(".tpl-card[data-template]");
    if (card) applyTemplate(card.dataset.template);
  });
  addPhotosBtn.addEventListener("click", () => { replaceModeForUpload = false; slotFileInput.click(); });
  replaceSlotBtn.addEventListener("click", () => { replaceModeForUpload = true; slotFileInput.click(); });

  function showBatchUploadMsg(msg) {
    batchUploadMsg.textContent = msg || "";
    batchUploadMsg.classList.toggle("hidden", !msg);
  }

  slotFileInput.addEventListener("change", async () => {
    const files = Array.from(slotFileInput.files || []).filter((f) => f.type.startsWith("image/"));
    slotFileInput.value = "";
    if (!files.length) return;
    const maxSlots = TEMPLATES[state.template].slotsCount;
    showBatchUploadMsg("");

    if (replaceModeForUpload) {
      const img = await loadImageFromFile(files[0]);
      state.slots[state.selectedSlot] = { img, fileName: files[0].name, scale: 1, offX: 0, offY: 0 };
    } else {
      const emptyIndices = [];
      for (let i = 0; i < maxSlots; i++) {
        if (!state.slots[i].img) emptyIndices.push(i);
      }

      if (emptyIndices.length === 0) {
        showBatchUploadMsg(`Các ô đã đầy, bỏ qua ${files.length} ảnh.`);
      } else {
        const count = Math.min(files.length, emptyIndices.length);
        for (let i = 0; i < count; i++) {
          const idx = emptyIndices[i];
          const img = await loadImageFromFile(files[i]);
          state.slots[idx] = { img, fileName: files[i].name, scale: 1, offX: 0, offY: 0 };
        }
        state.selectedSlot = emptyIndices[count - 1];
        const skipped = files.length - count;
        if (skipped > 0) {
          showBatchUploadMsg(`Đã xếp ${count} ảnh, bỏ qua ${skipped} ảnh thừa.`);
        }
      }
    }
    refreshSlotPills(); syncPhotoScaleSlider(); renderCanvas(); triggerCanvasFade();
  });

  clearSlotBtn.addEventListener("click", () => { state.slots[state.selectedSlot] = createEmptySlot(); refreshSlotPills(); syncPhotoScaleSlider(); renderCanvas(); });
  singleStyleGroup.addEventListener("click", (e) => {
    const btn = e.target.closest(".chip-btn");
    if (!btn) return;
    state.singleStyle = btn.dataset.style;
    singleStyleGroup.querySelectorAll(".chip-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderCanvas();
  });
  frameModeGroup.addEventListener("click", (e) => {
    const btn = e.target.closest(".mode-btn");
    if (!btn) return;
    state.singleMode = btn.dataset.mode;
    frameModeGroup.querySelectorAll(".mode-btn").forEach((b) => { b.classList.toggle("active", b === btn); b.setAttribute("aria-pressed", String(b === btn)); });
    renderCanvas();
  });
  frameScaleInput.addEventListener("input", () => { const v = parseInt(frameScaleInput.value, 10); state.frameScale = v / 100; frameScaleVal.textContent = `${v}%`; renderCanvas(); });
  photoScaleInput.addEventListener("input", () => { const v = parseInt(photoScaleInput.value, 10); state.slots[state.selectedSlot].scale = v / 100; photoScaleVal.textContent = `${v}%`; renderCanvas(); });
  resetPhotoPosBtn.addEventListener("click", () => { const s = state.slots[state.selectedSlot]; s.scale = 1; s.offX = 0; s.offY = 0; syncPhotoScaleSlider(); renderCanvas(); });

  frameTitleTopInput.addEventListener("input", () => { state.topText = frameTitleTopInput.value; renderCanvas(); });
  frameTitleBottomInput.addEventListener("input", () => { state.bottomText = frameTitleBottomInput.value; renderCanvas(); });
  frameTextFontSelect.addEventListener("change", () => { state.textFont = frameTextFontSelect.value; renderCanvas(); });
  frameTextColorInput.addEventListener("input", () => { state.textColor = frameTextColorInput.value; frameTextColorCode.textContent = frameTextColorInput.value.toUpperCase(); renderCanvas(); });
  frameTextStrokeInput.addEventListener("input", () => { state.textStroke = frameTextStrokeInput.value; frameTextStrokeCode.textContent = frameTextStrokeInput.value.toUpperCase(); renderCanvas(); });
  frameTextSizeInput.addEventListener("input", () => { const v = parseInt(frameTextSizeInput.value, 10); state.textSizeScale = v / 100; frameTextSizeVal.textContent = `${v}%`; renderCanvas(); });

  customFrameColorInput.addEventListener("input", () => { state.customBgColor = customFrameColorInput.value; customFrameColorCode.textContent = customFrameColorInput.value.toUpperCase(); renderCanvas(); });
  document.querySelectorAll(".swatch-btn").forEach((btn) => btn.addEventListener("click", () => {
    state.customBgColor = btn.dataset.color; customFrameColorInput.value = btn.dataset.color; customFrameColorCode.textContent = btn.dataset.color.toUpperCase(); renderCanvas();
  }));
  resetBgColorBtn.addEventListener("click", () => {
    state.customBgColor = null; const def = TEMPLATES[state.template].defaultBg; customFrameColorInput.value = def; customFrameColorCode.textContent = def.toUpperCase(); renderCanvas();
  });
  customBorderStyleSelect.addEventListener("change", () => { state.borderStyleOverride = customBorderStyleSelect.value; renderCanvas(); });

  motifPalette.addEventListener("click", (e) => {
    const btn = e.target.closest(".motif-btn");
    if (!btn) return;
    const baseSize = Math.max(44, Math.round(Math.min(frameCanvas.width, frameCanvas.height) * 0.14));
    const m = { id: state.nextMotifId++, type: btn.dataset.motif, xPct: 0.2 + ((state.motifs.length * 0.16) % 0.6), yPct: state.motifs.length % 2 === 0 ? 0.12 : 0.88, size: baseSize };
    state.motifs.push(m); state.selectedMotifId = m.id;
    stickerSizeInput.value = Math.min(240, Math.max(20, m.size)); stickerSizeVal.textContent = `${m.size}px`; renderCanvas();
  });
  stickerSizeInput.addEventListener("input", () => {
    const sz = parseInt(stickerSizeInput.value, 10); stickerSizeVal.textContent = `${sz}px`;
    const m = state.motifs.find((it) => it.id === state.selectedMotifId); if (m) { m.size = sz; renderCanvas(); }
  });
  deleteStickerBtn.addEventListener("click", () => { if (state.selectedMotifId === null) return; state.motifs = state.motifs.filter((it) => it.id !== state.selectedMotifId); state.selectedMotifId = null; renderCanvas(); });
  clearStickersBtn.addEventListener("click", () => { state.motifs = []; state.selectedMotifId = null; renderCanvas(); });

  wmTypeTextBtn.addEventListener("click", () => { state.wmType = "text"; wmTypeTextBtn.classList.add("active"); wmTypeLogoBtn.classList.remove("active"); wmTextControls.classList.remove("hidden"); wmLogoControls.classList.add("hidden"); renderCanvas(); });
  wmTypeLogoBtn.addEventListener("click", () => { state.wmType = "logo"; wmTypeLogoBtn.classList.add("active"); wmTypeTextBtn.classList.remove("active"); wmLogoControls.classList.remove("hidden"); wmTextControls.classList.add("hidden"); renderCanvas(); });
  wmLogoUploadBtn.addEventListener("click", () => wmLogoInput.click());
  wmLogoInput.addEventListener("change", async () => {
    const file = wmLogoInput.files?.[0]; wmLogoInput.value = "";
    if (!file || !file.type.startsWith("image/")) return;
    state.wmLogoImg = await loadImageFromFile(file); wmLogoName.textContent = `Đang dùng: ${file.name}`; wmLogoClearBtn.classList.remove("hidden"); renderCanvas();
  });
  wmLogoClearBtn.addEventListener("click", () => { state.wmLogoImg = null; wmLogoName.textContent = "Chưa chọn logo"; wmLogoClearBtn.classList.add("hidden"); renderCanvas(); });
  watermarkInput.addEventListener("input", () => { state.watermark = watermarkInput.value; renderCanvas(); });
  watermarkFontSelect.addEventListener("change", () => { state.wmFont = watermarkFontSelect.value; renderCanvas(); });
  watermarkColorInput.addEventListener("input", () => { state.wmColor = watermarkColorInput.value; watermarkColorCode.textContent = watermarkColorInput.value.toUpperCase(); renderCanvas(); });
  watermarkStyleSelect.addEventListener("change", () => { state.wmStyle = watermarkStyleSelect.value; renderCanvas(); });
  watermarkSizeInput.addEventListener("input", () => { const v = parseInt(watermarkSizeInput.value, 10); state.wmSizeScale = v / 100; watermarkSizeVal.textContent = `${v}%`; renderCanvas(); });
  watermarkOpacityInput.addEventListener("input", () => { const v = parseInt(watermarkOpacityInput.value, 10); state.wmOpacity = v / 100; watermarkOpacityVal.textContent = `${v}%`; renderCanvas(); });
  watermarkPositionSelect.addEventListener("change", () => { state.wmPosition = watermarkPositionSelect.value; if (state.wmPosition !== "custom") { state.wmCustomX = null; state.wmCustomY = null; } renderCanvas(); });

  frameResetBtn.addEventListener("click", () => {
    state.slots = Array.from({ length: 8 }, () => createEmptySlot());
    state.motifs = []; state.selectedMotifId = null; state.selectedSlot = 0; applyTemplate(state.template);
  });

  function buildExportCanvas() {
    const tpl = TEMPLATES[state.template];
    const baseW = frameCanvas.width;
    const baseH = frameCanvas.height;
    const isRealFrame = Boolean((tpl.frameSrc || tpl.isCustomFrame) && state.activeKeyedFrame);

    // If the frame image is small (< 600px wide), upscale canvas proportionally (>= 600px wide)
    // and redraw user photos at full sharpness underneath the frame.
    if (state.template !== "single" && isRealFrame && baseW > 0 && baseW < 600) {
      const scale = 600 / baseW;
      const outW = Math.max(600, Math.round(baseW * scale));
      const outH = Math.round(baseH * scale);

      const expCanvas = document.createElement("canvas");
      expCanvas.width = outW;
      expCanvas.height = outH;
      const expCtx = expCanvas.getContext("2d");
      expCtx.imageSmoothingEnabled = true;
      expCtx.imageSmoothingQuality = "high";

      expCtx.fillStyle = state.customBgColor || "#ffffff";
      expCtx.fillRect(0, 0, outW, outH);

      const scaledSlots = tpl.getSlots(outW, outH).map((s, idx) => ({ ...s, index: idx }));
      scaledSlots.forEach((slotRect, idx) => {
        const slotData = state.slots[idx];
        const scaledSlotData = {
          ...slotData,
          offX: slotData.offX * scale,
          offY: slotData.offY * scale,
        };
        expCtx.save();
        expCtx.beginPath();
        expCtx.rect(slotRect.x, slotRect.y, slotRect.w, slotRect.h);
        expCtx.clip();
        if (slotData.img) drawCoverImage(expCtx, slotData.img, scaledSlotData, slotRect.x, slotRect.y, slotRect.w, slotRect.h);
        else drawEmptyPlaceholder(expCtx, slotRect);
        expCtx.restore();
      });

      expCtx.drawImage(state.activeKeyedFrame.canvas, 0, 0, outW, outH);

      // Temporarily scale overlay positions/sizes without mutating live preview state
      const prevTopX = state.topTextOffX, prevTopY = state.topTextOffY;
      const prevBotX = state.bottomTextOffX, prevBotY = state.bottomTextOffY;
      const prevWmX = state.wmCustomX, prevWmY = state.wmCustomY;
      const prevMotifSizes = state.motifs.map((m) => m.size);
      const prevBoxes = [state.topTextBox, state.bottomTextBox, state.wmHitBox, state.motifHitBoxes];

      state.topTextOffX *= scale; state.topTextOffY *= scale;
      state.bottomTextOffX *= scale; state.bottomTextOffY *= scale;
      if (state.wmCustomX !== null) state.wmCustomX *= scale;
      if (state.wmCustomY !== null) state.wmCustomY *= scale;
      state.motifs.forEach((m) => { m.size *= scale; });

      try {
        drawFrameTexts(expCtx, outW, outH);
        drawPlacedMotifs(expCtx, outW, outH, false);
        const pad = Math.round(20 * scale);
        drawWatermark(expCtx, outW, outH, outW, outH, { top: pad, right: pad, bottom: pad, left: pad });
      } finally {
        state.topTextOffX = prevTopX; state.topTextOffY = prevTopY;
        state.bottomTextOffX = prevBotX; state.bottomTextOffY = prevBotY;
        state.wmCustomX = prevWmX; state.wmCustomY = prevWmY;
        state.motifs.forEach((m, i) => { m.size = prevMotifSizes[i]; });
        [state.topTextBox, state.bottomTextBox, state.wmHitBox, state.motifHitBoxes] = prevBoxes;
      }

      return expCanvas;
    }

    return frameCanvas;
  }

  frameDownloadBtn.addEventListener("click", () => {
    frameDownloadBtn.disabled = true; renderCanvas(false);
    try {
      const targetCanvas = buildExportCanvas();
      targetCanvas.toBlob((blob) => {
        frameDownloadBtn.disabled = false; renderCanvas(true);
        if (!blob) { alert("Không thể xuất ảnh PNG. Hãy thử lại."); return; }
        triggerDownload(blob, `mochipic-${state.template}.png`);
      }, "image/png");
    } catch (_) {
      frameDownloadBtn.disabled = false; renderCanvas(true);
      alert("Trình duyệt chặn xuất ảnh do chạy file://. Hãy mở qua Live Server hoặc python -m http.server.");
    }
  });

  applyTemplateFilters();
  applyTemplate("single");

  /* ---------------- TAB 2: ĐỔI ĐUÔI ẢNH (giữ nguyên) ---------------- */
  const convertDropzone = document.getElementById("convert-dropzone");
  const convertFileInput = document.getElementById("convert-file-input");
  const convertWorkspace = document.getElementById("convert-workspace");
  const convertFormatGroup = document.getElementById("convert-format-group");
  const convertFormatNote = document.getElementById("convert-format-note");
  const jpgQualityWrap = document.getElementById("jpg-quality-wrap");
  const jpgQualityInput = document.getElementById("jpg-quality");
  const jpgQualityValue = document.getElementById("jpg-quality-value");
  const convertPreviewStage = document.getElementById("convert-preview-stage");
  const convertPreviewImg = document.getElementById("convert-preview-img");
  const convertBeforeFormat = document.getElementById("convert-before-format");
  const convertBeforeSize = document.getElementById("convert-before-size");
  const convertBeforeDim = document.getElementById("convert-before-dim");
  const convertAfterFormat = document.getElementById("convert-after-format");
  const convertAfterSize = document.getElementById("convert-after-size");
  const convertAfterDim = document.getElementById("convert-after-dim");
  const convertDiff = document.getElementById("convert-diff");
  const convertResetBtn = document.getElementById("convert-reset-btn");
  const convertDownloadBtn = document.getElementById("convert-download-btn");

  const convertState = { file: null, img: null, format: "png", jpgQuality: 0.95, outputBlob: null, outputExt: "png", outputW: 0, outputH: 0, previewUrl: null };
  const convertZoom = setupZoomController({
    stageEl: convertPreviewStage, targetEl: convertPreviewImg, labelEl: document.getElementById("convert-zoom-label"),
    zoomInBtn: document.getElementById("convert-zoom-in"), zoomOutBtn: document.getElementById("convert-zoom-out"),
    resetBtn: document.getElementById("convert-zoom-reset"),
    getBaseSize: () => (convertState.outputW ? { w: convertState.outputW, h: convertState.outputH } : null),
  });

  const revokeConvertPreview = () => { if (convertState.previewUrl) { URL.revokeObjectURL(convertState.previewUrl); convertState.previewUrl = null; } };
  const setFormatNote = (msg) => { convertFormatNote.textContent = msg || ""; convertFormatNote.classList.toggle("hidden", !msg); };

  function finalizeConversionUI(blob, actualExt, outLabel, outW, outH) {
    convertState.outputBlob = blob; convertState.outputExt = actualExt; convertState.outputW = outW; convertState.outputH = outH;
    revokeConvertPreview();
    if (actualExt === "tiff") {
      const pc = document.createElement("canvas"); pc.width = outW; pc.height = outH;
      const pCtx = pc.getContext("2d"); pCtx.fillStyle = "#ffffff"; pCtx.fillRect(0, 0, outW, outH); pCtx.drawImage(convertState.img, 0, 0, outW, outH);
      convertPreviewImg.src = pc.toDataURL("image/png");
    } else {
      convertState.previewUrl = URL.createObjectURL(blob); convertPreviewImg.src = convertState.previewUrl;
    }
    convertAfterFormat.textContent = outLabel;
    convertAfterSize.textContent = `Dung lượng: ${formatBytes(blob.size)}`;
    convertAfterDim.textContent = `Kích thước: ${outW} × ${outH} px`;
    if (convertState.file.size > 0) {
      const pct = ((blob.size - convertState.file.size) / convertState.file.size) * 100;
      if (Math.abs(pct) < 0.1) { convertDiff.textContent = "≈ Tương đương dung lượng gốc"; convertDiff.classList.remove("larger"); }
      else if (pct < 0) { convertDiff.textContent = `Nhẹ hơn ${Math.abs(pct).toFixed(1)}%`; convertDiff.classList.remove("larger"); }
      else { convertDiff.textContent = `Nặng hơn +${pct.toFixed(1)}%`; convertDiff.classList.add("larger"); }
    } else convertDiff.textContent = "";
    convertDownloadBtn.textContent = `Tải ảnh ${actualExt.toUpperCase()}`;
    convertZoom.apply();
  }

  async function runConversion() {
    if (!convertState.img) return;
    const w = convertState.img.naturalWidth, h = convertState.img.naturalHeight;
    const off = document.createElement("canvas"); off.width = w; off.height = h;
    const ctx = off.getContext("2d");
    if (["jpg", "bmp", "tiff"].includes(convertState.format)) { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(convertState.img, 0, 0, w, h);
    setFormatNote(""); convertDownloadBtn.disabled = true;
    try {
      if (convertState.format === "bmp") { setFormatNote(""); finalizeConversionUI(encodeCanvasToBMP(off), "bmp", "BMP", w, h); return; }
      if (convertState.format === "tiff") { setFormatNote(""); finalizeConversionUI(encodeCanvasToTIFF(off), "tiff", "TIFF", w, h); return; }
      if (convertState.format === "ico") {
        const res = await encodeCanvasToICO(off);
        setFormatNote(res.width !== w || res.height !== h ? `ICO: ${res.width}×${res.height} px` : "");
        finalizeConversionUI(res.blob, "ico", "ICO", res.width, res.height); return;
      }
      const mimeMap = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
      const mime = mimeMap[convertState.format];
      await new Promise((resolve, reject) => {
        off.toBlob((blob) => {
          if (!blob) return reject(new Error("Trình duyệt không hỗ trợ xuất định dạng này."));
          finalizeConversionUI(blob, convertState.format, convertState.format === "jpg" ? `JPG (${convertState.jpgQuality.toFixed(2)})` : convertState.format.toUpperCase(), w, h);
          resolve();
        }, mime, mime === "image/png" ? undefined : (convertState.format === "jpg" ? convertState.jpgQuality : 0.95));
      });
    } catch (err) { alert(err.message); } finally { convertDownloadBtn.disabled = false; }
  }

  bindDropzone(convertDropzone, convertFileInput, async (file) => {
    if (!file.type.startsWith("image/")) { alert("Vui lòng chọn đúng file hình ảnh."); return; }
    try {
      const img = await loadImageFromFile(file);
      convertState.file = file; convertState.img = img;
      convertBeforeFormat.textContent = formatLabelFromMime(file.type, file.name);
      convertBeforeSize.textContent = `Dung lượng: ${formatBytes(file.size)}`;
      convertBeforeDim.textContent = `Kích thước: ${img.naturalWidth} × ${img.naturalHeight} px`;
      convertDropzone.classList.add("hidden"); convertWorkspace.classList.remove("hidden");
      convertZoom.reset(); runConversion();
    } catch (err) { alert(err.message); }
  });

  convertFormatGroup.addEventListener("click", (e) => {
    const btn = e.target.closest(".chip-btn");
    if (!btn) return;
    convertState.format = btn.dataset.format;
    convertFormatGroup.querySelectorAll(".chip-btn").forEach((b) => { b.classList.toggle("active", b === btn); b.setAttribute("aria-pressed", String(b === btn)); });
    jpgQualityWrap.classList.toggle("hidden", convertState.format !== "jpg");
    runConversion();
  });
  jpgQualityInput.addEventListener("input", () => { const v = parseFloat(jpgQualityInput.value); convertState.jpgQuality = v; jpgQualityValue.textContent = v.toFixed(2); if (convertState.format === "jpg") runConversion(); });
  convertResetBtn.addEventListener("click", () => {
    revokeConvertPreview(); convertState.file = null; convertState.img = null; convertState.outputBlob = null; convertState.outputW = 0; convertState.outputH = 0;
    convertZoom.reset(); setFormatNote(""); convertWorkspace.classList.add("hidden"); convertDropzone.classList.remove("hidden");
  });
  convertDownloadBtn.addEventListener("click", () => { if (convertState.outputBlob && convertState.file) triggerDownload(convertState.outputBlob, `${getBaseName(convertState.file.name)}.${convertState.outputExt}`); });
})();
