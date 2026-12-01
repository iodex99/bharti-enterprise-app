import { useRef, useState } from 'react';
import { TextInput } from './ui';

/**
 * Yards entry (max 2 decimals), value held in integer HUNDREDTHS OF AN INCH
 * (1 yd = 3600). Initializes once — remount (key=) to load a different record.
 */
export function YardsInput({
  inchC,
  onChange,
  placeholder,
  disabled,
}: {
  inchC: number | null;
  onChange: (inchC: number | null) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState(() => (inchC == null ? '' : (inchC / 3600).toString()));
  return (
    <div className="relative">
      <TextInput
        inputMode="decimal"
        value={text}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => {
          const t = e.target.value;
          if (!/^\d*(\.\d{0,2})?$/.test(t)) return;
          setText(t);
          if (t === '' || t === '.') {
            onChange(null);
            return;
          }
          const yards = Number.parseFloat(t);
          onChange(Number.isFinite(yards) ? Math.round(yards * 3600) : null);
        }}
      />
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-gray-400">
        yd
      </span>
    </div>
  );
}

/**
 * Inches entry (max 2 decimals), value held in integer HUNDREDTHS of an inch.
 * Initializes once — remount (key=) to load a different record.
 */
export function InchesInput({
  inchC,
  onChange,
  placeholder,
  disabled,
  ariaLabel,
}: {
  inchC: number | null;
  onChange: (inchC: number | null) => void;
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const [text, setText] = useState(() => (inchC == null ? '' : (inchC / 100).toString()));
  return (
    <div className="relative">
      <TextInput
        inputMode="decimal"
        aria-label={ariaLabel}
        value={text}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => {
          const t = e.target.value;
          if (!/^\d*(\.\d{0,2})?$/.test(t)) return;
          setText(t);
          if (t === '' || t === '.') {
            onChange(null);
            return;
          }
          const inches = Number.parseFloat(t);
          onChange(Number.isFinite(inches) ? Math.round(inches * 100) : null);
        }}
      />
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-gray-400">
        in
      </span>
    </div>
  );
}

/**
 * Dozens + pieces split entry, value held in integer PIECES (1dz = 12pc).
 * Initializes once — remount (key=) to load a different record.
 */
export function DzPcInput({
  pieces,
  onChange,
  disabled,
}: {
  pieces: number | null;
  onChange: (pieces: number | null) => void;
  disabled?: boolean;
}) {
  const [dzText, setDzText] = useState(() =>
    pieces == null ? '' : String(Math.floor(pieces / 12)),
  );
  const [pcText, setPcText] = useState(() => (pieces == null ? '' : String(pieces % 12)));

  const emit = (dz: string, pc: string) => {
    if (dz === '' && pc === '') {
      onChange(null);
      return;
    }
    const d = dz === '' ? 0 : Number.parseInt(dz, 10);
    const p = pc === '' ? 0 : Number.parseInt(pc, 10);
    onChange(d * 12 + p);
  };

  return (
    <div className="flex items-center gap-2">
      <div className="relative flex-1">
        <TextInput
          inputMode="numeric"
          aria-label="Dozens"
          value={dzText}
          disabled={disabled}
          onChange={(e) => {
            const t = e.target.value;
            if (!/^\d{0,5}$/.test(t)) return;
            setDzText(t);
            emit(t, pcText);
          }}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-gray-400">
          dz
        </span>
      </div>
      <span className="text-gray-300">+</span>
      <div className="relative w-24">
        <TextInput
          inputMode="numeric"
          aria-label="Pieces"
          value={pcText}
          disabled={disabled}
          onChange={(e) => {
            const t = e.target.value;
            if (!/^\d{0,2}$/.test(t)) return;
            if (t !== '' && Number.parseInt(t, 10) > 11) return;
            setPcText(t);
            emit(dzText, t);
          }}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-gray-400">
          pc
        </span>
      </div>
    </div>
  );
}

/**
 * Money entry in rupees, value held in integer PAISE (or null while empty/invalid).
 * Text state stays local so partial entries like "12." don't fight the parser.
 * Initializes from the prop ONCE — parents must remount (key=) to load a new record.
 */
export function MoneyInput({
  paise,
  onChange,
  placeholder,
  disabled,
}: {
  paise: number | null;
  onChange: (paise: number | null) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState(() => (paise == null ? '' : (paise / 100).toString()));

  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-gray-400">
        ₹
      </span>
      <TextInput
        inputMode="decimal"
        className="pl-7"
        value={text}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => {
          const t = e.target.value;
          if (!/^\d*(\.\d{0,2})?$/.test(t)) return;
          setText(t);
          if (t === '' || t === '.') {
            onChange(null);
            return;
          }
          const rupees = Number.parseFloat(t);
          onChange(Number.isFinite(rupees) ? Math.round(rupees * 100) : null);
        }}
      />
    </div>
  );
}

