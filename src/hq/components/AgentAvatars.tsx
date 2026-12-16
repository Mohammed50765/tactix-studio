import React from 'react';
import { AgentId } from '../types';

interface AgentAvatarProps {
  agentId: AgentId;
  size?: number;
  className?: string;
}

/**
 * Custom editorial geometric SVG portraits tailored to each of the 9 MAYDAN HQ specialists.
 * Zero external URLs, zero broken images, razor-sharp on Retina tablets and desktop monitors.
 */
export const AgentAvatar: React.FC<AgentAvatarProps> = ({
  agentId,
  size = 48,
  className = '',
}) => {
  switch (agentId) {
    case 'tariq':
      // Growth & Algorithm Lead — sleek analytical glasses + upward chart motif
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 64 64"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <rect width="64" height="64" rx="14" fill="#171A22" />
          <path d="M10 50 L22 40 L34 44 L54 22" stroke="#D4AF37" strokeOpacity="0.22" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M16 58 C18 46 25 42 32 42 C39 42 46 46 48 58" fill="#232836" stroke="#D4AF37" strokeOpacity="0.4" strokeWidth="1.5" />
          <circle cx="32" cy="27" r="11" fill="#E6C9A8" />
          <path d="M21 24 C22 15 28 14 34 15 C40 16 43 20 43 24 C40 20 26 20 21 24 Z" fill="#181B22" />
          <rect x="23" y="25" width="7.5" height="4.8" rx="1.5" stroke="#D4AF37" strokeWidth="1.6" fill="#0D1016" fillOpacity="0.65" />
          <rect x="33.5" y="25" width="7.5" height="4.8" rx="1.5" stroke="#D4AF37" strokeWidth="1.6" fill="#0D1016" fillOpacity="0.65" />
          <line x1="30.5" y1="27.2" x2="33.5" y2="27.2" stroke="#D4AF37" strokeWidth="1.5" />
          <path d="M29 33.5 Q32 35.5 35 33.5" stroke="#6E4E35" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );

    case 'karim':
      // Audience Psychologist — round spectacles + calm insight aura
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect width="64" height="64" rx="14" fill="#1A1714" />
          <circle cx="32" cy="28" r="22" stroke="#F59E0B" strokeOpacity="0.16" strokeWidth="1.5" strokeDasharray="4 4" />
          <path d="M16 58 C19 46 25 43 32 43 C39 43 45 46 48 58" fill="#2A241D" stroke="#F59E0B" strokeOpacity="0.4" strokeWidth="1.5" />
          <circle cx="32" cy="27" r="11" fill="#DFC0A0" />
          <path d="M21 25 C21 17 26 14 32 14 C38 14 43 17 43 25 C39 19 25 19 21 25 Z" fill="#2B2725" />
          <circle cx="27.2" cy="27.5" r="3.6" stroke="#F59E0B" strokeWidth="1.5" />
          <circle cx="36.8" cy="27.5" r="3.6" stroke="#F59E0B" strokeWidth="1.5" />
          <line x1="30.8" y1="27.5" x2="33.2" y2="27.5" stroke="#F59E0B" strokeWidth="1.4" />
          <path d="M27 33.5 Q32 36.8 37 33.5" stroke="#5A4230" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case 'samer':
      // Small-Sided Tactical Analyst — coach collar + whistle lanyard + pitch grid
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect width="64" height="64" rx="14" fill="#111917" />
          <rect x="8" y="8" width="48" height="48" rx="8" stroke="#10B981" strokeOpacity="0.18" strokeWidth="1.2" />
          <line x1="8" y1="32" x2="56" y2="32" stroke="#10B981" strokeOpacity="0.16" strokeWidth="1.2" />
          <path d="M15 58 C17 45 24 42 32 42 C40 42 47 45 49 58" fill="#162822" stroke="#10B981" strokeOpacity="0.5" strokeWidth="1.5" />
          <path d="M27 42 L32 52 L37 42" stroke="#D4AF37" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="32" cy="53.5" r="2.2" fill="#D4AF37" />
          <circle cx="32" cy="26.5" r="11" fill="#D7B28E" />
          <path d="M21 23 C22 15 27 13 32 13 C37 13 42 15 43 23 L41 21 C37 18 27 18 23 21 Z" fill="#14181D" />
          <path d="M24 31 C26 36.5 38 36.5 40 31 C37 34 27 34 24 31 Z" fill="#232830" />
          <circle cx="28" cy="26.5" r="1.4" fill="#15181E" />
          <circle cx="36" cy="26.5" r="1.4" fill="#15181E" />
        </svg>
      );

    case 'zain':
      // Viral Hook & Scriptwriter — kinetic studio headphones + lightning spark
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect width="64" height="64" rx="14" fill="#181713" />
          <path d="M16 58 C18 46 25 43 32 43 C39 43 46 46 48 58" fill="#25231D" stroke="#EAB308" strokeOpacity="0.45" strokeWidth="1.5" />
          <path d="M18 28 C18 16 24 12 32 12 C40 12 46 16 46 28" stroke="#EAB308" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="15" y="25" width="4.5" height="10" rx="2" fill="#EAB308" />
          <rect x="44.5" y="25" width="4.5" height="10" rx="2" fill="#EAB308" />
          <circle cx="32" cy="28" r="10.5" fill="#E8C9A6" />
          <path d="M22 25 C24 17 31 15 39 18 C42 20 42 24 42 26 C36 21 28 21 22 25 Z" fill="#16181F" />
          <circle cx="28" cy="28" r="1.4" fill="#16181F" />
          <circle cx="36" cy="28" r="1.4" fill="#16181F" />
          <path d="M28.5 33.5 Q32 36 36 33" stroke="#7A563A" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case 'laith':
      // Humanizer & Anti-AI-Slop Editor — sharp collar + golden red-pen/mic accent
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect width="64" height="64" rx="14" fill="#121A18" />
          <path d="M16 58 C18 46 25 43 32 43 C39 43 46 46 48 58" fill="#1B2A25" stroke="#34D399" strokeOpacity="0.45" strokeWidth="1.5" />
          <circle cx="32" cy="27" r="11" fill="#E2BE9A" />
          <path d="M21 25 C21 16 26 14 33 14 C40 14 43 18 43 25 C38 19.5 26 19.5 21 25 Z" fill="#1A1D24" />
          <circle cx="28" cy="27.2" r="1.4" fill="#14171D" />
          <circle cx="36" cy="27.2" r="1.4" fill="#14171D" />
          <path d="M28 33 H36" stroke="#6B4C35" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M46 44 L54 36 L56 38 L48 46 Z" fill="#34D399" />
        </svg>
      );

    case 'fadi':
      // Executive QA Gatekeeper — stern dark executive blazer + crimson/gold sharp frame
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect width="64" height="64" rx="14" fill="#1B1214" />
          <path d="M14 58 C17 44 24 41 32 41 C40 41 47 44 50 58" fill="#231619" stroke="#EF4444" strokeOpacity="0.55" strokeWidth="1.6" />
          <path d="M27 42 L32 50 L37 42" fill="#EF4444" fillOpacity="0.28" />
          <circle cx="32" cy="26.5" r="11" fill="#DCBA99" />
          <path d="M21 22 C22 15 27 13.5 32 13.5 C37 13.5 42 15 43 22 C39 18 25 18 21 22 Z" fill="#1E2028" />
          <path d="M24 24.5 L30.5 25.8" stroke="#1A1C22" strokeWidth="1.9" strokeLinecap="round" />
          <path d="M40 24.5 L33.5 25.8" stroke="#1A1C22" strokeWidth="1.9" strokeLinecap="round" />
          <circle cx="27.8" cy="28" r="1.4" fill="#171920" />
          <circle cx="36.2" cy="28" r="1.4" fill="#171920" />
          <path d="M28 33.5 Q32 32.3 36 33.5" stroke="#5A3D2B" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );

    case 'omar':
      // 3D & Camera Director — cinematic viewfinder frame + gold lens visor
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect width="64" height="64" rx="14" fill="#15171F" />
          <path d="M10 18 V10 H18 M46 10 H54 V18 M10 46 V54 H18 M46 54 H54 V46" stroke="#D4AF37" strokeOpacity="0.4" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M16 58 C18 46 25 43 32 43 C39 43 46 46 48 58" fill="#202432" stroke="#D4AF37" strokeOpacity="0.45" strokeWidth="1.5" />
          <circle cx="32" cy="27" r="10.8" fill="#E3C19E" />
          <path d="M21 24 C22 16 28 14 35 15 C41 16 43 20 43 24 Z" fill="#161922" />
          <rect x="22.5" y="24.5" width="19" height="5.5" rx="2.5" fill="#11131A" stroke="#D4AF37" strokeWidth="1.5" />
          <circle cx="28" cy="27.2" r="1.4" fill="#D4AF37" />
          <circle cx="36" cy="27.2" r="1.4" fill="#D4AF37" />
          <path d="M29 33.8 H35" stroke="#6E4E35" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );

    case 'rami':
      // Motion & VFX Artist — geometric prism lines + bold amber creative look
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect width="64" height="64" rx="14" fill="#1A1614" />
          <polygon points="32,7 55,20 55,44 32,57 9,44 9,20" stroke="#F59E0B" strokeOpacity="0.2" strokeWidth="1.4" />
          <path d="M16 58 C18 46 25 43 32 43 C39 43 46 46 48 58" fill="#29211B" stroke="#F59E0B" strokeOpacity="0.45" strokeWidth="1.5" />
          <circle cx="32" cy="27" r="10.8" fill="#E5C5A3" />
          <path d="M21 25 C22 15 29 13 37 15 C42 17 43 21 43 25 C38 20 26 20 21 25 Z" fill="#1E1B1A" />
          <circle cx="28" cy="27.5" r="1.4" fill="#1A1818" />
          <circle cx="36" cy="27.5" r="1.4" fill="#1A1818" />
          <path d="M28 33 Q32 36 36 33" stroke="#7A5438" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case 'bassel':
      // Audio SFX & Publishing Lead — studio boom headset + crisp emerald waveform
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
          <rect width="64" height="64" rx="14" fill="#111917" />
          <path d="M10 16 V22 M14 13 V25 M18 17 V21 M46 17 V21 M50 13 V25 M54 16 V22" stroke="#10B981" strokeOpacity="0.35" strokeWidth="2" strokeLinecap="round" />
          <path d="M16 58 C18 46 25 43 32 43 C39 43 46 46 48 58" fill="#182924" stroke="#10B981" strokeOpacity="0.45" strokeWidth="1.5" />
          <path d="M20 27 C20 17 25 13 32 13 C39 13 44 17 44 27" stroke="#10B981" strokeWidth="2" strokeLinecap="round" />
          <circle cx="32" cy="27.5" r="10.5" fill="#DFBE9B" />
          <path d="M22 24 C24 17 30 15 38 17 C41 19 42 22 42 24 C36 20 28 20 22 24 Z" fill="#161A20" />
          <circle cx="28" cy="27.5" r="1.4" fill="#15181F" />
          <circle cx="36" cy="27.5" r="1.4" fill="#15181F" />
          <path d="M43 31 Q39 35.5 34 35" stroke="#10B981" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="33.5" cy="35" r="1.5" fill="#10B981" />
        </svg>
      );
  }
};
