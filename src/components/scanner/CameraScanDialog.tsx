import { BrowserMultiFormatReader } from '@zxing/browser';
import { createSignal, For, onSettled, Show } from 'solid-js';
import { IconScan, IconX } from '~/components/icons';
import { Button } from '~/components/ui/button';
import { useI18n } from '~/i18n';
import { normalizeScanQuantity } from '~/lib/stock-quantity';

interface Scan {
  code: string;
  qty: string;
}

export interface CameraScanDialogProps {
  onClose: () => void;
  onFinish: (scans: Scan[]) => boolean;
}

type Detector = {
  detect: (frame: HTMLCanvasElement) => Promise<Array<{ rawValue: string }>>;
};

function makeDetector() {
  const Native = (window as Window & {
    BarcodeDetector?: new (options: { formats: string[] }) => Detector;
  }).BarcodeDetector;
  if (!Native) return;
  try {
    return new Native({
      formats: ['ean_13', 'ean_8', 'upc_a', 'code_128', 'code_39', 'qr_code', 'data_matrix'],
    });
  } catch {
    // Some browsers expose the API but reject the requested formats.
    return undefined;
  }
}

function makeFrameCapture(video: HTMLVideoElement) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  return () => {
    // Match the centered object-cover crop at camera resolution, not CSS pixels.
    const side = Math.min(video.videoWidth, video.videoHeight);
    if (canvas.width !== side || canvas.height !== side) {
      canvas.width = canvas.height = side;
    }
    context.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, side, side);
    return canvas;
  };
}

function makeSoftwareReader() {
  const reader = new BrowserMultiFormatReader();
  return (canvas: HTMLCanvasElement) => {
    try {
      return reader.decodeFromCanvas(canvas).getText();
    } catch {
      // ZXing throws when a frame has no readable barcode.
      return undefined;
    }
  };
}

