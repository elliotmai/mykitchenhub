// What the phone's share sheet hands to KitchenHub.
//
// A share to the installed app is a POST to /share-target (manifest.json). The
// service worker catches it, keeps a shared picture in the cache for the page
// to pick up (nothing is uploaded or saved to the account), and redirects to
// /recipes with the shared words in the address, which is what the page
// already reads. Kept free of browser globals so it can be tested.

export const SHARE_PATH = '/share-target';
export const SHARE_CACHE = 'shared-recipe';
export const SHARE_IMAGE_KEY = '/shared-recipe-image';

/** The first web address inside some shared words ("Look at this reel https://…"). */
export const firstUrl = (...texts) => {
  for (const t of texts) {
    const m = String(t ?? '').match(/https?:\/\/[^\s<>"')]+/i);
    if (m) return m[0].replace(/[.,;!?]+$/, '');
  }
  return '';
};

/** Answer a share POST: keep any picture, then send the cook to the importer. */
export async function handleShare(request, caches) {
  let form;
  try {
    form = await request.formData();
  } catch {
    form = new FormData();
  }
  const query = new URLSearchParams();
  for (const [field, param] of [
    ['title', 'share-title'],
    ['text', 'share-text'],
    ['url', 'share-url'],
  ]) {
    const v = form.get(field);
    if (typeof v === 'string' && v.trim()) query.set(param, v.trim().slice(0, 4000));
  }
  const image = form.get('image');
  if (image && typeof image === 'object' && /^image\//.test(image.type || '')) {
    const cache = await caches.open(SHARE_CACHE);
    await cache.put(
      SHARE_IMAGE_KEY,
      new Response(image, { headers: { 'content-type': image.type } })
    );
    query.set('share-image', '1');
  }
  return new Response(null, { status: 303, headers: { Location: `/recipes?${query.toString()}` } });
}

/** The picture a share left behind, once (it is removed as it is read), or null. */
export async function takeSharedImage(caches) {
  try {
    const cache = await caches.open(SHARE_CACHE);
    const hit = await cache.match(SHARE_IMAGE_KEY);
    if (!hit) return null;
    const blob = await hit.blob();
    await cache.delete(SHARE_IMAGE_KEY);
    return new File([blob], 'shared-screenshot', { type: blob.type || 'image/jpeg' });
  } catch {
    return null;
  }
}
