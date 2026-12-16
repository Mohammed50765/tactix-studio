import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { HQ_AGENT_MAP, HQ_AGENTS } from '../agents';
import {
  AGENT_DESK_SPECS,
  computeResponsiveCamera,
  createInitialOfficeSimulation,
  hitTestOffice,
  OFFICE_ROOMS,
  OfficeSimulationState,
  stepOfficeSimulation,
} from '../isometricEngine';
import { renderMaydanIsometricOffice } from '../isometricRenderer';
import { AgentId, AgentStatus, HqLanguage, HqVideoProject, WarRoomMessage } from '../types';
import { AgentAvatar } from './AgentAvatars';

interface MaydanIsometricOfficeProps {
  lang: HqLanguage;
  agentStatuses: Record<AgentId, AgentStatus>;
  warRoomFeed: WarRoomMessage[];
  projects: HqVideoProject[];
}

function getStatusLabel(status: AgentStatus, lang: HqLanguage): { label: string; color: string } {
  switch (status) {
    case 'working':
      return { label: lang === 'en' ? 'Working' : 'يعمل الآن', color: 'text-[#10B981]' };
    case 'approved':
      return { label: lang === 'en' ? 'Approved' : 'تم الاعتماد', color: 'text-[#34D399]' };
    case 'debating':
      return { label: lang === 'en' ? 'Debating in War-Room' : 'يناقش في طاولة الاجتماعات', color: 'text-[#F59E0B]' };
    case 'reviewing':
      return { label: lang === 'en' ? 'Reviewing QA' : 'يدقّق الجودة الآن', color: 'text-[#FBBF24]' };
    case 'rejected':
      return { label: lang === 'en' ? 'QA Rejected!' : 'رفض الشغل!', color: 'text-[#EF4444]' };
    default:
      return { label: lang === 'en' ? 'At Desk (Ready)' : 'على مكتبه (جاهز)', color: 'text-[#9CA3AF]' };
  }
}

