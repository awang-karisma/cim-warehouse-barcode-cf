import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { createEffect, createSignal, Show } from 'solid-js';
import { IconX } from '~/components/icons';
import { Button } from '~/components/ui/button';

export interface CameraScanDialogProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}

export function CameraScanDialog(props: CameraScanDialogProps) {
  const [error, setError] = createSignal('');
  let videoEl: HTMLVideoElement | undefined;
  let stream: MediaStream | undefined;
  let scannerControls: IScannerControls | undefined;
  let rafId = 0;
  let lastCode = '';
  let lastTime = 0;

  const stopCamera = () => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    scannerControls?.stop();
    scannerControls = undefined;
    stream?.getTracks().forEach((t) => t.stop());
    stream = undefined;
  };

  createEffect(
    () => props.open,
    (isOpen) => {
      if (!isOpen) {
        stopCamera();
        return;
      }
      setError('');
      if (!window.isSecureContext) {
        setError(
          'Camera access requires HTTPS. Open the HTTPS deployment instead of this LAN address.',
        );
        return;
      }
      if (typeof navigator.mediaDevices?.getUserMedia !== 'function') {
        setError('Camera access is unavailable in this browser.');
        return;
      }
      const win = window as unknown as Record<string, unknown>;
      const Detector =
        'BarcodeDetector' in window && typeof win.BarcodeDetector === 'function'
          ? (win.BarcodeDetector as new (opts?: { formats: string[] }) => {
              detect: (
                src: HTMLVideoElement,
              ) => Promise<Array<{ rawValue?: string }>>;
            })
          : undefined;

      const reportDetected = (raw: string | undefined) => {
        const code = raw?.trim();
        if (!code) return;
        const now = Date.now();
        if (code !== lastCode || now - lastTime > 1200) {
          lastCode = code;
          lastTime = now;
          props.onDetected(code);
        }
      };

      let cancelled = false;
      void (async () => {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment' },
          });
          if (cancelled) {
            stopCamera();
            return;
          }
          if (!videoEl) return;

          if (!Detector) {
            if (cancelled) return;
            const reader = new BrowserMultiFormatReader();
            scannerControls = await reader.decodeFromStream(
              stream,
              videoEl,
              (result) => reportDetected(result?.getText()),
            );
            if (cancelled) scannerControls.stop();
            return;
          }

          videoEl.srcObject = stream;
          await videoEl.play();
          const detector = new Detector({
            formats: [
              'ean_13',
              'ean_8',
              'upc_a',
              'code_128',
              'code_39',
              'qr_code',
              'data_matrix',
            ],
          });
          const tick = async () => {
            if (cancelled || !videoEl || videoEl.readyState < 2) {
              if (!cancelled) rafId = requestAnimationFrame(tick);
              return;
            }
            try {
              const codes = await detector.detect(videoEl);
              reportDetected(codes[0]?.rawValue);
            } catch {
              // ignore transient frame decode errors
            }
            if (!cancelled) rafId = requestAnimationFrame(tick);
          };
          rafId = requestAnimationFrame(tick);
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Unable to access camera');
        }
      })();

      return () => {
        cancelled = true;
        stopCamera();
      };
    },
  );

  return (
    <Show when={props.open}>
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
        <div class="w-full max-w-md rounded-lg border bg-card p-4 shadow-lg space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-semibold">Camera Barcode Scanner</h3>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={props.onClose}
            >
              <IconX class="size-4" />
            </Button>
          </div>
          <Show
            when={error()}
            fallback={
              <video
                ref={videoEl}
                class="w-full rounded-md bg-black aspect-video object-cover"
                muted
                playsinline
              />
            }
          >
            {(msg) => (
              <p class="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                {msg()}
              </p>
            )}
          </Show>
          <div class="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={props.onClose}
            >
              Close
            </Button>
          </div>
        </div>
      </div>
    </Show>
  );
}
