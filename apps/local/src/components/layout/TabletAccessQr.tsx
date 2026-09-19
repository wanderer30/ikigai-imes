"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, QrCode } from "lucide-react";
import { getTabletAccessUrlAction } from "@/lib/actions/tablet-access.actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type TabletAccessPanelProps = {
  className?: string;
  /** Larger QR for dialogs / primary scan target */
  size?: "sm" | "lg";
};

function TabletAccessPanel({ className, size = "lg" }: TabletAccessPanelProps) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getTabletAccessUrlAction()
      .then((result) => {
        if (cancelled) return;
        setUrl(result.success ? result.data : null);
      })
      .catch(() => {
        if (!cancelled) setUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!url) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    const px = size === "lg" ? 240 : 160;
    QRCode.toDataURL(url, {
      width: px,
      margin: 2,
      errorCorrectionLevel: "M",
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [url, size]);

  async function copyUrl() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn("[tablet-access] clipboard copy failed", err);
    }
  }

  if (url === undefined) {
    return (
      <div className={cn("text-center text-sm text-muted-foreground", className)}>
        Loading tablet link…
      </div>
    );
  }

  if (!url) {
    return (
      <div className={cn("text-center text-sm text-muted-foreground", className)}>
        No LAN address detected. Connect this PC to Wi‑Fi or Ethernet, then
        restart the app (launcher.exe) to get a tablet QR code.
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col items-center gap-3", className)}>
      {qrDataUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- data URL from qrcode
        <img
          src={qrDataUrl}
          alt={`QR code for ${url}`}
          width={size === "lg" ? 240 : 160}
          height={size === "lg" ? 240 : 160}
          className="rounded-md bg-white p-1"
        />
      ) : (
        <div
          className={cn(
            "animate-pulse rounded-md bg-muted",
            size === "lg" ? "size-[240px]" : "size-[160px]",
          )}
        />
      )}
      <p className="max-w-full break-all text-center font-mono text-sm text-foreground">
        {url}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={copyUrl}>
        {copied ? (
          <>
            <Check className="size-3.5" />
            Copied
          </>
        ) : (
          <>
            <Copy className="size-3.5" />
            Copy link
          </>
        )}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Same Wi‑Fi as this PC. Keep the launcher window open while using tablets.
      </p>
    </div>
  );
}

/** Compact card for the login page — visible before anyone signs in. */
export function TabletAccessLoginCard({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "papyrus-paper w-full max-w-sm rounded-sm p-5",
        className,
      )}
    >
      <div className="mb-3 flex items-center justify-center gap-2 text-foreground">
        <QrCode className="size-4 shrink-0" />
        <h3 className="font-heading text-sm font-semibold">Open on a tablet</h3>
      </div>
      <p className="mb-4 text-center text-xs text-muted-foreground">
        Scan this code with the tablet camera (same Wi‑Fi).
      </p>
      <TabletAccessPanel size="sm" />
    </div>
  );
}

/** Header control — opens a dialog with a large QR. */
export function TabletAccessHeaderButton() {
  // Base UI DialogTrigger generates ids via React useId; mount dialog only on
  // the client so SSR/client id prefixes cannot diverge in the shell header.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const triggerButton = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="text-foreground/70 dark:text-muted-foreground"
      aria-label="Tablet access"
      title="Tablet access"
    >
      <QrCode className="size-5" />
    </Button>
  );

  if (!mounted) {
    return triggerButton;
  }

  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="text-foreground/70 dark:text-muted-foreground"
            aria-label="Tablet access"
            title="Tablet access"
          />
        }
      >
        <QrCode className="size-5" />
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Tablet access</DialogTitle>
          <DialogDescription>
            Scan with a phone or tablet on the same Wi‑Fi to open this app.
          </DialogDescription>
        </DialogHeader>
        <TabletAccessPanel size="lg" className="py-2" />
      </DialogContent>
    </Dialog>
  );
}
