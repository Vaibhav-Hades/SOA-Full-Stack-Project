import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Database, ImagePlus, Info, MapPin, Pencil, Plus, Store, Trash2, UtensilsCrossed } from 'lucide-react';
import { imageApi, menuApi, restaurantApi, MAX_IMAGE_BYTES, type MenuItemInput, type RestaurantInput } from '../api/services';
import { errorMessage } from '../api/http';
import { useRequestLog } from '../api/requestLog';
import { useAsync, useNow, ago, inr } from '../hooks';
import { useToast } from '../context/ToastContext';
import type { MenuItem, Restaurant } from '../types';
import { EmptyState, ErrorState, Skeleton, Spinner } from '../components/feedback';
import { FoodImage, Rating } from '../components/food';
import { Modal } from '../components/Modal';

// ------------------------------------------------------------------ photo picker
interface ImageChoice { file: File | null; clear: boolean }
const NO_CHOICE: ImageChoice = { file: null, clear: false };

/** Uploads a newly chosen photo and returns the stored path; '' clears the photo; undefined keeps it. */
async function resolveImage(c: ImageChoice): Promise<string | undefined> {
  if (c.file) return imageApi.upload(c.file);
  return c.clear ? '' : undefined;
}

function ImagePicker({ name, existing, value, onChange }: {
  name: string; existing?: string | null; value: ImageChoice; onChange: (v: ImageChoice) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const preview = useMemo(() => (value.file ? URL.createObjectURL(value.file) : null), [value.file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) { setError('Choose a JPEG, PNG or WebP image.'); return; }
    if (f.size > MAX_IMAGE_BYTES) { setError('That image is larger than 3 MB.'); return; }
    setError(null);
    onChange({ file: f, clear: false });
  };

  const hasExisting = !!existing && !value.clear;
  return (
    <div className="imgpick">
      <div className="imgpick__preview">
        {preview ? <img src={preview} alt="Selected photo preview" />
          : hasExisting ? <FoodImage name={name || '?'} src={existing} w={400} />
          : <div className="imgpick__empty"><ImagePlus size={22} /><span>No photo</span></div>}
      </div>
      <div className="imgpick__side">
        <div className="row-gap">
          <label className="btn btn--ghost btn--sm">
            <ImagePlus size={14} /> {value.file || hasExisting ? 'Change photo' : 'Choose photo'}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} hidden />
          </label>
          {(value.file || hasExisting) && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onChange(value.file ? NO_CHOICE : { file: null, clear: true })}>
              {value.file ? 'Undo' : 'Remove'}
            </button>
          )}
        </div>
        <p className="muted small">JPEG, PNG or WebP, up to 3 MB. The Restaurant Service stores the file and saves its path in <code>image_url</code>.</p>
        {error && <span className="field__error">{error}</span>}
      </div>
    </div>
  );
}

function TextField({ label, error, hint, ...input }: { label: string; error?: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`field ${error ? 'field--error' : ''}`}>
      <span className="field__label">{label}</span>
      <span className="field__control"><input {...input} /></span>
      {hint && !error && <span className="muted small">{hint}</span>}
      {error && <span className="field__error">{error}</span>}
    </label>
  );
}