export function CameraScanDialog(props: CameraScanDialogProps) {
  const { t } = useI18n();
  const [scans, setScans] = createSignal<Scan[]>([]);
  const [qty, setQty] = createSignal('1');
  const [ready, setReady] = createSignal(false);
  const [error, setError] = createSignal('');
  const [notice, setNotice] = createSignal('');
  const [state, setState] = createSignal<'idle' | 'scanning' | 'captured'>('idle');
  let dialog!: HTMLDialogElement;
  let video!: HTMLVideoElement;
  let quantity!: HTMLInputElement;
  let stream: MediaStream | undefined;
  let detector: Detector | undefined;
  let capture: (() => HTMLCanvasElement) | undefined;
  let readFrame: ((frame: HTMLCanvasElement) => string | undefined) | undefined;
  let hold: { input: number | string; qty: string } | undefined;
  let timer: number | undefined;
  let closed = false;

  const release = () => {
    hold = undefined;
    window.clearTimeout(timer);
    setState('idle');
  };

  const stopCamera = () => {
    release();
    stream?.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  };

  onSettled(() => {
    dialog.showModal();
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', release);
    const start = async () => {
      if (!window.isSecureContext) return setError(t('localCount.cameraInsecure'));
      if (!navigator.mediaDevices?.getUserMedia) return setError(t('localCount.cameraUnavailable'));
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (closed) return stopCamera();
        video.srcObject = stream;
        await video.play();
        if (closed) return;
        detector = makeDetector();
        setReady(true);
      } catch (err) {
        if (closed) return;
        stopCamera();
        setError(t(err instanceof Error && err.name === 'NotAllowedError'
          ? 'localCount.cameraDenied' : 'localCount.cameraFailed'));
      }
    };
    void start();
    return () => {
      closed = true;
      window.removeEventListener('blur', release);
      document.removeEventListener('visibilitychange', release);
      stopCamera();
      dialog.close();
    };
  });

  const begin = (input: number | string) => {
    if (hold || !ready() || closed) return;
    const amount = normalizeScanQuantity(qty());
    if (!amount) {
      setNotice(t('localCount.cameraInvalidQty'));
      quantity.focus();
      return;
    }
    quantity.blur();
    setNotice('');
    setState('scanning');
    const current = hold = { input, qty: amount };
    const scan = async () => {
      if (hold !== current) return;
      let code: string | undefined;
      if (video.readyState >= 2) {
        capture ??= makeFrameCapture(video);
        const frame = capture();
        if (detector) {
          try {
            code = (await detector.detect(frame))[0]?.rawValue.trim();
          } catch {
            detector = undefined;
          }
        } else {
          readFrame ??= makeSoftwareReader();
          code = readFrame(frame)?.trim();
        }
      }
      // A native result can arrive after release, dismissal, or the next hold.
      if (hold !== current) return;
      if (code) {
        const entry = { code, qty: current.qty };
        setScans((items) => [entry, ...items]);
        setQty('1');
        setState('captured');
        return;
      }
      timer = window.setTimeout(scan, 100);
    };
    void scan();
  };

  const cancel = () => {
    release();
    if (!scans().length || window.confirm(t('localCount.cameraDiscard'))) props.onClose();
  };

  const finish = () => {
    release();
    if (props.onFinish(scans().slice().reverse())) props.onClose();
    else setNotice(t('localCount.cameraBlocked'));
  };

  return (
    <dialog
      id="opname-camera"
      ref={dialog}
      aria-labelledby="camera-title"
      onCancel={(event) => { event.preventDefault(); cancel(); }}
      class="no-print fixed inset-0 m-auto h-dvh max-h-none w-screen max-w-none overflow-hidden bg-card p-0 text-card-foreground backdrop:bg-black/65 md:h-[min(46rem,94dvh)] md:w-[32rem] md:rounded-xl md:shadow-lg pointer-coarse:rounded-none pointer-coarse:h-dvh pointer-coarse:w-screen"
    >
      <div class="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] [@media(max-height:500px)]:grid [@media(max-height:500px)]:grid-cols-2 [@media(max-height:500px)]:grid-rows-[auto_minmax(0,1fr)_auto]">
        <header class="col-span-2 flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2">
          <h2 id="camera-title" class="text-sm font-semibold">{t('localCount.cameraScan')}</h2>
          <Button type="button" variant="ghost" size="icon" class="size-11" aria-label={t('common.close')} onClick={cancel}>
            <IconX class="size-5" />
          </Button>
        </header>
        <div class="relative grid min-h-0 flex-1 place-items-center overflow-hidden bg-black [container-type:size]">
          <video ref={video} class="size-[min(100cqw,100cqh)] object-cover" muted playsinline />
          <Show when={ready()} fallback={
            <div role="status" class="absolute inset-0 grid place-items-center px-6 text-center text-sm text-white">
              {error() || t('localCount.cameraStarting')}
            </div>
          }>
            <div aria-hidden="true" class="pointer-events-none absolute flex size-[min(100cqw,100cqh)] flex-col justify-between p-2 text-white drop-shadow-[0_1px_2px_black]">
              <div class="flex justify-between"><span class="size-6 border-t-2 border-l-2 border-white" /><span class="size-6 border-t-2 border-r-2 border-white" /></div>
              <Show when={state() === 'scanning'}><span class="h-0.5 bg-white shadow-sm" /></Show>
              <div class="flex justify-between"><span class="size-6 border-b-2 border-l-2 border-white" /><span class="size-6 border-b-2 border-r-2 border-white" /></div>
            </div>
          </Show>
        </div>
        <div class="min-h-0 shrink-0 overflow-y-auto px-4 pt-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <label class="flex items-center gap-2 text-sm font-medium">
              {t('common.qty')}
              <input
                ref={quantity}
                type="text"
                inputmode="decimal"
                value={qty()}
                class="h-11 w-20 rounded-md border border-input bg-background px-2 text-center font-mono text-base tabular-nums focus-visible:ring-2 focus-visible:ring-ring"
                onFocus={(event) => event.currentTarget.select()}
                onInput={(event) => { setQty(event.currentTarget.value); setNotice(''); }}
                onBlur={() => { if (!qty().trim()) setQty('1'); }}
                onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
              />
            </label>
            <Button type="button" class="min-h-11" disabled={!scans().length} onClick={finish}>
              {t('localCount.cameraFinish')}
            </Button>
          </div>
          <Show when={notice()}><p role="alert" class="mt-2 text-sm text-destructive">{notice()}</p></Show>
          <h3 class="mt-3 text-sm font-semibold tabular-nums" aria-live="polite">{t('localCount.cameraBatch', { count: scans().length })}</h3>
          <ul class="mt-1 h-[clamp(3rem,16dvh,9rem)] overflow-y-auto overscroll-contain border-t text-sm [@media(max-height:500px)]:h-[calc(100dvh-15rem)]">
            <Show when={scans().length} fallback={<li class="py-2 text-muted-foreground">{t('localCount.cameraEmpty')}</li>}>
              <For each={scans()}>{(item) => (
                <li class="flex items-center gap-2 border-b font-mono tabular-nums">
                  <span class="min-w-0 flex-1 wrap-anywhere">{item.code}</span>
                  <span>{item.qty}</span>
                  <Button type="button" variant="ghost" size="icon" class="size-11 shrink-0" aria-label={t('localCount.cameraRemove', { code: item.code })} onClick={() => setScans((items) => items.filter((row) => row !== item))}>
                    <IconX class="size-4" />
                  </Button>
                </li>
              )}</For>
            </Show>
          </ul>
        </div>
        <div class="col-span-2 flex shrink-0 justify-center px-3 py-4">
            <button
              type="button"
              data-scan
              disabled={!ready()}
              aria-label={t('localCount.cameraHold')}
              aria-pressed={state() !== 'idle' ? 'true' : 'false'}
              class="flex min-h-14 touch-none select-none items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-lg transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:opacity-60 aria-pressed:scale-95 motion-reduce:transition-none [-webkit-touch-callout:none]"
              onContextMenu={(event) => event.preventDefault()}
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0) return;
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                begin(event.pointerId);
              }}
              onPointerUp={(event) => { if (hold?.input === event.pointerId) release(); }}
              onPointerCancel={(event) => { if (hold?.input === event.pointerId) release(); }}
              onLostPointerCapture={(event) => { if (hold?.input === event.pointerId) release(); }}
              onKeyDown={(event) => {
                if (event.key !== ' ' && event.key !== 'Enter') return;
                event.preventDefault();
                if (!event.repeat) begin(event.key);
              }}
              onKeyUp={(event) => { if (hold?.input === event.key) release(); }}
              onBlur={release}
            >
              <IconScan class="size-5 shrink-0" />
              <span aria-live="polite">{t(state() === 'captured' ? 'localCount.cameraCaptured' : state() === 'scanning' ? 'localCount.cameraScanning' : 'localCount.cameraHold')}</span>
            </button>
        </div>
      </div>
    </dialog>
  );
}
