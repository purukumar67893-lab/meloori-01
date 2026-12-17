import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'topbar' | 'sidebar' | 'account';
}

export function PWAInstallButton({ variant = 'topbar' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    if (variant === 'sidebar') {
      return (
        <button
          type="button"
          onClick={() => void install()}
          className="w-full rounded-lg bg-[#D81B43]/15 hover:bg-[#D81B43]/25 border border-[#FF4D6D]/35 px-3 py-2 flex items-center justify-between text-xs font-medium text-white transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <Smartphone className="w-4 h-4 text-[#FF4D6D] shrink-0" aria-hidden="true" />
            <span className="truncate">Install Phone App</span>
          </span>
          <Download className="w-3.5 h-3.5 text-[#FF4D6D] shrink-0" aria-hidden="true" />
        </button>
      );
    }

    if (variant === 'account') {
      return (
        <button
          type="button"
          onClick={() => void install()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white text-xs sm:text-sm font-medium transition-colors cursor-pointer"
        >
          <Smartphone className="w-4 h-4 text-[#1ED760] shrink-0" aria-hidden="true" />
          <span>Install Android / Desktop App</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Install Meloori app"
        className="h-9 px-2.5 sm:px-3 rounded-lg bg-[#141418] hover:bg-white/[0.08] border border-white/[0.1] text-xs font-medium text-zinc-100 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-[#FF4D6D] shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        {variant === 'sidebar' ? (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className="w-full rounded-lg bg-[#D81B43]/15 hover:bg-[#D81B43]/25 border border-[#FF4D6D]/35 px-3 py-2 flex items-center justify-between text-xs font-medium text-white transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 truncate">
              <Smartphone className="w-4 h-4 text-[#FF4D6D] shrink-0" aria-hidden="true" />
              <span className="truncate">Add to Home Screen</span>
            </span>
            <Share className="w-3.5 h-3.5 text-[#FF4D6D] shrink-0" aria-hidden="true" />
          </button>
        ) : variant === 'account' ? (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white text-xs sm:text-sm font-medium transition-colors cursor-pointer"
          >
            <Share className="w-4 h-4 text-[#1ED760] shrink-0" aria-hidden="true" />
            <span>Add to Home Screen</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            aria-label="Add Meloori to iPhone or iPad Home Screen"
            className="h-9 px-2.5 sm:px-3 rounded-lg bg-[#141418] hover:bg-white/[0.08] border border-white/[0.1] text-xs font-medium text-zinc-100 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#FF4D6D] shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Add App</span>
          </button>
        )}

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install Meloori on iPhone or iPad"
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          >
            <div className="w-full max-w-sm rounded-2xl bg-[#141418] border border-white/[0.12] p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/apple-touch-icon.png"
                    alt="Meloori app icon"
                    className="w-9 h-9 rounded-lg object-cover ring-1 ring-white/10"
                  />
                  <div>
                    <h3 className="font-display text-base font-semibold text-white">Install Meloori</h3>
                    <p className="text-xs text-zinc-400">Connect directly to your Home Screen</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/[0.06]"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <ol className="space-y-2.5 text-xs text-zinc-300 leading-relaxed">
                <li className="flex items-start gap-2.5 p-2.5 rounded-lg bg-white/[0.04]">
                  <span className="w-5 h-5 rounded-full bg-[#D81B43] text-white font-semibold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Tap the <strong className="text-white">Share</strong> button in your Safari toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 p-2.5 rounded-lg bg-white/[0.04]">
                  <span className="w-5 h-5 rounded-full bg-[#D81B43] text-white font-semibold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Scroll down and select <strong className="text-white">Add to Home Screen</strong> for full-screen &amp; lock-screen playback.
                  </span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full h-9 rounded-lg bg-[#D81B43] hover:bg-[#BE123C] text-white text-xs font-semibold transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
