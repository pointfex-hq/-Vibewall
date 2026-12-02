"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";

async function configureLocalQrWasm() {
  const mod = await import("@yudiel/react-qr-scanner");
  mod.setZXingModuleOverrides({
    locateFile: (path: string, prefix: string) =>
      path.endsWith(".wasm") ? "/zxing/zxing_reader.wasm" : prefix + path,
  });
  return mod;
}

const CameraQrScanner = dynamic(
  async () => (await configureLocalQrWasm()).Scanner,
  {
    ssr: false,
    loading: () => (
      <div className="flex h-64 w-full flex-col items-center justify-center gap-2 rounded-2xl bg-surface-container-low text-xs text-on-surface-variant">
        <Icon name="progress_activity" size={24} className="animate-spin text-primary" />
        <span>Starting camera scanner...</span>
      </div>
    ),
  }
);

function resolveRoomDestination(rawValue: string): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;
  try {
    const base = typeof window !== "undefined" ? window.location.origin : "http://localhost";
    const parsed = new URL(trimmed, base);
    const match = parsed.pathname.match(/^\/r\/([^/]+)(?:\/wall)?\/?$/i);
    if (match?.[1]) {
      return `/r/${encodeURIComponent(decodeURIComponent(match[1]).toUpperCase())}`;
    }
  } catch {
    // Fall back to direct room code match below.
  }
  const cleanCode = trimmed.replace(/^#/, "").toUpperCase();
  if (/^[A-Z0-9_-]{3,16}$/.test(cleanCode)) {
    return `/r/${encodeURIComponent(cleanCode)}`;
  }
  return null;
}

interface QrScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * @purpose Accessible camera QR scanner modal allowing attendees to scan a room
 * QR code or paste an invite code/URL to enter the corresponding Living Wall.
 */
export default function QrScannerModal({ isOpen, onClose }: QrScannerModalProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [cameraError, setCameraError] = useState("");
  const [manualInput, setManualInput] = useState("");
  const [scanStatus, setScanStatus] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      setCameraError("");
      setScanStatus("");
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const handleBackdropFallback = (e: React.MouseEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog || e.target !== dialog) return;
    if ("closedBy" in HTMLDialogElement.prototype) return;
    const rect = dialog.getBoundingClientRect();
    const inside =
      rect.top <= e.clientY &&
      e.clientY <= rect.top + rect.height &&
      rect.left <= e.clientX &&
      e.clientX <= rect.left + rect.width;
    if (!inside) onClose();
  };

  const navigateFromValue = (rawValue: string) => {
    const target = resolveRoomDestination(rawValue);
    if (!target) {
      setScanStatus(`Unrecognized QR payload: "${rawValue.slice(0, 60)}"`);
      return;
    }
    setScanStatus("Room recognized! Opening wall...");
    onClose();
    router.push(target);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    navigateFromValue(manualInput);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setScanStatus("Scanning QR image...");
    try {
      await configureLocalQrWasm();
      const { BarcodeDetector } = await import("barcode-detector/ponyfill");
      const detector = new BarcodeDetector({ formats: ["qr_code"] });
      const results = await detector.detect(file);
      const raw = results?.[0]?.rawValue;
      if (!raw) {
        setScanStatus("No valid room QR code found in this image.");
        return;
      }
      navigateFromValue(raw);
    } catch {
      setScanStatus("Could not read QR code from that image.");
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as any)}
      onClose={onClose}
      onClick={handleBackdropFallback}
      aria-labelledby="qr-scanner-modal-title"
      className="m-auto w-[min(94vw,460px)] rounded-3xl border border-outline/60 bg-surface-container p-6 text-on-surface shadow-2xl backdrop:bg-black/65 backdrop:backdrop-blur-sm"
    >
      <div className="flex items-start justify-between gap-3 border-b border-outline/40 pb-3">
        <div>
          <span className="figma-kicker">Camera &amp; Quick Join</span>
          <h3 id="qr-scanner-modal-title" className="mt-0.5 font-heading text-lg font-extrabold text-on-surface">
            Scan Room QR Code
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close QR scanner"
          className="flex h-8 w-8 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
        >
          <Icon name="close" size={18} />
        </button>
      </div>

      <div className="mt-4 flex flex-col gap-4">
        {isOpen && !cameraError && (
          <div className="overflow-hidden rounded-2xl border border-outline/50 bg-black/80">
            <CameraQrScanner
              onScan={(detected) => {
                const raw = detected?.[0]?.rawValue;
                if (raw) navigateFromValue(raw);
              }}
              onError={(err: unknown) => {
                const msg =
                  err instanceof Error
                    ? err.message
                    : "Camera access is unavailable or blocked on this device.";
                setCameraError(msg);
              }}
              sound={false}
              constraints={{ facingMode: "environment" }}
              formats={["qr_code"]}
              styles={{ container: { width: "100%", maxHeight: "280px" } }}
            />
          </div>
        )}

        {cameraError && (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-outline/50 bg-surface-container-low p-5 text-center">
            <Icon name="photo_camera_back" size={28} className="text-primary" />
            <p className="text-xs font-bold text-on-surface">Camera preview unavailable</p>
            <p className="text-xs text-on-surface-variant">
              {cameraError}. Allow camera permission (HTTPS/localhost) or enter the room code or link below.
            </p>
          </div>
        )}

        {scanStatus && (
          <p role="status" className="rounded-xl bg-primary-container px-3 py-2 text-xs font-semibold text-primary">
            {scanStatus}
          </p>
        )}

        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <input
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="Paste invite URL or room code (e.g. VIBE26)"
            className="flex-1 rounded-full border border-outline/60 bg-surface-container-lowest px-4 py-2 text-xs font-semibold text-on-surface outline-none placeholder:font-normal placeholder:text-on-surface-variant/60 focus:border-primary"
          />
          <button type="submit" className="figma-primary-btn px-4 py-2 text-xs">
            Join
          </button>
        </form>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          className="hidden"
          aria-label="Upload QR code image"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="figma-card flex w-full items-center justify-center gap-1.5 rounded-full py-2 text-xs font-bold text-on-surface hover:border-primary/60"
        >
          <Icon name="qr_code_scanner" size={15} className="text-primary" />
          <span>Upload QR Code Image</span>
        </button>
      </div>
    </dialog>
  );
}
