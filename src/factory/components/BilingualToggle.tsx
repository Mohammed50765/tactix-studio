import React from 'react';
import { ReelLanguage } from '../types';

interface BilingualToggleProps {
  value: ReelLanguage;
  onChange: (lang: ReelLanguage) => void;
}

export const BilingualToggle: React.FC<BilingualToggleProps> = ({ value, onChange }) => {
  return (
    <div
      role="group"
      aria-label="لغة الريل (عربي / إنجليزي)"
      dir="ltr"
      className="inline-flex items-center bg-[#0B0D10] border border-[#28303E] rounded-lg p-0.5 shrink-0"
    >
      <button
        type="button"
        data-testid="bilingual-toggle-ar"
        aria-pressed={value === 'ar'}
        onClick={() => onChange('ar')}
        className={`px-2.5 py-1 rounded-md text-xs font-extrabold transition-colors whitespace-nowrap ${
          value === 'ar'
            ? 'bg-[#F5B700] text-[#090B0E]'
            : 'text-[#9CA3AF] hover:text-[#F3F3EE]'
        }`}
      >
        🇸🇦 AR
      </button>
      <button
        type="button"
        data-testid="bilingual-toggle-en"
        aria-pressed={value === 'en'}
        onClick={() => onChange('en')}
        className={`px-2.5 py-1 rounded-md text-xs font-extrabold transition-colors whitespace-nowrap ${
          value === 'en'
            ? 'bg-[#F5B700] text-[#090B0E]'
            : 'text-[#9CA3AF] hover:text-[#F3F3EE]'
        }`}
      >
        🇬🇧 EN
      </button>
    </div>
  );
};
