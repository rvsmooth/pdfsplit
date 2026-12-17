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

  const fileInput = $('file');
  const drop = $('drop');
  const filebar = $('filebar');
  const splitBtn = $('split');

  let sourceFile = null;
  let sourceBytes = null;
  let pageCount = 0;
  let mode = 'each';
  let outputs = [];
  let objectUrls = [];
  let selectedImages = [];
  let mergeQueue = [];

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

  function showOutputs() {
    $('resultList').innerHTML = '';
    outputs.forEach(item => {
      const url = URL.createObjectURL(new Blob([item.bytes], { type: item.type || 'application/pdf' }));
      objectUrls.push(url);

      const row = document.createElement('div');
      row.className = 'result-item';

      const ico = document.createElement('span');
      ico.className = 'pdficon';
      ico.textContent = item.type === 'image/jpeg' ? 'IMG' : 'PDF';

      const name = document.createElement('span');
      name.className = 'rname';
      name.textContent = item.name;

      const link = document.createElement('a');
      link.className = 'download';
      link.href = url;
      link.download = item.name;
      link.textContent = 'Download';

      row.append(ico, name, link);
      $('resultList').append(row);
    });

    const unit = outputs[0]?.type === 'image/jpeg' ? 'image' : 'PDF';
    $('resultCount').textContent = `${outputs.length} ${unit}${outputs.length === 1 ? '' : 's'} created`;
    $('results').classList.remove('hidden');
  }

  // Mode switching
  function setMode(next) {
    mode = next;
    document.querySelectorAll('.mode').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    Object.entries(MODE_CONTROLS).forEach(([key, id]) => $(id).classList.toggle('hidden', mode !== key));

    const standaloneMode = mode === 'image' || mode === 'merge';
    drop.classList.toggle('hidden', standaloneMode || !!sourceFile);
    filebar.classList.toggle('hidden', standaloneMode || !sourceFile);
    splitBtn.classList.toggle('hidden', standaloneMode);
    $('reset').classList.toggle('hidden', standaloneMode);
    $('zip').disabled = false;

    clearResults();
    if (mode === 'image') setStatus('Choose one or more images to compress.');
    else if (mode === 'merge') {
      setStatus(mergeQueue.length >= 2
        ? `Ready to merge ${mergeQueue.length} PDFs.`
        : 'Choose at least two PDFs to merge.');
    }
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

  $('imageFiles').addEventListener('change', e => {
    selectedImages = Array.from(e.target.files || []);
    $('imageSelection').textContent = selectedImages.length
      ? `${selectedImages.length} image(s) selected · ${selectedImages.map(f => f.name).join(', ')}`
      : 'You can select multiple images.';
    clearResults();
    setStatus(selectedImages.length ? `Ready to compress ${selectedImages.length} image(s).` : 'Choose one or more images.');
  });

  // PDF loading & drag-and-drop
  $('browse').onclick = $('change').onclick = () => fileInput.click();

  function loadFile(file) {
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      return setStatus('Please choose a PDF file.', true);
    }

    sourceFile = file;
    sourceBytes = null;
    pageCount = 0;
    clearResults();

    $('filename').textContent = file.name;
    $('filesub').textContent = formatSize(file.size) + ' · Reading PDF…';
    filebar.classList.remove('hidden');
    drop.classList.add('hidden');
    splitBtn.disabled = true;
    setStatus('Reading your PDF…');

    file.arrayBuffer()
      .then(async bytes => {
        const doc = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: false });
        pageCount = doc.getPageCount();
        sourceBytes = new Uint8Array(bytes);
        $('filesub').textContent = `${formatSize(file.size)} · ${pageCount} page${pageCount === 1 ? '' : 's'}`;
        splitBtn.disabled = false;
        setStatus(`Ready to split ${pageCount} pages.`);
      })
      .catch(err => {
        sourceFile = null;
        sourceBytes = null;
        splitBtn.disabled = true;
        setStatus(
          /encrypted|password/i.test(err.message)
            ? 'This PDF appears to be password-protected. Please use an unlocked PDF.'
            : 'Could not read this PDF. It may be damaged or unsupported.',
          true
        );
        $('filesub').textContent = 'Could not read file';
      });
  }

  fileInput.addEventListener('change', e => {
    loadFile(e.target.files[0]);
    fileInput.value = '';
  });

  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => {
    e.preventDefault();
    drop.classList.add('over');
  }));

  drop.addEventListener('dragleave', e => {
    e.preventDefault();
    drop.classList.remove('over');
  });

  drop.addEventListener('drop', e => {
    e.preventDefault();
    drop.classList.remove('over');
    loadFile(e.dataTransfer.files[0]);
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
    $('zip').disabled = false;
  }

  splitBtn.addEventListener('click', async () => {
    if (!sourceBytes) return;
    splitBtn.disabled = true;
    $('zip').disabled = true;
    clearResults();
    setStatus('Splitting your PDF…');

    try {
      if (mode === 'compress') return await compressPdf();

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
      $('zip').disabled = false;
    } catch (err) {
      setStatus(err.message || 'Something went wrong while splitting the PDF.', true);
    } finally {
      splitBtn.disabled = !sourceBytes;
    }
  });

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

  $('compressImages').addEventListener('click', async () => {
    if (!selectedImages.length) return setStatus('Choose at least one image first.', true);
    const targetBytes = Number($('imageTarget').value) * ($('imageUnit').value === 'MB' ? 1024 * 1024 : 1024);
    if (!Number.isFinite(targetBytes) || targetBytes < 1024) {
      return setStatus('Enter a valid target size of at least 1 KB.', true);
    }

    const button = $('compressImages');
    button.disabled = true;
    $('zip').disabled = true;
    clearResults();

    try {
      for (let i = 0; i < selectedImages.length; i++) {
        const file = selectedImages[i];
        if (!file.type.startsWith('image/')) throw Error(`${file.name} is not a supported image.`);
        setStatus(`Compressing image ${i + 1} of ${selectedImages.length}: ${file.name}…`);
        const bytes = await compressOneImage(file, targetBytes);
        const base = file.name.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_') || 'image';
        outputs.push({ name: `${base}_compressed.jpg`, bytes, type: 'image/jpeg' });
      }
      showOutputs();
      const details = outputs.map((o, i) => `${selectedImages[i].name}: ${formatSize(o.bytes.length)}`).join(' · ');
      setStatus(`Finished compressing ${outputs.length} image(s). ${details}`);
      $('zip').disabled = false;
    } catch (err) {
      setStatus(err.message || 'Could not compress the selected images.', true);
    } finally {
      button.disabled = false;
    }
  });

  // PDF Merging
  function renderMergeList() {
    const list = $('mergeList');
    list.innerHTML = '';
    list.classList.toggle('hidden', mergeQueue.length === 0);

    const totalPages = mergeQueue.reduce((sum, item) => sum + item.pages, 0);
    $('mergeSelection').textContent = mergeQueue.length
      ? `${mergeQueue.length} PDF(s) queued · ${totalPages} total page${totalPages === 1 ? '' : 's'}`
      : 'Select two or more PDFs. You can add more files and reorder them below.';

    $('mergePdfs').disabled = mergeQueue.length < 2;

    mergeQueue.forEach((item, index) => {
      const row = document.createElement('div');
      row.className = 'merge-item';

      const badge = document.createElement('span');
      badge.className = 'merge-order';
      badge.textContent = index + 1;

      const meta = document.createElement('div');
      meta.className = 'merge-meta';
      const name = document.createElement('div');
      name.className = 'merge-name';
      name.textContent = item.file.name;
      const sub = document.createElement('div');
      sub.className = 'merge-sub';
      sub.textContent = `${formatSize(item.file.size)} · ${item.pages} page${item.pages === 1 ? '' : 's'}`;
      meta.append(name, sub);

      const actions = document.createElement('div');
      actions.className = 'merge-actions';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'secondary';
      upBtn.textContent = '↑';
      upBtn.title = 'Move up';
      upBtn.disabled = index === 0;
      upBtn.onclick = () => {
        [mergeQueue[index - 1], mergeQueue[index]] = [mergeQueue[index], mergeQueue[index - 1]];
        renderMergeList();
      };

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'secondary';
      downBtn.textContent = '↓';
      downBtn.title = 'Move down';
      downBtn.disabled = index === mergeQueue.length - 1;
      downBtn.onclick = () => {
        [mergeQueue[index], mergeQueue[index + 1]] = [mergeQueue[index + 1], mergeQueue[index]];
        renderMergeList();
      };

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'secondary';
      delBtn.textContent = '✕';
      delBtn.title = 'Remove';
      delBtn.onclick = () => {
        mergeQueue.splice(index, 1);
        clearResults();
        renderMergeList();
        setStatus(mergeQueue.length >= 2 ? `Ready to merge ${mergeQueue.length} PDFs.` : 'Choose at least two PDFs to merge.');
      };

      actions.append(upBtn, downBtn, delBtn);
      row.append(badge, meta, actions);
      list.appendChild(row);
    });
  }

  $('mergeFiles').addEventListener('change', async e => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;

    clearResults();
    setStatus('Reading selected PDFs…');

    try {
      for (const file of files) {
        if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
          throw Error(`${file.name} is not a PDF file.`);
        }
        const buf = await file.arrayBuffer();
        const doc = await PDFLib.PDFDocument.load(buf, { ignoreEncryption: false });
        mergeQueue.push({
          file,
          bytes: new Uint8Array(buf),
          pages: doc.getPageCount(),
        });
      }
      renderMergeList();
      setStatus(mergeQueue.length >= 2
        ? `Ready to merge ${mergeQueue.length} PDFs.`
        : 'Add at least one more PDF to merge.');
    } catch (err) {
      setStatus(
        /encrypted|password/i.test(err.message)
          ? 'One of the PDFs is password-protected. Please use unlocked PDFs.'
          : (err.message || 'Could not read one of the selected PDFs.'),
        true
      );
    }
  });

  $('mergePdfs').addEventListener('click', async () => {
    if (mergeQueue.length < 2) return setStatus('Select at least two PDFs first.', true);

    const btn = $('mergePdfs');
    btn.disabled = true;
    $('zip').disabled = true;
    clearResults();

    try {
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
      $('zip').disabled = false;
    } catch (err) {
      setStatus(err.message || 'Something went wrong while merging the PDFs.', true);
    } finally {
      btn.disabled = mergeQueue.length < 2;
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
      saveBlob(blob, `${safeBase()}_split_files.zip`);
      setStatus('ZIP download is ready.');
    } catch {
      setStatus('Could not create ZIP. Try downloading the files individually.', true);
    } finally {
      $('zip').disabled = false;
    }
  });

  $('reset').addEventListener('click', () => {
    sourceFile = null;
    sourceBytes = null;
    pageCount = 0;
    selectedImages = [];
    mergeQueue = [];
    splitBtn.disabled = true;

    $('imageFiles').value = '';
    $('imageSelection').textContent = 'You can select multiple images.';
    $('mergeFiles').value = '';
    $('mergeName').value = 'merged.pdf';
    renderMergeList();
    $('ranges').value = '';
    $('pages').value = '';
    $('interval').value = '5';
    $('quality').value = '65';
    $('qualityValue').textContent = '65%';
    $('compressionMethod').value = 'quality';
    $('qualityOptions').classList.remove('hidden');
    $('targetOptions').classList.add('hidden');
    $('targetMB').value = '2';

    setMode('each');
    setStatus('Choose a PDF to get started.');
  });
})();