// Home: when Chista's paid reader is on, the server reads "Tell Chista what you need" first and hands the approved page a
// plain sentence its own reader understands (ADR 0022). With the stand-in, the page reads the words itself, as designed.
(() => {
  const form = document.getElementById('sayForm');
  const say = form && form.querySelector('input');
  if (!form || !say) return;
  let claude = false;
  fetch('/api/v1/assistant', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => { claude = !!j && j.reader === 'claude'; })
    .catch(() => {});
  form.addEventListener('submit', async (e) => {
    if (form.dataset.read === '1') { delete form.dataset.read; return; }
    const text = say.value.trim();
    if (!claude || !text || !navigator.onLine) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    let sentence = '';
    try {
      const r = await fetch('/api/v1/assistant/read', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const j = r.ok ? await r.json() : null;
      if (j && j.by === 'claude' && j.sentence) sentence = j.sentence;
    } catch { /* the page's own reader answers */ }
    form.dataset.read = '1';
    if (sentence) say.value = sentence;
    form.requestSubmit(); // the page takes the words at once, so the traveller's own words can come back right after
    say.value = text;
  }, true);
})();