/** Photos above this size are scaled down in the browser before upload. */
const SHRINK_ABOVE_BYTES = 1.5 * 1024 * 1024;
/** Longest side after the in-browser shrink; the server re-sizes to 1600 anyway. */
const SHRINK_MAX_DIM = 2000;

/**
 * Scale a big camera photo down before it goes over the network. A 12–50 MP phone shot is
 * 4–15 MB — slow on mobile data and possibly over the server's 10 MB cap — while the server
 * stores at most 1600px. Any failure (old browser, odd format) just uploads the original.
 */
async function shrinkPhoto(file: File): Promise<File> {
  if (file.size <= SHRINK_ABOVE_BYTES || typeof createImageBitmap !== 'function') return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, SHRINK_MAX_DIM / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale);
    const h = Math.round(bmp.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.9),
    );
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

/** Touch devices (phones/tablets) get a separate "Camera" button; desktops just pick a file. */
function hasTouchCamera(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
}

/**
 * Image upload: posts to /api/uploads, holds the returned path, shows a preview.
 * On phones it offers both "Camera" (opens the camera directly) and "Gallery".
 */
export function ImageInput({
  path,
  onChange,
  disabled,
}: {
  path: string | null;
  onChange: (path: string | null) => void;
  disabled?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [touch] = useState(hasTouchCamera);

  /** One hidden input; the `capture` attribute decides camera vs gallery at click time. */
  const open = (camera: boolean) => {
    const el = fileRef.current;
    if (!el) return;
    if (camera) el.setAttribute('capture', 'environment');
    else el.removeAttribute('capture');
    el.click();
  };

  const pick = async (original: File) => {
    setBusy(true);
    setError('');
    try {
      const file = await shrinkPhoto(original);
      const form = new FormData();
      form.append('image', file);
      const res = await fetch('/api/uploads', { method: 'POST', body: form });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `Upload failed (${res.status})`);
      }
      const body = (await res.json()) as { path: string };
      onChange(body.path);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      {path ? (
        <div className="flex items-center gap-3">
          <img
            src={path}
            alt="Reference"
            className="h-20 w-20 rounded-lg border border-gray-200 object-cover"
          />
          {!disabled && (
            <div className="flex flex-col gap-1">
              {busy ? (
                <span className="text-sm text-gray-500">Uploading…</span>
              ) : touch ? (
                <>
                  <button
                    type="button"
                    className="py-1 text-left text-sm font-medium text-violet-600 hover:underline"
                    aria-label="Retake photo"
                    onClick={() => open(true)}
                  >
                    📷 Retake photo
                  </button>
                  <button
                    type="button"
                    className="py-1 text-left text-sm font-medium text-violet-600 hover:underline"
                    aria-label="Choose from gallery"
                    onClick={() => open(false)}
                  >
                    🖼️ Choose from gallery
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="text-left text-sm font-medium text-violet-600 hover:underline"
                  aria-label="Replace photo"
                  onClick={() => open(false)}
                >
                  Replace photo
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                className="py-1 text-left text-sm text-red-600 hover:underline disabled:opacity-50"
                aria-label="Remove photo"
                onClick={() => onChange(null)}
              >
                Remove
              </button>
            </div>
          )}
        </div>
      ) : (
        !disabled &&
        (busy ? (
          <div className="flex h-20 w-full items-center justify-center rounded-lg border border-dashed border-gray-300 text-sm text-gray-500">
            Uploading…
          </div>
        ) : touch ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-label="Take photo"
              onClick={() => open(true)}
              className="flex h-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-violet-300 bg-violet-50/50 text-sm font-medium text-violet-700 active:bg-violet-100"
            >
              <span className="text-xl">📷</span>
              Take photo
            </button>
            <button
              type="button"
              aria-label="Choose from gallery"
              onClick={() => open(false)}
              className="flex h-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-gray-300 text-sm font-medium text-gray-600 active:bg-gray-100"
            >
              <span className="text-xl">🖼️</span>
              From gallery
            </button>
          </div>
        ) : (
          <button
            type="button"
            aria-label="Add photo"
            onClick={() => open(false)}
            className="flex h-20 w-full items-center justify-center rounded-lg border border-dashed border-gray-300 text-sm text-gray-500 hover:border-violet-400 hover:text-violet-600"
          >
            📷 Add photo
          </button>
        ))
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void pick(f);
          e.target.value = '';
        }}
      />
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
