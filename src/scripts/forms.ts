// Progressive enhancement for every <form data-tm-form>: submit to the Worker with fetch,
// show the result inline. Without JavaScript the form still posts and the Worker redirects to /thank-you/.
for (const form of document.querySelectorAll<HTMLFormElement>('form[data-tm-form]')) {
  const status = form.querySelector<HTMLElement>('[data-status]');
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const label = button?.textContent;
    if (button) { button.disabled = true; button.textContent = 'Sending…'; }
    if (status) { status.textContent = ''; }
    try {
      const res = await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
      const out = await res.json().catch(() => ({ ok: false, message: 'Something went wrong.' }));
      if (status) {
        status.textContent = out.message || (out.ok ? 'Thanks!' : 'Something went wrong.');
        status.dataset.state = out.ok ? 'ok' : 'error';
      }
      if (out.ok) form.reset();
    } catch {
      if (status) { status.textContent = 'Network error. Please call us instead.'; status.dataset.state = 'error'; }
    } finally {
      if (button) { button.disabled = false; button.textContent = label ?? 'Send'; }
    }
  });
}