// ------------------------------------------------------------------ restaurant form
function RestaurantForm({ initial, onDone, onClose }: { initial: Restaurant | null; onDone: (r: Restaurant) => void; onClose: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: initial?.name ?? '', location: initial?.location ?? '', rating: initial?.rating != null ? String(initial.rating) : '' });
  const [img, setImg] = useState<ImageChoice>(NO_CHOICE);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (f.name.trim().length < 2) er.name = 'Enter the restaurant name (2–100 characters).';
    if (f.location.trim().length < 2) er.location = 'Enter the area or address.';
    const rating = f.rating.trim() === '' ? null : Number(f.rating);
    if (rating !== null && (!Number.isFinite(rating) || rating < 0 || rating > 5)) er.rating = 'Rating must be between 0 and 5.';
    setErrors(er);
    if (Object.keys(er).length) return;

    setBusy(true); setServerError(null);
    try {
      const imageUrl = await resolveImage(img);
      const body: RestaurantInput = { name: f.name.trim(), location: f.location.trim(), rating: rating === null ? null : Math.round(rating * 10) / 10, ...(imageUrl !== undefined ? { imageUrl } : {}) };
      const saved = initial ? await restaurantApi.update(initial.restaurantId, body) : await restaurantApi.create(body);
      toast.success(initial ? 'Restaurant updated' : 'Restaurant added', `#${saved.restaurantId} saved by the Restaurant Service in restaurant_db.`);
      onDone(saved);
    } catch (err) { setServerError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <Modal open title={initial ? `Edit ${initial.name}` : 'Add a restaurant'} onClose={() => !busy && onClose()}
      footer={<>
        <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn--primary" form="restaurant-form" disabled={busy}>{busy ? <Spinner /> : initial ? 'Save changes' : 'Add restaurant'}</button>
      </>}>
      <form id="restaurant-form" className="form" onSubmit={submit} noValidate>
        <TextField label="Restaurant name" value={f.name} onChange={set('name')} error={errors.name} maxLength={100} autoFocus />
        <TextField label="Location" value={f.location} onChange={set('location')} error={errors.location} maxLength={200} />
        <TextField label="Rating (0–5, optional)" type="number" step="0.1" min="0" max="5" value={f.rating} onChange={set('rating')} error={errors.rating} />
        <ImagePicker name={f.name} existing={initial?.imageUrl} value={img} onChange={setImg} />
        {serverError && <div className="alert alert--error" role="alert">{serverError}</div>}
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ dish form
function DishForm({ restaurant, initial, onDone, onClose }: { restaurant: Restaurant; initial: MenuItem | null; onDone: () => void; onClose: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: initial?.name ?? '', description: initial?.description ?? '', price: initial ? String(initial.price) : '', available: initial?.available !== false });
  const [img, setImg] = useState<ImageChoice>(NO_CHOICE);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const set = (k: 'name' | 'description' | 'price') => (e: ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (f.name.trim().length < 2) er.name = 'Enter the dish name (2–100 characters).';
    const price = Number(f.price);
    if (!f.price.trim() || !Number.isFinite(price) || price <= 0 || price > 100000) er.price = 'Enter a price above 0 (up to 100000).';
    setErrors(er);
    if (Object.keys(er).length) return;

    setBusy(true); setServerError(null);
    try {
      const imageUrl = await resolveImage(img);
      const body: MenuItemInput = { name: f.name.trim(), description: f.description.trim(), price: Math.round(price * 100) / 100, available: f.available, ...(imageUrl !== undefined ? { imageUrl } : {}) };
      const saved = initial ? await menuApi.update(restaurant.restaurantId, initial.menuItemId, body) : await menuApi.add(restaurant.restaurantId, body);
      toast.success(initial ? 'Dish updated' : 'Dish added', `${saved.name} · menu item #${saved.menuItemId} saved in restaurant_db.`);
      onDone();
    } catch (err) { setServerError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <Modal open title={initial ? `Edit ${initial.name}` : `Add a dish to ${restaurant.name}`} onClose={() => !busy && onClose()}
      footer={<>
        <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn--primary" form="dish-form" disabled={busy}>{busy ? <Spinner /> : initial ? 'Save changes' : 'Add dish'}</button>
      </>}>
      <form id="dish-form" className="form" onSubmit={submit} noValidate>
        <TextField label="Dish name" value={f.name} onChange={set('name')} error={errors.name} maxLength={100} autoFocus />
        <TextField label="Description" value={f.description} onChange={set('description')} maxLength={255} hint="Shown under the dish name (max 255 characters)." />
        <TextField label="Price (₹)" type="number" step="0.01" min="0" value={f.price} onChange={set('price')} error={errors.price} />
        <label className="check"><input type="checkbox" checked={f.available} onChange={(e) => setF({ ...f, available: e.target.checked })} /> Available to order</label>
        <ImagePicker name={f.name} existing={initial?.imageUrl} value={img} onChange={setImg} />
        {serverError && <div className="alert alert--error" role="alert">{serverError}</div>}
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ live API activity
function ApiActivity() {
  const log = useRequestLog();
  const now = useNow(1000);
  const rows = log.filter((e) => e.path.startsWith('/api/restaurants')).slice(0, 6);
  return (
    <div className="panel">
      <div className="panel__head">
        <div><h3><Activity size={16} style={{ verticalAlign: -2 }} /> Live API activity</h3><p className="muted small">The real requests this page sent through the API Gateway</p></div>
        <Link to="/admin/demo#databases" target="_blank" className="btn btn--ghost btn--sm"><Database size={14} /> See rows in restaurant_db</Link>
      </div>
      {rows.length === 0 ? <p className="muted small">Nothing yet — add or edit something above.</p> : (
        <div className="table-wrap">
          <table className="table table--tight">
            <thead><tr><th>When</th><th>Request</th><th>Result</th><th>Time</th></tr></thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td className="muted">{ago(e.at, now)}</td>
                  <td><code>{e.method} {e.path}</code></td>
                  <td><span className={`badge badge--${e.status !== null && e.status < 400 ? 'ok' : 'bad'}`}>{e.status ?? 'ERR'}</span></td>
                  <td className="muted">{e.ms !== null ? `${e.ms} ms` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ page
type RestModal = { mode: 'create' } | { mode: 'edit'; r: Restaurant } | null;
type DishModal = { mode: 'create' } | { mode: 'edit'; item: MenuItem } | null;
type Confirm = { kind: 'restaurant'; r: Restaurant } | { kind: 'dish'; item: MenuItem } | null;

export default function PartnerPortal() {
  const toast = useToast();
  const restaurants = useAsync(() => restaurantApi.list(), []);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const menu = useAsync(() => (selectedId ? restaurantApi.menu(selectedId) : Promise.resolve([] as MenuItem[])), [selectedId]);
  const [restModal, setRestModal] = useState<RestModal>(null);
  const [dishModal, setDishModal] = useState<DishModal>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [deleting, setDeleting] = useState(false);
  const [overrides, setOverrides] = useState<Record<number, boolean>>({});

  // A just-created restaurant is selected before the refreshed list arrives; do not snap back to the first one meanwhile.
  const pendingId = useRef<number | null>(null);
  useEffect(() => {
    const list = restaurants.data;
    if (!list) return;
    if (selectedId !== null && list.some((r) => r.restaurantId === selectedId)) {
      if (pendingId.current === selectedId) pendingId.current = null;
      return;
    }
    if (selectedId !== null && selectedId === pendingId.current) return;
    setSelectedId(list[0]?.restaurantId ?? null);
  }, [restaurants.data, selectedId]);
  useEffect(() => { setOverrides({}); }, [menu.data]);

  const selected = restaurants.data?.find((r) => r.restaurantId === selectedId) ?? null;

  const toggle = async (m: MenuItem) => {
    const next = !(overrides[m.menuItemId] ?? m.available !== false);
    setOverrides((o) => ({ ...o, [m.menuItemId]: next }));
    try {
      await menuApi.setAvailability(m.restaurantId, m.menuItemId, next);
      toast.info(`${m.name} is now ${next ? 'available' : 'sold out'}`, 'Customers see this on their next page load.');
      menu.reload();
    } catch (e) {
      setOverrides((o) => { const n = { ...o }; delete n[m.menuItemId]; return n; });
      toast.error('Could not change availability', errorMessage(e));
    }
  };

  const doDelete = async () => {
    if (!confirm) return;
    setDeleting(true);
    try {
      if (confirm.kind === 'restaurant') {
        await restaurantApi.remove(confirm.r.restaurantId);
        toast.success('Restaurant deleted', `${confirm.r.name} and its menu were removed from restaurant_db.`);
        restaurants.reload();
      } else {
        await menuApi.remove(confirm.item.restaurantId, confirm.item.menuItemId);
        toast.success('Dish deleted', `${confirm.item.name} was removed from the menu.`);
        menu.reload();
      }
      setConfirm(null);
    } catch (e) { toast.error('Delete failed', errorMessage(e)); } finally { setDeleting(false); }
  };

  return (
    <div className="container section">
      <div className="page-head">
        <div>
          <h1>Partner portal</h1>
          <p className="muted">Add restaurants, manage menus and photos, and mark dishes in or out of stock. Every change is saved by the Restaurant Service and shows on the customer site immediately.</p>
        </div>
        <button className="btn btn--primary" onClick={() => setRestModal({ mode: 'create' })}><Plus size={16} /> Add restaurant</button>
      </div>
      <div className="notice"><Info size={14} /><span>Demo build: the backend has no user roles yet, so any signed-in account can manage restaurants.</span></div>

      {restaurants.error ? <ErrorState error={restaurants.error} onRetry={restaurants.reload} /> : (
        <div className="partner">
          <aside className="panel partner__list">
            <h3>Restaurants {restaurants.data && <span className="muted small">({restaurants.data.length})</span>}</h3>
            {restaurants.loading && !restaurants.data && [1, 2, 3].map((i) => <Skeleton key={i} h={56} r={14} />)}
            {restaurants.data?.map((r) => (
              <button key={r.restaurantId} className={`partner__rest ${r.restaurantId === selectedId ? 'on' : ''}`} onClick={() => setSelectedId(r.restaurantId)}>
                <FoodImage name={r.name} seed={r.restaurantId} src={r.imageUrl} w={160} className="partner__thumb" />
                <span><strong>{r.name}</strong><small className="muted"><MapPin size={11} /> {r.location}</small></span>
              </button>
            ))}
            {restaurants.data?.length === 0 && <EmptyState icon={<Store size={26} />} title="No restaurants yet">Add the first one to get started.</EmptyState>}
          </aside>

          <section className="panel partner__main">
            {!selected ? <p className="muted">Select a restaurant to manage its menu.</p> : (
              <>
                <div className="partner__head">
                  <FoodImage name={selected.name} seed={selected.restaurantId} src={selected.imageUrl} w={400} className="partner__cover" />
                  <div>
                    <h2>{selected.name}</h2>
                    <p className="muted"><MapPin size={14} /> {selected.location}</p>
                    <div className="row-gap"><Rating value={selected.rating} /><span className="muted small">restaurant #{selected.restaurantId}</span></div>
                  </div>
                  <div className="row-gap partner__actions">
                    <button className="btn btn--ghost btn--sm" onClick={() => setRestModal({ mode: 'edit', r: selected })}><Pencil size={14} /> Edit</button>
                    <button className="btn btn--ghost btn--sm" onClick={() => setConfirm({ kind: 'restaurant', r: selected })}><Trash2 size={14} /> Delete</button>
                    <Link to={`/restaurants/${selected.restaurantId}`} className="btn btn--ghost btn--sm">View as customer</Link>
                  </div>
                </div>

                <div className="section__head">
                  <h3>Menu {menu.data && <span className="muted small">({menu.data.length} dishes)</span>}</h3>
                  <button className="btn btn--primary btn--sm" onClick={() => setDishModal({ mode: 'create' })}><Plus size={14} /> Add dish</button>
                </div>
                {menu.error ? <ErrorState error={menu.error} onRetry={menu.reload} compact /> : menu.loading && !menu.data ? <Skeleton h={160} r={14} /> : menu.data?.length === 0 ? (
                  <EmptyState icon={<UtensilsCrossed size={26} />} title="This menu is empty" action={<button className="btn btn--primary btn--sm" onClick={() => setDishModal({ mode: 'create' })}>Add the first dish</button>}>Customers will not see this restaurant's dishes until you add some.</EmptyState>
                ) : (
                  <div className="dishes">
                    {menu.data?.map((m) => {
                      const available = overrides[m.menuItemId] ?? m.available !== false;
                      return (
                        <div key={m.menuItemId} className={`dish-row ${available ? '' : 'dish-row--off'}`}>
                          <FoodImage name={m.name} seed={m.menuItemId} src={m.imageUrl} w={160} className="dish-row__img" />
                          <div className="dish-row__text"><strong>{m.name}</strong><span className="muted small">{m.description || 'No description'}</span></div>
                          <strong className="dish-row__price">{inr(Number(m.price))}</strong>
                          <button role="switch" aria-checked={available} aria-label={`${m.name} availability`} className={`switch ${available ? 'on' : ''}`} onClick={() => toggle(m)}>
                            <i /><span>{available ? 'In stock' : 'Sold out'}</span>
                          </button>
                          <div className="row-gap">
                            <button className="icon-btn" aria-label={`Edit ${m.name}`} onClick={() => setDishModal({ mode: 'edit', item: m })}><Pencil size={16} /></button>
                            <button className="icon-btn" aria-label={`Delete ${m.name}`} onClick={() => setConfirm({ kind: 'dish', item: m })}><Trash2 size={16} /></button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      <div style={{ height: 22 }} />
      <ApiActivity />

      {restModal && (
        <RestaurantForm initial={restModal.mode === 'edit' ? restModal.r : null} onClose={() => setRestModal(null)}
          onDone={(saved) => { setRestModal(null); pendingId.current = saved.restaurantId; setSelectedId(saved.restaurantId); restaurants.reload(); }} />
      )}
      {dishModal && selected && (
        <DishForm restaurant={selected} initial={dishModal.mode === 'edit' ? dishModal.item : null} onClose={() => setDishModal(null)}
          onDone={() => { setDishModal(null); menu.reload(); }} />
      )}
      <Modal open={!!confirm} title={confirm?.kind === 'restaurant' ? `Delete ${confirm.r.name}?` : `Delete ${confirm?.item.name ?? ''}?`} onClose={() => !deleting && setConfirm(null)}
        footer={<>
          <button className="btn btn--ghost" onClick={() => setConfirm(null)} disabled={deleting}>Cancel</button>
          <button className="btn btn--danger" onClick={doDelete} disabled={deleting}>{deleting ? <Spinner /> : 'Delete permanently'}</button>
        </>}>
        {confirm?.kind === 'restaurant'
          ? <p>This permanently deletes the restaurant <strong>and all of its menu items</strong> from <code>restaurant_db</code>. Orders already placed keep their records. This cannot be undone.</p>
          : <p>This permanently removes the dish from the menu in <code>restaurant_db</code>. This cannot be undone.</p>}
      </Modal>
    </div>
  );
}
