(() => {
  const $ = id => document.getElementById(id);

  // Theme
  const themeBtn = $('themeToggle');
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const mediaDark = matchMedia('(prefers-color-scheme: dark)');

  function applyTheme(theme, persist = false) {
    document.documentElement.dataset.theme = theme;
    if (themeMeta) themeMeta.content = theme === 'dark' ? '#0b1120' : '#f7f9fc';
    const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    themeBtn.setAttribute('aria-label', label);
    themeBtn.title = label;
    if (persist) {
      try { localStorage.setItem('pagesplit-theme', theme); } catch { }
    }
  }

  applyTheme(document.documentElement.dataset.theme || (mediaDark.matches ? 'dark' : 'light'));
  themeBtn.addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true);
  });
  mediaDark.addEventListener?.('change', e => {
    try { if (!localStorage.getItem('pagesplit-theme')) applyTheme(e.matches ? 'dark' : 'light'); } catch { }
  });

  // Easter egg ("ChikuPiku ♥")
  const eggToast = $('eggToast');
  let eggTimer;

  function dismissEgg() {
    clearTimeout(eggTimer);
    eggToast.classList.remove('show');
  }

  function spawnParticles(originEl) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = originEl
      ? originEl.getBoundingClientRect()
      : { left: innerWidth / 2, top: innerHeight - 54, width: 0, height: 0 };
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const symbols = ['✦', '♥', '✧', '·'];
    const colors = ['var(--blue)', '#ec4899', '#8b5cf6', 'var(--green)'];

    for (let i = 0; i < 14; i++) {
      const p = document.createElement('span');
      p.className = 'egg-particle';
      p.textContent = symbols[i % symbols.length];
      p.style.color = colors[i % colors.length];
      const angle = (Math.PI * 2 * i) / 14 + (Math.random() - 0.5) * 0.35;
      const dist = 45 + Math.random() * 65;
      p.style.left = cx + 'px';
      p.style.top = cy + 'px';
      p.style.setProperty('--tx', Math.cos(angle) * dist + 'px');
      p.style.setProperty('--ty', (Math.sin(angle) * dist - 18) + 'px');
      p.style.setProperty('--rot', Math.round((Math.random() - 0.5) * 140) + 'deg');
      document.body.appendChild(p);
      setTimeout(() => p.remove(), 1200);
    }
  }

  function revealChikuPiku(originEl) {
    dismissEgg();
    void eggToast.offsetWidth;
    eggToast.classList.add('show');
    spawnParticles(originEl);
    eggTimer = setTimeout(dismissEgg, 4500);
  }

  function onMultiClick(el, target, windowMs) {
    let clicks = 0, timer;
    el.addEventListener('click', () => {
      clearTimeout(timer);
      if (++clicks >= target) {
        clicks = 0;
        revealChikuPiku(el);
      } else {
        timer = setTimeout(() => { clicks = 0; }, windowMs);
      }
    });
  }

  eggToast.addEventListener('click', dismissEgg);
  onMultiClick($('brand'), 5, 1800);
  onMultiClick($('eyebrowStar'), 3, 1500);

  let keyBuffer = '';
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && eggToast.classList.contains('show')) return dismissEgg();
    if (e.target?.closest('input, textarea, select')) return;
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
    keyBuffer = (keyBuffer + e.key.toLowerCase()).slice(-6);
    if (keyBuffer === 'khlara') {
      keyBuffer = '';
      revealChikuPiku();
    }
  });

  // App state & helpers
  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  const MODE_CONTROLS = {
    ranges: 'rangeControls',
    extract: 'extractControls',
    interval: 'intervalControls',
    compress: 'compressionControls',
    image: 'imageControls',
    merge: 'mergeControls',
  };

  const MODE_UI = {
    singlePdf: {
      sectionTitle: 'Add your PDF',
      dropTitle: 'Drop your PDF here',
      dropSubtitle: "or choose a file from your device · PDF up to your browser's available memory",
      browseLabel: 'Choose PDF',
      addMoreLabel: 'Change PDF',
      accept: 'application/pdf,.pdf',
      multiple: false,
    },
    merge: {
      sectionTitle: 'Add PDFs to merge',
      dropTitle: 'Drop your PDFs here',
      dropSubtitle: 'or choose two or more PDFs from your device · reorder them after adding',
      browseLabel: 'Choose PDFs',
      addMoreLabel: 'Add PDFs',
      accept: 'application/pdf,.pdf',
      multiple: true,
    },
    image: {
      sectionTitle: 'Add your images',
      dropTitle: 'Drop your images here',
      dropSubtitle: 'JPG, PNG or WebP · choose one or multiple images from your device',
      browseLabel: 'Choose images',
      addMoreLabel: 'Add images',
      accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
      multiple: true,
    },
  };

  const ACTION_LABELS = {
    each: 'Split PDF',
    ranges: 'Split PDF',
    extract: 'Extract pages',
    interval: 'Split PDF',
    compress: 'Compress PDF',
    merge: 'Merge PDFs',
    image: 'Compress images',
  };

  const fileInput = $('file');
  const drop = $('drop');
  const fileTray = $('fileTray');
  const fileList = $('fileList');
  const fileTraySummary = $('fileTraySummary');
  const addMoreBtn = $('addMore');
  const actionBtn = $('split');

  let sourceFile = null;
  let sourceBytes = null;
  let sourceStatus = '';
  let sourceReading = false;
  let pageCount = 0;
  let mode = 'each';
  let outputs = [];
  let objectUrls = [];
  let selectedImages = [];
  let mergeQueue = [];
  let busy = false;

  const getUiConfig = () => MODE_UI[mode === 'merge' || mode === 'image' ? mode : 'singlePdf'];

  const isPdfFile = file => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const isImageFile = file => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
    || /\.(jpe?g|png|webp)$/i.test(file.name);

  const setStatus = (msg, isError = false) => {
    $('status').textContent = msg;
    $('status').style.color = isError ? 'var(--danger)' : '';
  };

  const formatSize = n => n < 1024 * 1024
    ? (n / 1024).toFixed(1) + ' KB'
    : (n / 1024 / 1024).toFixed(2) + ' MB';

  const safeBase = () => (sourceFile?.name || 'pagesplit')
    .replace(/\.pdf$/i, '')
    .replace(/[^\w.-]+/g, '_') || 'document';

  function updateActionButton() {
    actionBtn.textContent = ACTION_LABELS[mode] || 'Run';
    if (busy) {
      actionBtn.disabled = true;
      return;
    }
    if (mode === 'image') actionBtn.disabled = selectedImages.length === 0;
    else if (mode === 'merge') actionBtn.disabled = mergeQueue.length < 2;
    else actionBtn.disabled = !sourceBytes;
  }

  function updateReadyStatus() {
    if (mode === 'image') {
      setStatus(selectedImages.length
        ? `Ready to compress ${selectedImages.length} image${selectedImages.length === 1 ? '' : 's'}.`
        : 'Choose one or more images to compress.');
    } else if (mode === 'merge') {
      setStatus(mergeQueue.length >= 2
        ? `Ready to merge ${mergeQueue.length} PDFs.`
        : mergeQueue.length === 1
          ? 'Add at least one more PDF to merge.'
          : 'Choose at least two PDFs to merge.');
    } else if (sourceReading) {
      setStatus('Reading your PDF…');
    } else if (sourceBytes) {
      const verb = mode === 'compress' ? 'compress' : mode === 'extract' ? 'extract from' : 'split';
      setStatus(`Ready to ${verb} ${pageCount} page${pageCount === 1 ? '' : 's'}.`);
    } else {
      setStatus('Choose a PDF to get started.');
    }
  }

  function clearResults() {
    objectUrls.forEach(url => URL.revokeObjectURL(url));
    objectUrls = [];
    outputs = [];
    $('results').classList.add('hidden');
    $('resultList').innerHTML = '';
  }

  function saveBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function canvasToJpegBytes(canvas, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        blob => blob
          ? blob.arrayBuffer().then(buf => resolve(new Uint8Array(buf)), reject)
          : reject(Error('This browser could not encode the image.')),
        'image/jpeg',
        quality
      );
    });
  }

  function createFileRow({ badgeText, badgeClass = '', orderNum = null, name, sub, actions = [] }) {
    const row = document.createElement('div');
    row.className = 'file-row';

    if (orderNum !== null) {
      const order = document.createElement('span');
      order.className = 'file-order';
      order.textContent = orderNum;
      row.append(order);
    }

    const badge = document.createElement('div');
    badge.className = badgeClass ? `pdficon ${badgeClass}` : 'pdficon';
    badge.textContent = badgeText;

    const meta = document.createElement('div');
    meta.className = 'fileinfo';
    const nameEl = document.createElement('div');
    nameEl.className = 'filename';
    nameEl.textContent = name;
    const subEl = document.createElement('div');
    subEl.className = 'filesub';
    subEl.textContent = sub;
    meta.append(nameEl, subEl);

    row.append(badge, meta);

    if (actions.length) {
      const actWrap = document.createElement('div');
      actWrap.className = 'row-actions';
      actions.forEach(({ label, title, disabled = false, onClick }) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'secondary';
        btn.textContent = label;
        btn.title = title;
        btn.setAttribute('aria-label', title);
        btn.disabled = disabled;
        btn.onclick = onClick;
        actWrap.append(btn);
      });
      row.append(actWrap);
    }

    return row;
  }

  function renderFileArea() {
    const cfg = getUiConfig();
    $('fileSectionTitle').textContent = cfg.sectionTitle;
    $('dropTitle').textContent = cfg.dropTitle;
    $('dropSubtitle').textContent = cfg.dropSubtitle;
    $('browse').textContent = cfg.browseLabel;
    addMoreBtn.textContent = cfg.addMoreLabel;
    fileInput.accept = cfg.accept;
    fileInput.multiple = cfg.multiple;

    fileList.innerHTML = '';

    if (mode === 'merge') {
      const hasFiles = mergeQueue.length > 0;
      drop.classList.toggle('hidden', hasFiles);
      fileTray.classList.toggle('hidden', !hasFiles);

      const totalPages = mergeQueue.reduce((sum, item) => sum + item.pages, 0);
      fileTraySummary.textContent = `${mergeQueue.length} PDF${mergeQueue.length === 1 ? '' : 's'} queued · ${totalPages} total page${totalPages === 1 ? '' : 's'}`;

      mergeQueue.forEach((item, index) => {
        fileList.append(createFileRow({
          badgeText: 'PDF',
          orderNum: index + 1,
          name: item.file.name,
          sub: `${formatSize(item.file.size)} · ${item.pages} page${item.pages === 1 ? '' : 's'}`,
          actions: [
            {
              label: '↑',
              title: 'Move up',
              disabled: index === 0,
              onClick: () => {
                [mergeQueue[index - 1], mergeQueue[index]] = [mergeQueue[index], mergeQueue[index - 1]];
                renderFileArea();
              },
            },
            {
              label: '↓',
              title: 'Move down',
              disabled: index === mergeQueue.length - 1,
              onClick: () => {
                [mergeQueue[index], mergeQueue[index + 1]] = [mergeQueue[index + 1], mergeQueue[index]];
                renderFileArea();
              },
            },
            {
              label: '✕',
              title: 'Remove',
              onClick: () => {
                mergeQueue.splice(index, 1);
                clearResults();
                renderFileArea();
                updateActionButton();
                updateReadyStatus();
              },
            },
          ],
        }));
      });
    } else if (mode === 'image') {
      const hasFiles = selectedImages.length > 0;
      drop.classList.toggle('hidden', hasFiles);
      fileTray.classList.toggle('hidden', !hasFiles);

      const totalSize = selectedImages.reduce((sum, f) => sum + f.size, 0);
      fileTraySummary.textContent = `${selectedImages.length} image${selectedImages.length === 1 ? '' : 's'} selected · ${formatSize(totalSize)}`;

      selectedImages.forEach((file, index) => {
        fileList.append(createFileRow({
          badgeText: 'IMG',
          badgeClass: 'img',
          name: file.name,
          sub: formatSize(file.size),
          actions: [
            {
              label: '✕',
              title: 'Remove',
              onClick: () => {
                selectedImages.splice(index, 1);
                clearResults();
                renderFileArea();
                updateActionButton();
                updateReadyStatus();
              },
            },
          ],
        }));
      });
    } else {
      const hasFile = !!sourceFile;
      drop.classList.toggle('hidden', hasFile);
      fileTray.classList.toggle('hidden', !hasFile);

      if (sourceFile) {
        fileTraySummary.textContent = '1 PDF selected';
        fileList.append(createFileRow({
          badgeText: 'PDF',
          name: sourceFile.name,
          sub: sourceStatus,
          actions: [
            {
              label: '✕',
              title: 'Remove PDF',
              onClick: () => {
                sourceFile = null;
                sourceBytes = null;
                sourceStatus = '';
                sourceReading = false;
                pageCount = 0;
                clearResults();
                renderFileArea();
                updateActionButton();
                updateReadyStatus();
              },
            },
          ],
        }));
      }
    }

    updateActionButton();
  }

  function showOutputs() {
    $('resultList').innerHTML = '';
    outputs.forEach(item => {
      const isImg = item.type === 'image/jpeg';
      const url = URL.createObjectURL(new Blob([item.bytes], { type: item.type || 'application/pdf' }));
      objectUrls.push(url);

      const row = document.createElement('div');
      row.className = 'result-item';

      const ico = document.createElement('span');
      ico.className = isImg ? 'pdficon img' : 'pdficon';
      ico.textContent = isImg ? 'IMG' : 'PDF';

      const meta = document.createElement('div');
      meta.className = 'rmeta';
      const name = document.createElement('span');
      name.className = 'rname';
      name.textContent = item.name;
      const size = document.createElement('span');
      size.className = 'rsize';
      size.textContent = formatSize(item.bytes.length);
      meta.append(name, size);

      const link = document.createElement('a');
      link.className = 'download';
      link.href = url;
      link.download = item.name;
      link.textContent = 'Download';

      row.append(ico, meta, link);
      $('resultList').append(row);
    });

    const unit = outputs[0]?.type === 'image/jpeg' ? 'image' : 'PDF';
    $('resultCount').textContent = `${outputs.length} ${unit}${outputs.length === 1 ? '' : 's'} created`;
    $('zip').classList.toggle('hidden', outputs.length < 2);
    $('zip').disabled = false;
    $('results').classList.remove('hidden');
  }

  // Mode switching
  function setMode(next) {
    mode = next;
    document.querySelectorAll('.mode').forEach(b => {
      const active = b.dataset.mode === mode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    Object.entries(MODE_CONTROLS).forEach(([key, id]) => $(id).classList.toggle('hidden', mode !== key));

    clearResults();
    renderFileArea();
    updateReadyStatus();
  }

  document.querySelectorAll('.mode').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));

  $('quality').addEventListener('input', () => {
    $('qualityValue').textContent = $('quality').value + '%';
  });

  $('compressionMethod').addEventListener('change', () => {
    const isTarget = $('compressionMethod').value === 'target';
    $('qualityOptions').classList.toggle('hidden', isTarget);
    $('targetOptions').classList.toggle('hidden', !isTarget);
  });

  // Unified file loading & drag-and-drop
  $('browse').onclick = addMoreBtn.onclick = () => fileInput.click();

  function loadSinglePdf(file) {
    if (!isPdfFile(file)) {
      return setStatus('Please choose a PDF file.', true);
    }

    sourceFile = file;
    sourceBytes = null;
    sourceReading = true;
    pageCount = 0;
    sourceStatus = `${formatSize(file.size)} · Reading PDF…`;
    clearResults();
    renderFileArea();
    setStatus('Reading your PDF…');

    file.arrayBuffer()
      .then(async bytes => {
        const doc = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: false });
        if (sourceFile !== file) return;
        pageCount = doc.getPageCount();
        sourceBytes = new Uint8Array(bytes);
        sourceReading = false;
        sourceStatus = `${formatSize(file.size)} · ${pageCount} page${pageCount === 1 ? '' : 's'}`;
        renderFileArea();
        updateReadyStatus();
      })
      .catch(err => {
        if (sourceFile !== file) return;
        sourceBytes = null;
        sourceReading = false;
        sourceStatus = 'Could not read file';
        renderFileArea();
        setStatus(
          /encrypted|password/i.test(err.message)
            ? 'This PDF appears to be password-protected. Please use an unlocked PDF.'
            : 'Could not read this PDF. It may be damaged or unsupported.',
          true
        );
      });
  }

  async function loadMergePdfs(files) {
    const valid = files.filter(isPdfFile);
    const rejected = files.length - valid.length;
    if (!valid.length) {
      return setStatus('Please choose PDF files to merge.', true);
    }

    clearResults();
    setStatus('Reading selected PDFs…');

    let added = 0;
    let failedMsg = '';

    for (const file of valid) {
      try {
        const buf = await file.arrayBuffer();
        const doc = await PDFLib.PDFDocument.load(buf, { ignoreEncryption: false });
        mergeQueue.push({
          file,
          bytes: new Uint8Array(buf),
          pages: doc.getPageCount(),
        });
        added++;
      } catch (err) {
        failedMsg = /encrypted|password/i.test(err.message)
          ? `${file.name} is password-protected. Please use unlocked PDFs.`
          : `Could not read ${file.name}.`;
      }
    }

    renderFileArea();

    if (failedMsg) setStatus(failedMsg, true);
    else if (rejected > 0) setStatus(`Added ${added} PDF${added === 1 ? '' : 's'}. Ignored ${rejected} non-PDF file${rejected === 1 ? '' : 's'}.`, true);
    else updateReadyStatus();
  }

  function loadImages(files) {
    const valid = files.filter(isImageFile);
    const rejected = files.length - valid.length;
    if (!valid.length) {
      return setStatus('Please choose JPG, PNG, or WebP images.', true);
    }

    selectedImages.push(...valid);
    clearResults();
    renderFileArea();

    if (rejected > 0) {
      setStatus(`Added ${valid.length} image${valid.length === 1 ? '' : 's'}. Ignored ${rejected} unsupported file${rejected === 1 ? '' : 's'}.`, true);
    } else {
      updateReadyStatus();
    }
  }

  function handleIncomingFiles(fileListObj) {
    const files = Array.from(fileListObj || []);
    if (!files.length) return;
    if (mode === 'merge') loadMergePdfs(files);
    else if (mode === 'image') loadImages(files);
    else loadSinglePdf(files[0]);
  }

  fileInput.addEventListener('change', e => {
    handleIncomingFiles(e.target.files);
    fileInput.value = '';
  });

  [drop, fileTray].forEach(target => {
    ['dragenter', 'dragover'].forEach(ev => target.addEventListener(ev, e => {
      e.preventDefault();
      target.classList.add('over');
    }));

    target.addEventListener('dragleave', e => {
      if (target.contains(e.relatedTarget)) return;
      target.classList.remove('over');
    });

    target.addEventListener('drop', e => {
      e.preventDefault();
      target.classList.remove('over');
      handleIncomingFiles(e.dataTransfer.files);
    });
  });

  // PDF splitting & compression
  function parseGroups(raw) {
    if (!raw.trim()) throw Error('Enter at least one page or range.');
    return raw.split(',').map(part => {
      const s = part.trim();
      if (!s) throw Error('There is an empty item in your page list.');
      const m = s.match(/^(\d+)\s*(?:-\s*(\d+))?$/);
      if (!m) throw Error('Use page numbers and ranges like 1, 3-5, 8.');
      const start = Number(m[1]);
      const end = m[2] ? Number(m[2]) : start;
      if (start < 1 || end < start || end > pageCount) {
        throw Error(`Page numbers must be between 1 and ${pageCount}.`);
      }
      return Array.from({ length: end - start + 1 }, (_, i) => start - 1 + i);
    });
  }

  async function makePdf(srcDoc, indices) {
    const out = await PDFLib.PDFDocument.create();
    const copied = await out.copyPages(srcDoc, indices);
    copied.forEach(p => out.addPage(p));
    return out.save();
  }

  async function compressPdf() {
    if (!window.pdfjsLib) {
      throw Error('The PDF rendering library did not load. Check your internet connection and refresh the page.');
    }

    const useTarget = $('compressionMethod').value === 'target';
    const targetBytes = Number($('targetMB').value) * 1024 * 1024;
    if (useTarget && (!Number.isFinite(targetBytes) || targetBytes <= 0)) {
      throw Error('Enter a target size greater than zero MB.');
    }

    const pdf = await pdfjsLib.getDocument({ data: sourceBytes.slice() }).promise;
    const qualities = useTarget ? [0.85, 0.7, 0.55, 0.4, 0.28, 0.18, 0.1] : [Number($('quality').value) / 100];
    let bestBytes = null, bestQuality = null;

    for (let attempt = 0; attempt < qualities.length; attempt++) {
      const quality = qualities[attempt];
      const pct = Math.round(quality * 100);
      setStatus(`Compressing at ${pct}% image quality (attempt ${attempt + 1} of ${qualities.length})…`);

      const out = await PDFLib.PDFDocument.create();
      for (let i = 1; i <= pdf.numPages; i++) {
        setStatus(`Compressing page ${i} of ${pdf.numPages} at ${pct}%…`);
        const page = await pdf.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.max(0.75, Math.min(1.6, 2500 / Math.max(base.width, base.height)));
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext('2d', { alpha: false });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({ canvasContext: ctx, viewport }).promise;
        const jpgBytes = await canvasToJpegBytes(canvas, quality);
        const image = await out.embedJpg(jpgBytes);
        out.addPage([base.width, base.height]).drawImage(image, { x: 0, y: 0, width: base.width, height: base.height });

        canvas.width = canvas.height = 1;
        page.cleanup();
      }

      bestBytes = await out.save();
      bestQuality = quality;
      if (!useTarget || bestBytes.length <= targetBytes) break;
    }

    outputs = [{ name: safeBase() + '_compressed.pdf', bytes: bestBytes }];
    showOutputs();

    const reduction = Math.round((1 - bestBytes.length / sourceBytes.length) * 100);
    const sizeText = reduction >= 0 ? `${reduction}% smaller` : `${Math.abs(reduction)}% larger`;
    const targetNote = useTarget
      ? (bestBytes.length <= targetBytes
        ? ' Target reached.'
        : ' Could not reach the requested size at the lowest quality; this is the smallest attempt.')
      : '';

    setStatus(`Compression complete: ${formatSize(bestBytes.length)} (${sizeText} than original), using ${Math.round(bestQuality * 100)}% image quality.${targetNote}`);
  }

  // Image compression
  async function compressOneImage(file, targetBytes) {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close?.();

    let low = 0.03, high = 0.95;
    let best = await canvasToJpegBytes(canvas, high);
    if (best.length > targetBytes) {
      best = null;
      for (let i = 0; i < 9; i++) {
        const q = (low + high) / 2;
        const bytes = await canvasToJpegBytes(canvas, q);
        if (bytes.length <= targetBytes) { best = bytes; low = q; }
        else high = q;
      }
      if (!best) best = await canvasToJpegBytes(canvas, 0.03);
    }

    canvas.width = canvas.height = 1;
    return best;
  }

  async function runCompressImages() {
    if (!selectedImages.length) return setStatus('Choose at least one image first.', true);
    const targetBytes = Number($('imageTarget').value) * ($('imageUnit').value === 'MB' ? 1024 * 1024 : 1024);
    if (!Number.isFinite(targetBytes) || targetBytes < 1024) {
      return setStatus('Enter a valid target size of at least 1 KB.', true);
    }

    for (let i = 0; i < selectedImages.length; i++) {
      const file = selectedImages[i];
      if (!isImageFile(file)) throw Error(`${file.name} is not a supported image.`);
      setStatus(`Compressing image ${i + 1} of ${selectedImages.length}: ${file.name}…`);
      const bytes = await compressOneImage(file, targetBytes);
      const base = file.name.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_') || 'image';
      outputs.push({ name: `${base}_compressed.jpg`, bytes, type: 'image/jpeg' });
    }

    showOutputs();
    const details = outputs.map((o, i) => `${selectedImages[i].name}: ${formatSize(o.bytes.length)}`).join(' · ');
    setStatus(`Finished compressing ${outputs.length} image(s). ${details}`);
  }

  // PDF Merging
  async function runMergePdfs() {
    if (mergeQueue.length < 2) return setStatus('Select at least two PDFs first.', true);

    const mergedDoc = await PDFLib.PDFDocument.create();
    for (let i = 0; i < mergeQueue.length; i++) {
      setStatus(`Merging PDF ${i + 1} of ${mergeQueue.length}: ${mergeQueue[i].file.name}…`);
      const src = await PDFLib.PDFDocument.load(mergeQueue[i].bytes);
      const copiedPages = await mergedDoc.copyPages(src, src.getPageIndices());
      copiedPages.forEach(page => mergedDoc.addPage(page));
    }

    const mergedBytes = await mergedDoc.save();
    let outName = ($('mergeName').value || 'merged.pdf').trim().replace(/[^\w.-]+/g, '_');
    if (!outName.toLowerCase().endsWith('.pdf')) outName += '.pdf';

    outputs = [{ name: outName, bytes: mergedBytes }];
    showOutputs();
    setStatus(`Merged ${mergeQueue.length} PDFs (${mergedDoc.getPageCount()} pages total, ${formatSize(mergedBytes.length)}).`);
  }

  // Unified primary action
  actionBtn.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    $('zip').disabled = true;
    clearResults();
    updateActionButton();

    try {
      if (mode === 'image') {
        await runCompressImages();
      } else if (mode === 'merge') {
        await runMergePdfs();
      } else if (mode === 'compress') {
        if (!sourceBytes) return;
        await compressPdf();
      } else {
        if (!sourceBytes) return;
        setStatus('Splitting your PDF…');

        let groups = [];
        if (mode === 'each') groups = Array.from({ length: pageCount }, (_, i) => [i]);
        else if (mode === 'ranges') groups = parseGroups($('ranges').value);
        else if (mode === 'extract') groups = parseGroups($('pages').value);
        else if (mode === 'interval') {
          const n = Number($('interval').value);
          if (!Number.isInteger(n) || n < 1) throw Error('Enter a whole number greater than zero.');
          for (let i = 0; i < pageCount; i += n) {
            groups.push(Array.from({ length: Math.min(n, pageCount - i) }, (_, j) => i + j));
          }
        }

        if (!groups.length) throw Error('No pages selected.');
        if (groups.length > 500) throw Error('Please create 500 or fewer output files at a time.');

        const srcDoc = await PDFLib.PDFDocument.load(sourceBytes);
        const base = safeBase();
        outputs = [];

        for (let i = 0; i < groups.length; i++) {
          const indices = groups[i];
          const bytes = await makePdf(srcDoc, indices);
          const suffix = mode === 'each'
            ? 'page_' + String(indices[0] + 1).padStart(3, '0')
            : mode === 'ranges'
              ? `pages_${indices[0] + 1}-${indices[indices.length - 1] + 1}`
              : (mode === 'extract' ? 'extract_' : 'part_') + String(i + 1).padStart(2, '0');
          outputs.push({ name: `${base}_${suffix}.pdf`, bytes });
          setStatus(`Creating PDF ${i + 1} of ${groups.length}…`);
        }

        showOutputs();
        setStatus(`Done! Your ${outputs.length} PDF file${outputs.length === 1 ? ' is' : 's are'} ready to download.`);
      }
    } catch (err) {
      setStatus(err.message || 'Something went wrong while processing your files.', true);
    } finally {
      busy = false;
      updateActionButton();
    }
  });

  // ZIP & Reset
  $('zip').addEventListener('click', async () => {
    if (!outputs.length) return;
    $('zip').disabled = true;
    setStatus('Preparing ZIP archive…');
    try {
      const zip = new JSZip();
      outputs.forEach(o => zip.file(o.name, o.bytes));
      const blob = await zip.generateAsync({ type: 'blob' });
      const zipName = mode === 'image' ? 'pagesplit_images.zip' : `${safeBase()}_split_files.zip`;
      saveBlob(blob, zipName);
      setStatus('ZIP download is ready.');
    } catch {
      setStatus('Could not create ZIP. Try downloading the files individually.', true);
    } finally {
      $('zip').disabled = false;
    }
  });

  $('reset').addEventListener('click', () => {
    if (mode === 'image') {
      selectedImages = [];
      $('imageTarget').value = '200';
      $('imageUnit').value = 'KB';
    } else if (mode === 'merge') {
      mergeQueue = [];
      $('mergeName').value = 'merged.pdf';
    } else {
      sourceFile = null;
      sourceBytes = null;
      sourceStatus = '';
      sourceReading = false;
      pageCount = 0;
      $('ranges').value = '';
      $('pages').value = '';
      $('interval').value = '5';
      $('quality').value = '65';
      $('qualityValue').textContent = '65%';
      $('compressionMethod').value = 'quality';
      $('qualityOptions').classList.remove('hidden');
      $('targetOptions').classList.add('hidden');
      $('targetMB').value = '2';
    }

    clearResults();
    renderFileArea();
    updateReadyStatus();
  });

  // Initial render
  setMode('each');
})();
