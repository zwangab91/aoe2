/** Optional, pinned Microsoft UI artwork. Missing files retain the local fallback. */
class DEInterface {
  private icons: Record<string, string> = {};
  revision = 0;
  readonly ready = this.load();

  private async load() {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}de-ui/pack.json`);
      if (!response.ok) return;
      const pack = await response.json();
      if (pack.version !== 1 || !pack.icons || typeof pack.icons !== 'object') return;
      for (const [key, path] of Object.entries(pack.icons)) {
        if (typeof path === 'string' && /^img\/[\w/.-]+\.(png|jpg)$/.test(path) && !path.includes('..')) this.icons[key] = path;
      }
      this.revision++;
    } catch { /* The game also works without the optional artwork pack. */ }
  }

  url(key: string) {
    const path = this.icons[key];
    return path ? `${import.meta.env.BASE_URL}de-ui/${path}` : undefined;
  }

  image(key: string, fallback: string) {
    // Call sites use fixed game identifiers, never user-supplied markup or keys.
    const url = this.url(key);
    return `<span class="de-icon" data-ui-icon="${key}"><span class="de-icon-fallback">${fallback}</span>${url ? `<img class="de-icon-image" src="${url}" alt="" draggable="false"/>` : ''}</span>`;
  }

  hydrate(root: ParentNode = document) {
    root.querySelectorAll<HTMLElement>('[data-ui-icon]').forEach(wrapper => {
      let img = wrapper.querySelector<HTMLImageElement>(':scope > .de-icon-image');
      const url = this.url(wrapper.dataset.uiIcon!);
      if (!img && url && !wrapper.dataset.failed) {
        img = new Image(); img.className = 'de-icon-image'; img.alt = ''; img.draggable = false; img.src = url;
        wrapper.append(img);
      }
      if (img?.complete && img.naturalWidth) wrapper.classList.add('de-icon-ready');
    });
  }
}

export const deUI = new DEInterface();
document.addEventListener('load', event => {
  const img = event.target;
  if (img instanceof HTMLImageElement && img.classList.contains('de-icon-image')) img.parentElement?.classList.add('de-icon-ready');
}, true);
document.addEventListener('error', event => {
  const img = event.target;
  if (img instanceof HTMLImageElement && img.classList.contains('de-icon-image')) {
    const parent = img.parentElement!; parent.dataset.failed = 'true'; parent.classList.remove('de-icon-ready'); img.remove();
  }
}, true);