export const MaydanIsometricOffice: React.FC<MaydanIsometricOfficeProps> = ({
  lang,
  agentStatuses,
  warRoomFeed,
  projects,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [zoom, setZoom] = useState(1);
  const [selectedAgentId, setSelectedAgentId] = useState<AgentId | null>(null);

  // Refs synced for the 60fps animation loop (zero React re-renders per frame)
  const simRef = useRef<OfficeSimulationState | null>(null);
  if (!simRef.current) {
    simRef.current = createInitialOfficeSimulation(warRoomFeed);
  }
  const latestPropsRef = useRef({ lang, agentStatuses, warRoomFeed, projects, zoom, selectedAgentId });
  latestPropsRef.current = { lang, agentStatuses, warRoomFeed, projects, zoom, selectedAgentId };

  const panRef = useRef({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origPanX: number; origPanY: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    origPanX: 0,
    origPanY: 0,
    moved: false,
  });
  const viewportSizeRef = useRef({ w: 960, h: 520 });

  // Keep simulation selection synced with React state
  useEffect(() => {
    if (simRef.current) {
      simRef.current.selectedAgentId = selectedAgentId;
    }
  }, [selectedAgentId]);

  // Mount HiDPI ResizeObserver & 60fps requestAnimationFrame loop once
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const updateCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      const cssW = Math.max(320, Math.floor(rect.width));
      const cssH = Math.max(360, Math.min(540, Math.round(cssW * 0.52)));
      if (viewportSizeRef.current.w === cssW && viewportSizeRef.current.h === cssH && canvas.width > 0) {
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(cssW * dpr);
      canvas.height = Math.floor(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      viewportSizeRef.current = { w: cssW, h: cssH };
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    updateCanvasSize();
    let resizeRafId: number | null = null;
    const ro = new ResizeObserver(() => {
      if (resizeRafId !== null) return;
      resizeRafId = requestAnimationFrame(() => {
        resizeRafId = null;
        updateCanvasSize();
      });
    });
    ro.observe(container);

    let rafId = 0;
    let lastTs = performance.now();

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      if (document.hidden) return;

      const {
        lang: curLang,
        agentStatuses: curStatuses,
        warRoomFeed: curFeed,
        projects: curProjects,
        zoom: curZoom,
      } = latestPropsRef.current;

      const sim = simRef.current!;
      const hasLiveMotion =
        sim.fadiConfrontTimer > 0 ||
        sim.officeApproveFlash > 0.01 ||
        Object.values(curStatuses).some((s) => s !== 'idle') ||
        Object.values(sim.agents).some((a) => a.waypoints.length > 0);
      const minFrameMs = hasLiveMotion ? 16 : 42;

      const elapsed = now - lastTs;
      if (elapsed < minFrameMs) return;
      const dtSec = Math.min(0.05, Math.max(0.004, elapsed / 1000));
      lastTs = now;

      stepOfficeSimulation(sim, curStatuses, curFeed, dtSec, curLang);

      const { w, h } = viewportSizeRef.current;
      const cam = computeResponsiveCamera(w, h, curZoom, panRef.current.x, panRef.current.y);
      renderMaydanIsometricOffice(ctx, w, h, cam, sim, curProjects, curLang);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      if (resizeRafId !== null) cancelAnimationFrame(resizeRafId);
      ro.disconnect();
    };
  }, []);

  const getPointerCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: panRef.current.x,
      origPanY: panRef.current.y,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { w, h } = viewportSizeRef.current;
    const cam = computeResponsiveCamera(w, h, zoom, panRef.current.x, panRef.current.y);

    if (dragRef.current.active && zoom > 1.01) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > 5) {
        dragRef.current.moved = true;
        const maxPanX = w * 0.28 * (zoom - 1);
        const maxPanY = h * 0.28 * (zoom - 1);
        panRef.current = {
          x: Math.max(-maxPanX, Math.min(maxPanX, dragRef.current.origPanX + dx)),
          y: Math.max(-maxPanY, Math.min(maxPanY, dragRef.current.origPanY + dy)),
        };
      }
      return;
    }

    const pt = getPointerCoords(e);
    const hit = hitTestOffice(simRef.current!, pt.x, pt.y, cam);
    simRef.current!.hoveredAgentId = hit ? hit.agentId : null;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    dragRef.current.moved = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (wasMoved) return;

    const pt = getPointerCoords(e);
    const { w, h } = viewportSizeRef.current;
    const cam = computeResponsiveCamera(w, h, zoom, panRef.current.x, panRef.current.y);
    const hit = hitTestOffice(simRef.current!, pt.x, pt.y, cam);
    if (hit) {
      setSelectedAgentId(hit.agentId);
    } else {
      setSelectedAgentId(null);
    }
  };

  const handleZoomChange = (delta: number) => {
    setZoom((prev) => {
      const next = Number(Math.max(0.85, Math.min(1.45, prev + delta)).toFixed(2));
      if (next <= 1) {
        panRef.current = { x: 0, y: 0 };
      }
      return next;
    });
  };

  const handleResetView = () => {
    setZoom(1);
    panRef.current = { x: 0, y: 0 };
  };

  // Compute selected employee latest output from War-Room feed
  const selectedAgentDetails = useMemo(() => {
    if (!selectedAgentId) return null;
    const info = HQ_AGENT_MAP[selectedAgentId];
    const deskSpec = AGENT_DESK_SPECS[selectedAgentId];
    const room = OFFICE_ROOMS.find((r) => r.id === deskSpec.roomId);
    const latestMsg = [...warRoomFeed].reverse().find((m) => m.agentId === selectedAgentId);
    const status = agentStatuses[selectedAgentId] ?? 'idle';
    return { info, room, latestMsg, status };
  }, [selectedAgentId, warRoomFeed, agentStatuses]);

  const activeCount = useMemo(
    () =>
      Object.values(agentStatuses).filter(
        (s) => s === 'working' || s === 'debating' || s === 'reviewing' || s === 'rejected'
      ).length,
    [agentStatuses]
  );

  return (
    <section
      aria-label={lang === 'en' ? 'MAYDAN HQ Interactive 3D Isometric Studio' : 'مقر MAYDAN HQ ثلاثي الأبعاد الحي'}
      data-testid="hq-isometric-office"
      data-active-agents={activeCount}
      className="bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl overflow-hidden"
    >
      {/* Top Studio Viewport Bar */}
      <div className="px-4 py-3 border-b border-[#D4AF37]/20 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-[#F5F2E8]">
            {lang === 'en'
              ? 'Live 3D Isometric Studio Floor (9 Specialists)'
              : 'المكتب الحي ثلاثي الأبعاد — MAYDAN HQ (9 موظفين)'}
          </h3>
          <p className="text-[11px] text-[#9CA3AF] mt-0.5">
            {lang === 'en'
              ? 'Tap any specialist or room inside the studio to inspect their live output · 60fps Canvas'
              : 'اضغط على أي موظف أو غرفة داخل المكتب لمعاينة دوره وآخر مخرج كتبه للفيديو الحالي'}
          </p>
        </div>

        {/* Zoom & Fit Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label={lang === 'en' ? 'Zoom out office' : 'تصغير المكتب'}
            onClick={() => handleZoomChange(-0.15)}
            className="min-h-[36px] min-w-[36px] rounded-lg bg-[#0A0B0E] border border-[#D4AF37]/25 hover:border-[#D4AF37]/60 text-[#E5E7EB] flex items-center justify-center cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono-tabular text-[#D4AF37] min-w-[46px] text-center font-bold">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            aria-label={lang === 'en' ? 'Zoom in office' : 'تكبير المكتب'}
            onClick={() => handleZoomChange(0.15)}
            className="min-h-[36px] min-w-[36px] rounded-lg bg-[#0A0B0E] border border-[#D4AF37]/25 hover:border-[#D4AF37]/60 text-[#E5E7EB] flex items-center justify-center cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label={lang === 'en' ? 'Fit office to screen' : 'ملاءمة الشاشة'}
            onClick={handleResetView}
            className="min-h-[36px] px-2.5 rounded-lg bg-[#0A0B0E] border border-[#D4AF37]/25 hover:border-[#D4AF37]/60 text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'Fit' : 'ملاءمة'}</span>
          </button>
        </div>
      </div>

      {/* Interactive 60fps 2.5D Isometric Canvas Stage */}
      <div ref={containerRef} className="relative w-full bg-[#0A0B0E] select-none touch-none">
        <canvas
          ref={canvasRef}
          data-testid="hq-isometric-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            if (simRef.current) simRef.current.hoveredAgentId = null;
          }}
          className={`block w-full ${zoom > 1.01 ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}`}
        />

        {/* Selected Specialist Floating Quick-Inspector Card */}
        {selectedAgentDetails && (
          <div
            role="dialog"
            aria-label={
              lang === 'en'
                ? `Inspector for ${selectedAgentDetails.info.nameEn}`
                : `بطاقة الموظف ${selectedAgentDetails.info.nameAr}`
            }
            data-testid="hq-agent-inspector-card"
            className="absolute bottom-3 start-3 end-3 sm:end-auto sm:w-[360px] bg-[#12141A]/95 backdrop-blur-md border border-[#D4AF37]/50 rounded-xl p-3.5 shadow-[0_12px_40px_rgba(0,0,0,0.65)]"
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <AgentAvatar agentId={selectedAgentDetails.info.id} size={40} className="shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-black text-[#F5F2E8] truncate">
                      {lang === 'en' ? selectedAgentDetails.info.nameEn : selectedAgentDetails.info.nameAr}
                    </h4>
                    <span className="text-[11px] font-mono-tabular text-[#D4AF37]">
                      {lang === 'en'
                        ? `Stage 0${selectedAgentDetails.info.stageNumber}`
                        : `المرحلة 0${selectedAgentDetails.info.stageNumber}`}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#D4AF37] truncate">
                    {lang === 'en' ? selectedAgentDetails.info.roleEn : selectedAgentDetails.info.roleAr}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label={lang === 'en' ? 'Close specialist card' : 'إغلاق البطاقة'}
                onClick={() => setSelectedAgentId(null)}
                className="min-h-[32px] min-w-[32px] rounded-lg hover:bg-white/10 text-[#9CA3AF] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-2.5 pt-2.5 border-t border-white/10 space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#8B93A1]">
                  {selectedAgentDetails.room
                    ? lang === 'en'
                      ? selectedAgentDetails.room.labelEn
                      : selectedAgentDetails.room.labelAr
                    : ''}
                </span>
                <span className={`font-extrabold ${getStatusLabel(selectedAgentDetails.status, lang).color}`}>
                  {getStatusLabel(selectedAgentDetails.status, lang).label}
                </span>
              </div>

              <div className="bg-[#0A0B0E] border border-[#D4AF37]/20 rounded-lg p-2.5 text-[#E5E7EB] leading-relaxed">
                <div className="text-[10px] font-bold text-[#9CA3AF] mb-1">
                  {lang === 'en' ? 'Latest Output / Note' : 'آخر مخرج في الفيديو الحالي'}
                </div>
                <p>
                  {selectedAgentDetails.latestMsg
                    ? lang === 'en'
                      ? selectedAgentDetails.latestMsg.textEn
                      : selectedAgentDetails.latestMsg.textAr
                    : lang === 'en'
                      ? selectedAgentDetails.info.bioEn
                      : selectedAgentDetails.info.bioAr}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Compact Tablet-Friendly Specialist Selector Strip (Accessible Direct Tap & Status Overview) */}
      <div className="px-3.5 py-2.5 border-t border-[#D4AF37]/15 bg-[#0E1016] flex items-center gap-1.5 overflow-x-auto">
        {HQ_AGENTS.map((agent) => {
          const st = agentStatuses[agent.id] ?? 'idle';
          const selected = selectedAgentId === agent.id;
          const dotColor =
            st === 'rejected'
              ? 'bg-[#EF4444]'
              : st === 'working' || st === 'approved'
                ? 'bg-[#10B981]'
                : st === 'debating' || st === 'reviewing'
                  ? 'bg-[#F59E0B]'
                  : 'bg-[#6B7280]';
          return (
            <button
              key={agent.id}
              type="button"
              data-testid={`hq-office-agent-btn-${agent.id}`}
              onClick={() => setSelectedAgentId(selected ? null : agent.id)}
              className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                selected
                  ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#F5D87A]'
                  : 'bg-[#12141A] border-white/10 text-[#C9CFD9] hover:border-[#D4AF37]/40 hover:text-white'
              }`}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} aria-hidden="true" />
              <span>{lang === 'en' ? agent.nameEn : agent.nameAr}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
