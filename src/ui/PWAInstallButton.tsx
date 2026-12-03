import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const PWAInstallButton: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event): void => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = (): void => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isInstalled) return null;

  if (deferredPrompt) {
    return (
      <button
        type="button"
        onClick={async () => {
          await deferredPrompt.prompt();
          const { outcome } = await deferredPrompt.userChoice;
          if (outcome === 'accepted') {
            setIsInstalled(true);
            setDeferredPrompt(null);
          }
        }}
        className="flex items-center gap-1.5 rounded-lg border border-[#242B27] bg-[#161B18] px-2.5 py-1.5 text-xs font-medium text-[#F4F7F5] transition-colors hover:border-[#3A443E] whitespace-nowrap shrink-0"
        aria-label="تثبيت التطبيق كتطبيق مستقل"
      >
        <Download className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">تثبيت</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-1.5 rounded-lg border border-[#242B27] bg-[#161B18] px-2.5 py-1.5 text-xs font-medium text-[#F4F7F5] whitespace-nowrap shrink-0"
          aria-label="تثبيت التطبيق على iPhone"
        >
          <Download className="h-3.5 w-3.5" />
          <span>تثبيت</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          >
            <div className="w-full max-w-sm rounded-xl border border-[#242B27] bg-[#121614] p-5 text-right">
              <h3 className="text-base font-bold text-[#F4F7F5]">تثبيت TACTIX على iOS</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#A3AEA7]">
                1. اضغط على زر المشاركة في شريط Safari السفلي.
                <br />
                2. اختر «إضافة إلى الشاشة الرئيسية» لتشغيل الاستوديو بوضع ملء الشاشة.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-[#C9F73A] py-2 text-sm font-bold text-[#0B0D0C]"
              >
                حسناً
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
