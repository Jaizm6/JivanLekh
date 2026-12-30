import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Cable,
  Calculator,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Flame,
  Image as ImageIcon,
  Laptop,
  LayoutTemplate,
  Lock,
  Maximize2,
  Minimize2,
  Network,
  Pencil,
  Phone,
  Play,
  Plus,
  Redo2,
  Router,
  ScanSearch,
  Server,
  Shield,
  ShieldAlert,
  Square,
  Trash2,
  Undo2,
  Unlock,
  Wifi,
  X,
  ZoomIn,
  ZoomOut,
  BookOpen,
} from 'lucide-react';
import { CustomColorCodeButton } from '../ui/CustomColorCodeButton';
import { CanvasPreviewLock } from './CanvasPreviewLock';
import { FloatingPortalMenu } from '../ui/FloatingPortalMenu';
import {
  computePreviewBoxFit,
  InlineFloatingControls,
  InlineFloatingTitle,
  PREVIEW_TOP_RESERVE_PX,
} from './InlineBlockChrome';

const DEFAULT_NETWORK_TITLES = new Set([
  '',
  'Office Network & Firewall Topology',
  'Branch Office · Firewall & VLAN Architecture',
  'HA Perimeter + Dual-ISP + IPsec VPN',
  'Custom Network Topology',
  'Home / Lab Network Topology',
  'Untitled Network',
]);

function isDefaultNetworkTitle(title: string | undefined): boolean {
  return DEFAULT_NETWORK_TITLES.has((title || '').trim());
}
import {
  CABLE_CATALOG,
  type CableType,
  DEVICE_CATALOG,
  type FirewallRule,
  type NetworkDevice,
  type NetworkDeviceType,
  type NetworkInterface,
  type NetworkLink,
  type NetworkTopologyPayload,
  type SecurityZone,
  type VlanEntry,
  type WifiSsid,
  createDeviceDefaults,
  makeNetId,
} from './network/types';
import {
  NETWORK_TEMPLATES,
  createDefaultNetworkPayload,
  parseNetworkPayload,
} from './network/templates';
import {
  type PacketTraceResult,
  buildNetworkSvgString,
  computeCidrInfo,
  serializeNetworkToMarkdown,
  simulatePacketTrace,
} from './network/simulator';
import {
  downloadPngFromSvg,
  downloadSvgFile,
  printSvgAsPdf,
} from './mindmap/exportUtils';

export { createDefaultNetworkPayload, parseNetworkPayload };

interface Props {
  rawPayload: string;
  readOnly?: boolean;
  onRequestUnlockEdit?: () => void;
  onInsertRunbookBlocks?: (markdown: string) => void;
  onChangePayload: (nextJson: string) => void;
}

function renderDeviceIcon(type: NetworkDeviceType, color: string, cls = 'w-5 h-5') {
  switch (type) {
    case 'ngfw':
      return <Shield className={cls} style={{ color }} />;
    case 'firewall':
      return <Flame className={cls} style={{ color }} />;
    case 'router':
      return <Router className={cls} style={{ color }} />;
    case 'core_switch':
    case 'switch':
      return <Network className={cls} style={{ color }} />;
    case 'ap':
      return <Wifi className={cls} style={{ color }} />;
    case 'server':
      return <Server className={cls} style={{ color }} />;
    case 'pc':
      return <Laptop className={cls} style={{ color }} />;
    case 'phone':
      return <Phone className={cls} style={{ color }} />;
    case 'cloud':
      return <Cloud className={cls} style={{ color }} />;
    case 'vpn':
      return <Lock className={cls} style={{ color }} />;
  }
}

export const NetworkTopologyBlock = React.memo(function NetworkTopologyBlock({
  rawPayload,
  readOnly = false,
  onRequestUnlockEdit,
  onInsertRunbookBlocks,
  onChangePayload,
}: Props) {
  const parsed = useMemo(() => parseNetworkPayload(rawPayload), [rawPayload]);
  const [payload, setPayload] = useState<NetworkTopologyPayload>(parsed);
  const payloadRef = useRef(payload);
  payloadRef.current = payload;
  const lastRawRef = useRef(rawPayload);

  useEffect(() => {
    if (rawPayload !== lastRawRef.current) {
      lastRawRef.current = rawPayload;
      setPayload(parsed);
    }
  }, [rawPayload, parsed]);

  const onChangeRef = useRef(onChangePayload);
  onChangeRef.current = onChangePayload;

  const [historyPast, setHistoryPast] = useState<NetworkTopologyPayload[]>([]);
  const [historyFuture, setHistoryFuture] = useState<NetworkTopologyPayload[]>([]);

  const commit = useCallback((next: NetworkTopologyPayload, pushUndo = true) => {
    if (pushUndo) {
      setHistoryPast((p) => [...p.slice(-29), payloadRef.current]);
      setHistoryFuture([]);
    }
    payloadRef.current = next;
    setPayload(next);
    const json = JSON.stringify(next);
    lastRawRef.current = json;
    onChangeRef.current(json);
  }, []);

  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [localUnlock, setLocalUnlock] = useState<boolean>(false);
  const effectiveReadOnly = Boolean(readOnly && !localUnlock);
  const templatesBtnRef = useRef<HTMLButtonElement | null>(null);
  const exportBtnRef = useRef<HTMLButtonElement | null>(null);
  const hasCustomTitle = !isDefaultNetworkTitle(payload.title);

  const openFullscreenEdit = useCallback(() => {
    setZenMode(false);
    setLocalUnlock(true);
    if (readOnly) onRequestUnlockEdit?.();
    setConnectCableMode(false);
    setConnectFromDeviceId(null);
    setIsFullscreen(true);
  }, [readOnly, onRequestUnlockEdit]);

  const openFullscreenZen = useCallback(() => {
    setZenMode(true);
    setTemplatesOpen(false);
    setExportOpen(false);
    setSimOpen(false);
    setCalcOpen(false);
    setConnectCableMode(false);
    setConnectFromDeviceId(null);
    setIsFullscreen(true);
  }, []);

  const exitFullscreen = useCallback(() => {
    setZenMode(false);
    setTemplatesOpen(false);
    setExportOpen(false);
    setConnectCableMode(false);
    setConnectFromDeviceId(null);
    setIsFullscreen(false);
  }, []);

  const [zoom, setZoom] = useState<number>(0.92);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 24, y: 20 });
  const panRef = useRef(pan);
  panRef.current = pan;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const [isPanning, setIsPanning] = useState<boolean>(false);

  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(
    parsed.devices[0]?.id ?? null
  );
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'overview' | 'ports' | 'firewall' | 'vlans'>('overview');

  // Cable connection mode
  const [connectCableMode, setConnectCableMode] = useState<boolean>(false);
  const [activeCableType, setActiveCableType] = useState<CableType>('copper');
  const [connectFromDeviceId, setConnectFromDeviceId] = useState<string | null>(null);

  // Simulator & Subnet Calc & Menus
  const [simOpen, setSimOpen] = useState<boolean>(false);
  const [simSrcId, setSimSrcId] = useState<string>(parsed.devices[parsed.devices.length - 1]?.id ?? '');
  const [simDstId, setSimDstId] = useState<string>(parsed.devices[0]?.id ?? '');
  const [simPort, setSimPort] = useState<string>('HTTPS/443');
  const [traceResult, setTraceResult] = useState<PacketTraceResult | null>(null);

  const [calcOpen, setCalcOpen] = useState<boolean>(false);
  const [calcInput, setCalcInput] = useState<string>('10.10.10.0/24');
  const cidrInfo = useMemo(() => computeCidrInfo(calcInput), [calcInput]);

  const [templatesOpen, setTemplatesOpen] = useState<boolean>(false);
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((p) => (p === msg ? null : p)), 1800);
  }, []);

  const handleUndo = useCallback(() => {
    if (effectiveReadOnly) return;
    setHistoryPast((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setHistoryFuture((f) => [payloadRef.current, ...f.slice(0, 29)]);
      commit(last, false);
      return prev.slice(0, -1);
    });
  }, [effectiveReadOnly, commit]);

  const handleRedo = useCallback(() => {
    if (effectiveReadOnly) return;
    setHistoryFuture((prev) => {
      if (prev.length === 0) return prev;
      const [next, ...rest] = prev;
      setHistoryPast((p) => [...p.slice(-29), payloadRef.current]);
      commit(next, false);
      return rest;
    });
  }, [effectiveReadOnly, commit]);

  const fitView = useCallback((target: NetworkTopologyPayload = payloadRef.current) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const xs = [
      ...target.devices.map((d) => d.x),
      ...target.zones.map((z) => z.x),
      0,
    ];
    const xMaxs = [
      ...target.devices.map((d) => d.x + 120),
      ...target.zones.map((z) => z.x + z.w),
      400,
    ];
    const ys = [
      ...target.devices.map((d) => d.y),
      ...target.zones.map((z) => z.y),
      0,
    ];
    const yMaxs = [
      ...target.devices.map((d) => d.y + 80),
      ...target.zones.map((z) => z.y + z.h),
      300,
    ];
    const minX = Math.min(...xs);
    const maxX = Math.max(...xMaxs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...yMaxs);
    const w = Math.max(200, maxX - minX);
    const h = Math.max(160, maxY - minY);
    const vpW = vp.clientWidth || 720;
    const vpH = vp.clientHeight || 420;
    const nextZoom = Math.max(
      0.4,
      Math.min(1.15, Math.min((vpW - 56) / w, (vpH - 56) / h))
    );
    setZoom(Number(nextZoom.toFixed(2)));
    setPan({
      x: Math.round(vpW / 2 - ((minX + maxX) / 2) * nextZoom),
      y: Math.round(vpH / 2 - ((minY + maxY) / 2) * nextZoom),
    });
  }, []);

  const selectedDevice = useMemo(
    () => payload.devices.find((d) => d.id === selectedDeviceId) ?? null,
    [payload.devices, selectedDeviceId]
  );
  const selectedLink = useMemo(
    () => payload.links.find((l) => l.id === selectedLinkId) ?? null,
    [payload.links, selectedLinkId]
  );
  const selectedZone = useMemo(
    () => payload.zones.find((z) => z.id === selectedZoneId) ?? null,
    [payload.zones, selectedZoneId]
  );

  const totalRules = useMemo(
    () => payload.devices.reduce((sum, d) => sum + d.firewallRules.length, 0),
    [payload.devices]
  );

  const updateDevice = useCallback(
    (devId: string, updater: (d: NetworkDevice) => NetworkDevice, pushUndo = true) => {
      commit(
        {
          ...payloadRef.current,
          devices: payloadRef.current.devices.map((d) =>
            d.id === devId ? updater(d) : d
          ),
        },
        pushUndo
      );
    },
    [commit]
  );

  const addDevice = (type: NetworkDeviceType) => {
    if (effectiveReadOnly) return;
    const countSame = payload.devices.filter((d) => d.type === type).length + 1;
    const offsetX = Math.round((160 - pan.x) / zoom + ((payload.devices.length % 4) * 45));
    const offsetY = Math.round((120 - pan.y) / zoom + ((payload.devices.length % 3) * 40));
    const dev = createDeviceDefaults(type, offsetX, offsetY, countSame);
    commit({ ...payload, devices: [...payload.devices, dev] }, true);
    setSelectedDeviceId(dev.id);
    setSelectedLinkId(null);
    setSelectedZoneId(null);
    if (type === 'ngfw' || type === 'firewall') setInspectorTab('firewall');
    else setInspectorTab('overview');
  };

  const addZone = () => {
    if (effectiveReadOnly) return;
    const z: SecurityZone = {
      id: makeNetId('zn'),
      name: `ZONE-${payload.zones.length + 1}`,
      cidr: '10.10.0.0/24',
      color: '#0284c7',
      x: Math.round((80 - pan.x) / zoom),
      y: Math.round((80 - pan.y) / zoom),
      w: 240,
      h: 180,
    };
    commit({ ...payload, showZones: true, zones: [...payload.zones, z] }, true);
    setSelectedZoneId(z.id);
    setSelectedDeviceId(null);
    setSelectedLinkId(null);
  };

  const handleDevicePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    dev: NetworkDevice
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button, input, select')) return;
    e.stopPropagation();

    if (connectCableMode && !effectiveReadOnly) {
      if (!connectFromDeviceId) {
        setConnectFromDeviceId(dev.id);
        setSelectedDeviceId(dev.id);
        return;
      }
      if (connectFromDeviceId !== dev.id) {
        const fromDev = payload.devices.find((d) => d.id === connectFromDeviceId);
        const cableMeta = CABLE_CATALOG.find((c) => c.type === activeCableType) ?? CABLE_CATALOG[0];
        const newLink: NetworkLink = {
          id: makeNetId('lnk'),
          fromDeviceId: connectFromDeviceId,
          fromPort: fromDev?.interfaces[0]?.name || 'port1',
          toDeviceId: dev.id,
          toPort: dev.interfaces[0]?.name || 'port1',
          cableType: activeCableType,
          speed: cableMeta.defaultSpeed,
          status: 'up',
        };
        commit({ ...payload, links: [...payload.links, newLink] }, true);
        setSelectedLinkId(newLink.id);
        setSelectedDeviceId(null);
        setSelectedZoneId(null);
        setConnectFromDeviceId(null);
        setConnectCableMode(false);
        showToast('Cable connected');
        return;
      }
      setConnectFromDeviceId(null);
      return;
    }

    setSelectedDeviceId(dev.id);
    setSelectedLinkId(null);
    setSelectedZoneId(null);

    if (effectiveReadOnly) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = dev.x;
    const origY = dev.y;
    let dragged = false;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / Math.max(0.2, zoomRef.current);
      const dy = (ev.clientY - startY) / Math.max(0.2, zoomRef.current);
      if (!dragged && Math.hypot(dx, dy) > 4) {
        dragged = true;
      }
      if (dragged) {
        const nx = payloadRef.current.gridSnap ? Math.round((origX + dx) / 10) * 10 : Math.round(origX + dx);
        const ny = payloadRef.current.gridSnap ? Math.round((origY + dy) / 10) * 10 : Math.round(origY + dy);
        updateDevice(dev.id, (d) => ({ ...d, x: nx, y: ny }), false);
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleZonePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    zone: SecurityZone,
    resizeCorner = false
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    setSelectedZoneId(zone.id);
    setSelectedDeviceId(null);
    setSelectedLinkId(null);
    if (effectiveReadOnly) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = zone.x;
    const origY = zone.y;
    const origW = zone.w;
    const origH = zone.h;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / Math.max(0.2, zoomRef.current);
      const dy = (ev.clientY - startY) / Math.max(0.2, zoomRef.current);
      commit(
        {
          ...payloadRef.current,
          zones: payloadRef.current.zones.map((z) => {
            if (z.id !== zone.id) return z;
            if (resizeCorner) {
              return {
                ...z,
                w: Math.max(120, Math.round(origW + dx)),
                h: Math.max(100, Math.round(origH + dy)),
              };
            }
            return {
              ...z,
              x: Math.round(origX + dx),
              y: Math.round(origY + dy),
            };
          }),
        },
        false
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button, input, select, textarea')) return;
    setTemplatesOpen(false);
    setExportOpen(false);
    const startX = e.clientX;
    const startY = e.clientY;
    const origPanX = panRef.current.x;
    const origPanY = panRef.current.y;
    setIsPanning(true);

    const onMove = (ev: PointerEvent) => {
      setPan({
        x: Math.round(origPanX + (ev.clientX - startX)),
        y: Math.round(origPanY + (ev.clientY - startY)),
      });
    };
    const onUp = () => {
      setIsPanning(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey && !isFullscreen) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 1.1 : 0.91;
    setZoom((z) => Math.max(0.4, Math.min(1.6, Number((z * delta).toFixed(2)))));
  };

  const deviceMap = useMemo(
    () => new Map(payload.devices.map((d) => [d.id, d])),
    [payload.devices]
  );

  // Read-only tight inline crop around devices and zones (never modifies saved coords)
  const inlinePreviewFit = useMemo(() => {
    const xs: number[] = [];
    const xMaxs: number[] = [];
    const ys: number[] = [];
    const yMaxs: number[] = [];
    for (const d of payload.devices) {
      xs.push(d.x);
      xMaxs.push(d.x + 120);
      ys.push(d.y);
      yMaxs.push(d.y + 80);
    }
    if (payload.showZones) {
      for (const z of payload.zones) {
        xs.push(z.x);
        xMaxs.push(z.x + z.w);
        ys.push(z.y);
        yMaxs.push(z.y + z.h);
      }
    }
    const bounds =
      xs.length > 0
        ? {
            minX: Math.min(...xs),
            minY: Math.min(...ys),
            maxX: Math.max(...xMaxs),
            maxY: Math.max(...yMaxs),
          }
        : null;
    const widthGuess = viewportRef.current?.clientWidth || 640;
    return computePreviewBoxFit(bounds, widthGuess, {
      pad: 16,
      topReserve: payload.inlineZen ? 0 : PREVIEW_TOP_RESERVE_PX,
      minHeight: 112,
      maxHeight: 360,
      emptyHeight: 120,
      minScale: 0.3,
      maxScale: 1.05,
    });
  }, [payload.devices, payload.zones, payload.showZones, payload.inlineZen]);

  const shell = (
    <div
      data-no-drawer-swipe="true"
      data-network-map-root="true"
      className={`${
        isFullscreen
          ? 'fixed inset-0 sm:inset-3 z-[120] h-[100dvh] sm:h-auto rounded-none sm:rounded-xl shadow-2xl flex flex-col border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950'
          : payload.inlineZen
            ? 'jl-inline-block my-[var(--jl-box-gap-y)] relative flex flex-col border-0 bg-transparent shadow-none p-0'
            : 'jl-inline-block jl-box-compact relative flex flex-col border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950'
      } overflow-hidden`}
    >
      {/* Floating Exit Zen Button */}
      {isFullscreen && zenMode && (
        <button
          type="button"
          data-testid="exit-zen-btn"
          onClick={exitFullscreen}
          className="fixed top-3 right-3 z-[150] min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-lg text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Minimize2 className="w-4 h-4" />
          <span>Exit Zen</span>
        </button>
      )}

      {/* Inline Headerless Floating Corner Title & Controls */}
      {!isFullscreen && !payload.inlineZen && hasCustomTitle && (
        <InlineFloatingTitle title={payload.title} />
      )}
      {!isFullscreen && !payload.inlineZen && (
        <InlineFloatingControls
          accent="emerald"
          onZen={() => commit({ ...payload, inlineZen: true }, false)}
          onEditFullscreen={openFullscreenEdit}
          editTitle="Edit network diagram in full screen"
        />
      )}

      {/* Fullscreen Top Toolbar (inline header removed in UI-2) */}
      {!zenMode && isFullscreen && (
      <div className="px-2.5 sm:px-3 py-1.5 sm:py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 flex items-center justify-between gap-2 flex-wrap shrink-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Shield className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          {isFullscreen ? (
            <>
              <input
                type="text"
                data-testid="block-title-input"
                readOnly={effectiveReadOnly}
                value={isDefaultNetworkTitle(payload.title) ? '' : payload.title}
                onChange={(e) => commit({ ...payload, title: e.target.value }, false)}
                placeholder="Network diagram title…"
                className="bg-transparent outline-none text-xs font-semibold text-slate-900 dark:text-slate-100 w-44 sm:w-60 truncate border-b border-transparent focus:border-slate-300 dark:focus:border-slate-600"
              />
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">·</span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap hidden sm:inline">
                {payload.devices.length} devices · {payload.links.length} links · {totalRules} rules
              </span>
              {toast && (
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                  · {toast}
                </span>
              )}
            </>
          ) : hasCustomTitle ? (
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate min-w-0 flex-1">
              {payload.title}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap relative">
          {!isFullscreen ? (
            <>
              <button
                type="button"
                data-testid="block-zen-btn"
                onClick={() => commit({ ...payload, inlineZen: true }, false)}
                title="Zen view (hide card frame inline)"
                aria-label="Zen view"
                className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors"
              >
                <Eye className="w-4 h-4" />
              </button>
              <button
                type="button"
                data-testid="block-edit-fullscreen-btn"
                onClick={openFullscreenEdit}
                title="Edit network diagram in full screen"
                aria-label="Edit in full screen"
                className="min-w-[44px] min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <>
              {/* Templates */}
              {!effectiveReadOnly && (
                <>
                  <button
                    ref={templatesBtnRef}
                    type="button"
                    onClick={() => {
                      setTemplatesOpen((v) => !v);
                      setExportOpen(false);
                    }}
                    className="h-7 px-2 rounded-lg text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                  >
                    <LayoutTemplate className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">Templates</span>
                  </button>
                  <FloatingPortalMenu
                    open={templatesOpen}
                    onClose={() => setTemplatesOpen(false)}
                    anchorRef={templatesBtnRef}
                    align="right"
                    width={288}
                    mobileSheet
                    title="Network Templates"
                    className="p-2 flex flex-col gap-1"
                  >
                    {NETWORK_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          const next = tpl.create();
                          commit(next, true);
                          setSelectedDeviceId(next.devices[0]?.id ?? null);
                          setSelectedLinkId(null);
                          setTraceResult(null);
                          setTemplatesOpen(false);
                          window.requestAnimationFrame(() => fitView(next));
                          showToast(`Loaded: ${tpl.name}`);
                        }}
                        className="text-left px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[44px]"
                      >
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {tpl.name}
                        </div>
                        <div className="text-[10.5px] text-slate-500">{tpl.description}</div>
                      </button>
                    ))}
                  </FloatingPortalMenu>
                </>
              )}

              {/* Simulate Packet Button */}
              <button
                type="button"
                onClick={() => setSimOpen((v) => !v)}
                className={`h-7 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                  simOpen
                    ? 'bg-emerald-600 text-white'
                    : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300/60 dark:border-emerald-700/60 hover:bg-emerald-100'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Simulate Packet</span>
              </button>

              {/* CIDR Subnet Calculator Toggle */}
              <button
                type="button"
                onClick={() => setCalcOpen((v) => !v)}
                title="IPv4 CIDR Subnet Calculator"
                className={`h-7 px-2 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 ${
                  calcOpen
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">CIDR</span>
              </button>

              {/* Undo / Redo */}
              {!effectiveReadOnly && (
                <div className="inline-flex items-center gap-0.5 border-l border-slate-200 dark:border-slate-800 pl-1">
                  <button
                    type="button"
                    disabled={historyPast.length === 0}
                    onClick={handleUndo}
                    className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 disabled:opacity-30 flex items-center justify-center"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={historyFuture.length === 0}
                    onClick={handleRedo}
                    className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 disabled:opacity-30 flex items-center justify-center"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Zoom Controls */}
              <div className="inline-flex items-center gap-0.5 border-l border-slate-200 dark:border-slate-800 pl-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.12).toFixed(2))))}
                  className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 flex items-center justify-center"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 w-9 text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.12).toFixed(2))))}
                  className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 flex items-center justify-center"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Fit topology to view"
                  onClick={() => fitView(payload)}
                  className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 flex items-center justify-center"
                >
                  <ScanSearch className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Export Menu */}
              <div className="relative border-l border-slate-200 dark:border-slate-800 pl-1">
                <button
                  ref={exportBtnRef}
                  type="button"
                  onClick={() => {
                    setExportOpen((v) => !v);
                    setTemplatesOpen(false);
                  }}
                  className="h-7 px-2 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Export</span>
                </button>
                <FloatingPortalMenu
                  open={exportOpen}
                  onClose={() => setExportOpen(false)}
                  anchorRef={exportBtnRef}
                  align="right"
                  width={236}
                  mobileSheet
                  title="Export Network Diagram"
                  className="p-1.5 flex flex-col gap-0.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={async () => {
                      const svg = buildNetworkSvgString(payload);
                      const ok = await downloadPngFromSvg(svg, 'network-topology');
                      setExportOpen(false);
                      showToast(ok ? 'PNG downloaded' : 'PNG failed');
                    }}
                    className="px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 min-h-[44px]"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Export PNG Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      printSvgAsPdf(buildNetworkSvgString(payload), payload.title);
                      setExportOpen(false);
                    }}
                    className="px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 min-h-[44px]"
                  >
                    <FileText className="w-3.5 h-3.5 text-rose-600" />
                    <span>Print / Save as PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadSvgFile(buildNetworkSvgString(payload), 'network-topology');
                      setExportOpen(false);
                      showToast('SVG downloaded');
                    }}
                    className="px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 min-h-[44px]"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-600" />
                    <span>Download SVG</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(serializeNetworkToMarkdown(payload));
                        showToast('Runbook copied');
                      } catch {
                        // ignore
                      }
                      setExportOpen(false);
                    }}
                    className="px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 min-h-[44px]"
                  >
                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                    <span>Copy Runbook Tables</span>
                  </button>
                  {onInsertRunbookBlocks && (
                    <button
                      type="button"
                      onClick={() => {
                        onInsertRunbookBlocks(serializeNetworkToMarkdown(payload));
                        setExportOpen(false);
                        showToast('Runbook inserted below');
                      }}
                      className="mt-1 pt-1.5 border-t border-slate-100 dark:border-slate-800 px-2.5 py-2 rounded-lg text-left hover:bg-emerald-50 dark:hover:bg-emerald-950/50 flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-medium min-h-[44px]"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Insert Spec Tables in Note</span>
                    </button>
                  )}
                </FloatingPortalMenu>
              </div>

              <button
                type="button"
                onClick={openFullscreenZen}
                title="Zen view (read-only)"
                aria-label="Zen view"
                className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 flex items-center justify-center"
              >
                <Eye className="w-3.5 h-3.5" />
              </button>

              {effectiveReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setLocalUnlock(true);
                    onRequestUnlockEdit?.();
                  }}
                  className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  <Unlock className="w-3 h-3" />
                  <span>Edit</span>
                </button>
              )}

              <button
                type="button"
                onClick={exitFullscreen}
                title="Exit Full Screen"
                className="h-7 px-2.5 rounded-lg border border-emerald-500/50 bg-emerald-600 text-white hover:bg-emerald-700 text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="sm:hidden">Done</span>
                <span className="hidden sm:inline">Done / Exit Full Screen</span>
              </button>
            </>
          )}
        </div>
      </div>
      )}

      {/* Packet Tracer Device & Cable Palette (when fullscreen & unlocked) */}
      {isFullscreen && !zenMode && !effectiveReadOnly && (
        <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center gap-1.5 flex-wrap shrink-0">
          <span className="text-[10.5px] font-semibold text-slate-500 mr-0.5">Add:</span>
          {DEVICE_CATALOG.map((dev) => (
            <button
              key={dev.type}
              type="button"
              onClick={() => addDevice(dev.type)}
              title={`Add ${dev.label}`}
              className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
            >
              {renderDeviceIcon(dev.type, dev.color, 'w-3 h-3')}
              <span>{dev.short}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={addZone}
            className="h-6 px-2 rounded-md border border-dashed border-sky-400 text-[11px] font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 inline-flex items-center gap-1"
          >
            <Square className="w-3 h-3" />
            <span>+ Zone</span>
          </button>

          <div className="inline-flex items-center gap-1 border-l border-slate-200 dark:border-slate-800 pl-2 ml-auto">
            <select
              aria-label="Cable type"
              value={activeCableType}
              onChange={(e) => setActiveCableType(e.target.value as CableType)}
              className="h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
            >
              {CABLE_CATALOG.map((c) => (
                <option key={c.type} value={c.type}>
                  {c.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setConnectCableMode((v) => !v);
                setConnectFromDeviceId(null);
              }}
              className={`h-6 px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 ${
                connectCableMode
                  ? 'bg-amber-500 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
              }`}
            >
              <Cable className="w-3 h-3" />
              <span>{connectCableMode ? (connectFromDeviceId ? 'Click Dest…' : 'Click Src…') : 'Connect Cable'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Optional CIDR Subnet Calculator Strip */}
      {isFullscreen && !zenMode && calcOpen && (
        <div className="px-3 py-2 border-b border-sky-200 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30 flex items-center gap-3 flex-wrap text-xs shrink-0">
          <div className="flex items-center gap-1.5">
            <Calculator className="w-3.5 h-3.5 text-sky-600" />
            <span className="font-semibold text-sky-900 dark:text-sky-200">CIDR Calc:</span>
            <input
              type="text"
              value={calcInput}
              onChange={(e) => setCalcInput(e.target.value)}
              placeholder="10.10.10.0/24"
              className="h-6 w-32 px-2 rounded border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 font-mono text-xs outline-none"
            />
          </div>
          {cidrInfo.valid ? (
            <div className="flex items-center gap-3 flex-wrap font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-200">
              <span>Net: <strong>{cidrInfo.network}</strong></span>
              <span>Mask: <strong>{cidrInfo.netmask}</strong></span>
              <span>Range: <strong>{cidrInfo.firstUsable} – {cidrInfo.lastUsable}</strong></span>
              <span>Bcast: <strong>{cidrInfo.broadcast}</strong></span>
              <span>Hosts: <strong>{cidrInfo.usableCount}</strong></span>
            </div>
          ) : (
            <span className="text-[11px] text-rose-600">Enter valid IPv4/prefix (e.g. 192.168.10.0/24)</span>
          )}
          <button type="button" onClick={() => setCalcOpen(false)} className="ml-auto text-slate-400 hover:text-slate-700">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Interactive Packet / Firewall Path Simulator Strip */}
      {isFullscreen && !zenMode && simOpen && (
        <div className="px-3 py-2 border-b border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 flex flex-col gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-emerald-800 dark:text-emerald-200 inline-flex items-center gap-1">
              <Activity className="w-3.5 h-3.5" />
              Packet & Firewall Path Simulator:
            </span>
            <select
              aria-label="Source device"
              value={simSrcId}
              onChange={(e) => setSimSrcId(e.target.value)}
              className="h-6 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              {payload.devices.map((d) => (
                <option key={d.id} value={d.id}>
                  Src: {d.name} ({d.mgmtIp || d.zone})
                </option>
              ))}
            </select>
            <span>→</span>
            <select
              aria-label="Destination device"
              value={simDstId}
              onChange={(e) => setSimDstId(e.target.value)}
              className="h-6 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              {payload.devices.map((d) => (
                <option key={d.id} value={d.id}>
                  Dst: {d.name} ({d.mgmtIp || d.zone})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={simPort}
              onChange={(e) => setSimPort(e.target.value)}
              placeholder="HTTPS/443, SSH/22, ICMP..."
              className="h-6 w-28 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => setTraceResult(simulatePacketTrace(payload, simSrcId, simDstId, simPort))}
              className="h-6 px-3 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1"
            >
              <Play className="w-3 h-3" />
              <span>Run Trace</span>
            </button>
            {traceResult && (
              <button
                type="button"
                onClick={() => setTraceResult(null)}
                className="h-6 px-2 rounded bg-white dark:bg-slate-900 border border-slate-200 text-slate-600"
              >
                Clear
              </button>
            )}
          </div>

          {traceResult && (
            <div
              className={`px-2.5 py-2 rounded-lg border text-[11px] flex flex-col gap-1 ${
                traceResult.reachable
                  ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-100'
                  : 'border-rose-300 bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-100'
              }`}
            >
              <div className="font-semibold flex items-center gap-1.5">
                {traceResult.reachable ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                )}
                <span>{traceResult.summary}</span>
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] opacity-90">
                {traceResult.hops.map((h, i) => (
                  <span key={i}>
                    {i + 1}. <strong>{h.deviceName}</strong> ({h.detail})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Topology Canvas (locked static preview in note mode via CanvasPreviewLock) */}
      <CanvasPreviewLock
        locked={!isFullscreen}
        label="Network diagram"
        onOpenFullscreen={() => {
          if (readOnly) {
            setLocalUnlock(true);
            onRequestUnlockEdit?.();
          }
          setIsFullscreen(true);
        }}
        className="w-full"
      >
      <div
        ref={viewportRef}
        onPointerDown={isFullscreen ? handleViewportPointerDown : undefined}
        onWheel={isFullscreen ? handleWheel : undefined}
        style={{
          touchAction: !isFullscreen ? 'pan-y' : 'none',
          height: !isFullscreen ? `${inlinePreviewFit.heightPx}px` : undefined,
          backgroundImage:
            'radial-gradient(circle, rgba(148, 163, 184, 0.35) 1px, transparent 1px)',
          backgroundSize: `${Math.max(12, Math.round(20 * (isFullscreen ? zoom : inlinePreviewFit.scale)))}px ${Math.max(12, Math.round(20 * (isFullscreen ? zoom : inlinePreviewFit.scale)))}px`,
          backgroundPosition: `${isFullscreen ? pan.x : inlinePreviewFit.offsetX}px ${isFullscreen ? pan.y : inlinePreviewFit.offsetY}px`,
        }}
        className={`relative overflow-hidden select-none ${
          !isFullscreen ? 'touch-pan-y cursor-default' : 'touch-none'
        } ${
          !isFullscreen
            ? ''
            : connectCableMode
              ? 'cursor-crosshair'
              : isPanning
                ? 'cursor-grabbing'
                : 'cursor-grab'
        } ${isFullscreen ? 'flex-1' : 'w-full'}`}
      >
        <div
          style={{
            transform: isFullscreen
              ? `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`
              : `translate3d(${inlinePreviewFit.offsetX}px, ${inlinePreviewFit.offsetY}px, 0) scale(${inlinePreviewFit.scale})`,
            transformOrigin: '0 0',
          }}
          className="absolute inset-0 will-change-transform"
        >
          {/* Security Zones Overlay */}
          {payload.showZones &&
            payload.zones.map((z) => {
              const isSel = selectedZoneId === z.id;
              return (
                <div
                  key={z.id}
                  onPointerDown={(e) => handleZonePointerDown(e, z, false)}
                  style={{
                    left: `${z.x}px`,
                    top: `${z.y}px`,
                    width: `${z.w}px`,
                    height: `${z.h}px`,
                    borderColor: z.color,
                    backgroundColor: `${z.color}12`,
                  }}
                  className={`absolute rounded-2xl border-2 border-dashed p-2 transition-shadow ${
                    isSel ? 'ring-2 ring-sky-400' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-[10.5px] font-bold" style={{ color: z.color }}>
                    <span>{z.name}</span>
                    <span className="font-mono tabular-nums opacity-85">{z.cidr}</span>
                  </div>
                  {!effectiveReadOnly && (
                    <div
                      onPointerDown={(e) => handleZonePointerDown(e, z, true)}
                      title="Drag to resize zone"
                      className="absolute bottom-1 right-1 w-3.5 h-3.5 rounded-sm bg-white/80 dark:bg-slate-800/80 border border-slate-400 cursor-nwse-resize"
                    />
                  )}
                </div>
              );
            })}

          {/* SVG Cables & Animated Trace Layer */}
          <svg
            overflow="visible"
            className="absolute top-0 left-0 w-px h-px overflow-visible pointer-events-none"
          >
            {payload.links.map((lnk) => {
              const a = deviceMap.get(lnk.fromDeviceId);
              const b = deviceMap.get(lnk.toDeviceId);
              if (!a || !b) return null;
              const x1 = a.x + 62;
              const y1 = a.y + 38;
              const x2 = b.x + 62;
              const y2 = b.y + 38;
              const meta = CABLE_CATALOG.find((c) => c.type === lnk.cableType) ?? CABLE_CATALOG[0];
              const isTraced = traceResult?.pathLinkIds.includes(lnk.id);
              const stroke =
                isTraced
                  ? traceResult?.reachable
                    ? '#10b981'
                    : '#ef4444'
                  : lnk.status === 'down'
                    ? '#ef4444'
                    : meta.color;
              const isSelected = selectedLinkId === lnk.id;

              // Link status port dots near 18% and 82%
              const dot1x = x1 + (x2 - x1) * 0.22;
              const dot1y = y1 + (y2 - y1) * 0.22;
              const dot2x = x1 + (x2 - x1) * 0.78;
              const dot2y = y1 + (y2 - y1) * 0.78;

              return (
                <g key={lnk.id}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={stroke}
                    strokeWidth={isSelected || isTraced ? 4 : lnk.cableType === 'vpn' ? 3.5 : 2.4}
                    strokeDasharray={
                      lnk.status === 'down'
                        ? '5 5'
                        : meta.dashed
                          ? '7 4'
                          : undefined
                    }
                    strokeOpacity={lnk.status === 'down' ? 0.55 : 0.9}
                  />
                  {/* Live Port Link Up/Down Dots */}
                  <circle cx={dot1x} cy={dot1y} r="4" fill={lnk.status === 'up' ? '#22c55e' : '#ef4444'} />
                  <circle cx={dot2x} cy={dot2y} r="4" fill={lnk.status === 'up' ? '#22c55e' : '#ef4444'} />
                </g>
              );
            })}
          </svg>

          {/* Clickable Link Port/Speed Labels */}
          {payload.links.map((lnk) => {
            const a = deviceMap.get(lnk.fromDeviceId);
            const b = deviceMap.get(lnk.toDeviceId);
            if (!a || !b) return null;
            const mx = Math.round((a.x + b.x) / 2 + 62);
            const my = Math.round((a.y + b.y) / 2 + 38);
            const isSel = selectedLinkId === lnk.id;
            return (
              <button
                key={`${lnk.id}-lbl`}
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  setSelectedLinkId(lnk.id);
                  setSelectedDeviceId(null);
                  setSelectedZoneId(null);
                }}
                style={{ left: `${mx}px`, top: `${my}px`, transform: 'translate(-50%, -50%)' }}
                className={`absolute z-10 px-1.5 py-0.5 rounded border text-[9.5px] font-mono tabular-nums whitespace-nowrap shadow-2xs transition-transform ${
                  isSel
                    ? 'border-sky-500 bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-200 scale-105'
                    : lnk.status === 'down'
                      ? 'border-rose-400 bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-200'
                      : 'border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-slate-600 dark:text-slate-300'
                }`}
              >
                {payload.showPortLabels ? `${lnk.fromPort}↔${lnk.toPort}` : lnk.speed}
                {lnk.vlanTag ? ` · ${lnk.vlanTag}` : ''}
              </button>
            );
          })}

          {/* Devices Layer */}
          {payload.devices.map((dev) => {
            const meta = DEVICE_CATALOG.find((c) => c.type === dev.type) ?? DEVICE_CATALOG[0];
            const isSelected = selectedDeviceId === dev.id;
            const isConnectSrc = connectFromDeviceId === dev.id;
            const isTraced = traceResult?.pathDeviceIds.includes(dev.id);
            const traceHop = traceResult?.hops.find((h) => h.deviceId === dev.id);

            return (
              <div
                key={dev.id}
                onPointerDown={(e) => handleDevicePointerDown(e, dev)}
                style={{
                  left: `${dev.x}px`,
                  top: `${dev.y}px`,
                  borderColor:
                    traceHop?.status === 'blocked'
                      ? '#ef4444'
                      : isTraced
                        ? '#10b981'
                        : isConnectSrc
                          ? '#f59e0b'
                          : isSelected
                            ? meta.color
                            : `${meta.color}65`,
                }}
                className={`absolute w-[124px] rounded-xl border-2 bg-white dark:bg-slate-900 p-2 shadow-xs cursor-pointer transition-shadow flex flex-col items-center text-center gap-0.5 ${
                  isSelected ? 'ring-2 ring-offset-2 ring-emerald-500/40 dark:ring-offset-slate-950 z-20' : 'hover:shadow-md z-10'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span
                    style={{ color: meta.color }}
                    className="text-[9.5px] font-bold tracking-wide"
                  >
                    {meta.short}
                  </span>
                  <span className="text-[9px] text-slate-400 font-medium truncate max-w-[64px]">
                    {dev.zone}
                  </span>
                </div>
                <div className="my-0.5">{renderDeviceIcon(dev.type, meta.color, 'w-5 h-5')}</div>
                <div className="text-[11px] font-bold text-slate-900 dark:text-slate-100 truncate w-full">
                  {dev.name}
                </div>
                {payload.showIpLabels && (
                  <div className="text-[9.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate w-full">
                    {dev.mgmtIp || dev.interfaces[0]?.ip || dev.model}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      </CanvasPreviewLock>
      {!isFullscreen && payload.inlineZen && (
        <button
          type="button"
          data-testid="exit-zen-btn"
          onClick={(e) => {
            e.stopPropagation();
            commit({ ...payload, inlineZen: false }, false);
          }}
          aria-label="Show block card"
          title="Exit Zen view"
          className="absolute top-0 right-0 z-20 min-w-[44px] min-h-[44px] flex items-start justify-end p-1.5 bg-transparent opacity-25 hover:opacity-100 focus-visible:opacity-100 transition-opacity"
        >
          <span className="w-6 h-6 rounded-full bg-slate-900/70 dark:bg-slate-100/80 text-white dark:text-slate-900 flex items-center justify-center shadow-sm">
            <EyeOff className="w-3 h-3" />
          </span>
        </button>
      )}

      {/* Engineering Inspector Pane (Device / Link / Zone) — fullscreen edit mode only */}
      {isFullscreen && !zenMode && selectedLink && (
        <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 flex items-center gap-2 flex-wrap text-xs shrink-0">
          <span className="font-semibold text-slate-800 dark:text-slate-100">Link Config:</span>
          <input
            type="text"
            readOnly={effectiveReadOnly}
            value={selectedLink.fromPort}
            onChange={(e) =>
              commit({
                ...payload,
                links: payload.links.map((l) => (l.id === selectedLink.id ? { ...l, fromPort: e.target.value } : l)),
              }, false)
            }
            placeholder="From Port"
            className="h-6 w-20 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
          />
          <span>↔</span>
          <input
            type="text"
            readOnly={effectiveReadOnly}
            value={selectedLink.toPort}
            onChange={(e) =>
              commit({
                ...payload,
                links: payload.links.map((l) => (l.id === selectedLink.id ? { ...l, toPort: e.target.value } : l)),
              }, false)
            }
            placeholder="To Port"
            className="h-6 w-20 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
          />
          <input
            type="text"
            readOnly={effectiveReadOnly}
            value={selectedLink.vlanTag || ''}
            onChange={(e) =>
              commit({
                ...payload,
                links: payload.links.map((l) => (l.id === selectedLink.id ? { ...l, vlanTag: e.target.value } : l)),
              }, false)
            }
            placeholder="VLAN / Trunk tag"
            className="h-6 w-28 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
          />
          <input
            type="text"
            readOnly={effectiveReadOnly}
            value={selectedLink.speed}
            onChange={(e) =>
              commit({
                ...payload,
                links: payload.links.map((l) => (l.id === selectedLink.id ? { ...l, speed: e.target.value } : l)),
              }, false)
            }
            placeholder="Speed"
            className="h-6 w-20 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
          />
          {!effectiveReadOnly && (
            <>
              <button
                type="button"
                onClick={() =>
                  commit({
                    ...payload,
                    links: payload.links.map((l) =>
                      l.id === selectedLink.id
                        ? { ...l, status: l.status === 'up' ? 'down' : 'up' }
                        : l
                    ),
                  }, true)
                }
                className={`h-6 px-2 rounded font-semibold ${
                  selectedLink.status === 'up'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-rose-600 text-white'
                }`}
              >
                Link: {selectedLink.status.toUpperCase()}
              </button>
              <button
                type="button"
                onClick={() => {
                  commit(
                    { ...payload, links: payload.links.filter((l) => l.id !== selectedLink.id) },
                    true
                  );
                  setSelectedLinkId(null);
                }}
                className="h-6 px-2 rounded bg-rose-50 text-rose-600 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete</span>
              </button>
            </>
          )}
        </div>
      )}

      {isFullscreen && !zenMode && selectedZone && (
        <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 flex items-center gap-2 flex-wrap text-xs shrink-0">
          <span className="font-semibold">Zone:</span>
          <input
            type="text"
            readOnly={effectiveReadOnly}
            value={selectedZone.name}
            onChange={(e) =>
              commit({
                ...payload,
                zones: payload.zones.map((z) => (z.id === selectedZone.id ? { ...z, name: e.target.value } : z)),
              }, false)
            }
            className="h-6 w-32 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />
          <input
            type="text"
            readOnly={effectiveReadOnly}
            value={selectedZone.cidr}
            onChange={(e) =>
              commit({
                ...payload,
                zones: payload.zones.map((z) => (z.id === selectedZone.id ? { ...z, cidr: e.target.value } : z)),
              }, false)
            }
            placeholder="CIDR"
            className="h-6 w-28 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
          />
          {!effectiveReadOnly && (
            <>
              <CustomColorCodeButton
                value={selectedZone.color}
                label="Zone Color"
                onChange={(hex) =>
                  commit({
                    ...payload,
                    zones: payload.zones.map((z) => (z.id === selectedZone.id ? { ...z, color: hex } : z)),
                  }, true)
                }
                renderTrigger={({ toggle }) => (
                  <button
                    type="button"
                    onClick={toggle}
                    title="Pick or enter zone color code"
                    className="h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 inline-flex items-center gap-1 cursor-pointer hover:border-slate-300"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-sm border border-slate-300 dark:border-slate-600"
                      style={{ backgroundColor: selectedZone.color }}
                    />
                    <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300">#</span>
                  </button>
                )}
              />
              <button
                type="button"
                onClick={() => {
                  commit(
                    { ...payload, zones: payload.zones.filter((z) => z.id !== selectedZone.id) },
                    true
                  );
                  setSelectedZoneId(null);
                }}
                className="h-6 px-2 rounded bg-rose-50 text-rose-600 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>Remove Zone</span>
              </button>
            </>
          )}
        </div>
      )}

      {isFullscreen && !zenMode && selectedDevice && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/75 flex flex-col shrink-0">
          {/* Inspector Header + Subtabs */}
          <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              {renderDeviceIcon(
                selectedDevice.type,
                DEVICE_CATALOG.find((c) => c.type === selectedDevice.type)?.color || '#059669',
                'w-4 h-4'
              )}
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {selectedDevice.name}
              </span>
              <div className="inline-flex p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800">
                {(
                  [
                    { id: 'overview', label: 'IP & Notes' },
                    { id: 'ports', label: `Ports (${selectedDevice.interfaces.length})` },
                    { id: 'firewall', label: `Firewall ACL (${selectedDevice.firewallRules.length})` },
                    { id: 'vlans', label: 'VLANs & Wi-Fi' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setInspectorTab(t.id)}
                    className={`h-6 px-2 rounded-md text-[11px] font-medium whitespace-nowrap ${
                      inspectorTab === t.id
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {!effectiveReadOnly && (
              <button
                type="button"
                onClick={() => {
                  commit(
                    {
                      ...payload,
                      devices: payload.devices.filter((d) => d.id !== selectedDevice.id),
                      links: payload.links.filter(
                        (l) => l.fromDeviceId !== selectedDevice.id && l.toDeviceId !== selectedDevice.id
                      ),
                    },
                    true
                  );
                  setSelectedDeviceId(null);
                }}
                className="h-6 px-2 rounded text-[11px] font-medium text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete Device</span>
              </button>
            )}
          </div>

          {/* Tab Body */}
          <div className="p-3 max-h-56 overflow-y-auto text-xs">
            {inspectorTab === 'overview' && (
              <div className="grid sm:grid-cols-5 gap-2">
                <label className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-semibold text-slate-500">Hostname</span>
                  <input
                    type="text"
                    readOnly={effectiveReadOnly}
                    value={selectedDevice.name}
                    onChange={(e) =>
                      updateDevice(selectedDevice.id, (d) => ({ ...d, name: e.target.value }), false)
                    }
                    className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-semibold text-slate-500">Hardware / Model</span>
                  <input
                    type="text"
                    readOnly={effectiveReadOnly}
                    value={selectedDevice.model}
                    onChange={(e) =>
                      updateDevice(selectedDevice.id, (d) => ({ ...d, model: e.target.value }), false)
                    }
                    className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-semibold text-slate-500">Mgmt IP / CIDR</span>
                  <input
                    type="text"
                    readOnly={effectiveReadOnly}
                    value={selectedDevice.mgmtIp}
                    onChange={(e) =>
                      updateDevice(selectedDevice.id, (d) => ({ ...d, mgmtIp: e.target.value }), false)
                    }
                    className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-semibold text-slate-500">Gateway</span>
                  <input
                    type="text"
                    readOnly={effectiveReadOnly}
                    value={selectedDevice.gateway}
                    onChange={(e) =>
                      updateDevice(selectedDevice.id, (d) => ({ ...d, gateway: e.target.value }), false)
                    }
                    className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-semibold text-slate-500">Zone</span>
                  <input
                    type="text"
                    readOnly={effectiveReadOnly}
                    value={selectedDevice.zone}
                    onChange={(e) =>
                      updateDevice(selectedDevice.id, (d) => ({ ...d, zone: e.target.value }), false)
                    }
                    className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </label>
                <label className="sm:col-span-5 flex flex-col gap-0.5">
                  <span className="text-[10px] font-semibold text-slate-500">Engineering Config Notes / Change Log</span>
                  <input
                    type="text"
                    readOnly={effectiveReadOnly}
                    value={selectedDevice.notes}
                    onChange={(e) =>
                      updateDevice(selectedDevice.id, (d) => ({ ...d, notes: e.target.value }), false)
                    }
                    placeholder="Firmware version, NAT VIP details, rack unit, console login hints…"
                    className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </label>
              </div>
            )}

            {inspectorTab === 'ports' && (
              <div className="flex flex-col gap-1.5">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-1 pr-2">Port</th>
                        <th className="py-1 pr-2">IP Address</th>
                        <th className="py-1 pr-2">CIDR</th>
                        <th className="py-1 pr-2">Mode</th>
                        <th className="py-1 pr-2">VLAN / Allowed</th>
                        <th className="py-1 pr-2">Status</th>
                        {!effectiveReadOnly && <th className="py-1" />}
                      </tr>
                    </thead>
                    <tbody>
                      {selectedDevice.interfaces.map((iface) => (
                        <tr key={iface.id} className="border-b border-slate-100 dark:border-slate-800/60">
                          <td className="py-1 pr-2">
                            <input
                              type="text"
                              readOnly={effectiveReadOnly}
                              value={iface.name}
                              onChange={(e) =>
                                updateDevice(
                                  selectedDevice.id,
                                  (d) => ({
                                    ...d,
                                    interfaces: d.interfaces.map((i) =>
                                      i.id === iface.id ? { ...i, name: e.target.value } : i
                                    ),
                                  }),
                                  false
                                )
                              }
                              className="w-20 h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                            />
                          </td>
                          <td className="py-1 pr-2">
                            <input
                              type="text"
                              readOnly={effectiveReadOnly}
                              value={iface.ip}
                              onChange={(e) =>
                                updateDevice(
                                  selectedDevice.id,
                                  (d) => ({
                                    ...d,
                                    interfaces: d.interfaces.map((i) =>
                                      i.id === iface.id ? { ...i, ip: e.target.value } : i
                                    ),
                                  }),
                                  false
                                )
                              }
                              className="w-28 h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                            />
                          </td>
                          <td className="py-1 pr-2">
                            <input
                              type="number"
                              min={0}
                              max={32}
                              readOnly={effectiveReadOnly}
                              value={iface.cidr}
                              onChange={(e) =>
                                updateDevice(
                                  selectedDevice.id,
                                  (d) => ({
                                    ...d,
                                    interfaces: d.interfaces.map((i) =>
                                      i.id === iface.id ? { ...i, cidr: Number(e.target.value) || 24 } : i
                                    ),
                                  }),
                                  false
                                )
                              }
                              className="w-12 h-6 px-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                            />
                          </td>
                          <td className="py-1 pr-2">
                            <select
                              disabled={effectiveReadOnly}
                              value={iface.mode}
                              onChange={(e) =>
                                updateDevice(
                                  selectedDevice.id,
                                  (d) => ({
                                    ...d,
                                    interfaces: d.interfaces.map((i) =>
                                      i.id === iface.id
                                        ? { ...i, mode: e.target.value as NetworkInterface['mode'] }
                                        : i
                                    ),
                                  }),
                                  true
                                )
                              }
                              className="h-6 px-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                            >
                              <option value="routed">Routed</option>
                              <option value="access">Access</option>
                              <option value="trunk">Trunk</option>
                            </select>
                          </td>
                          <td className="py-1 pr-2">
                            <input
                              type="text"
                              readOnly={effectiveReadOnly}
                              value={iface.mode === 'trunk' ? iface.allowedVlans || '' : String(iface.vlanId || '')}
                              onChange={(e) =>
                                updateDevice(
                                  selectedDevice.id,
                                  (d) => ({
                                    ...d,
                                    interfaces: d.interfaces.map((i) =>
                                      i.id === iface.id
                                        ? iface.mode === 'trunk'
                                          ? { ...i, allowedVlans: e.target.value }
                                          : { ...i, vlanId: Number(e.target.value) || undefined }
                                        : i
                                    ),
                                  }),
                                  false
                                )
                              }
                              placeholder={iface.mode === 'trunk' ? '10,20,30' : '10'}
                              className="w-24 h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                            />
                          </td>
                          <td className="py-1 pr-2">
                            <button
                              type="button"
                              disabled={effectiveReadOnly}
                              onClick={() =>
                                updateDevice(
                                  selectedDevice.id,
                                  (d) => ({
                                    ...d,
                                    interfaces: d.interfaces.map((i) =>
                                      i.id === iface.id
                                        ? { ...i, status: i.status === 'up' ? 'down' : 'up' }
                                        : i
                                    ),
                                  }),
                                  true
                                )
                              }
                              className={`h-5 px-2 rounded text-[10px] font-bold ${
                                iface.status === 'up'
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                  : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                              }`}
                            >
                              {iface.status.toUpperCase()}
                            </button>
                          </td>
                          {!effectiveReadOnly && (
                            <td className="py-1">
                              <button
                                type="button"
                                onClick={() =>
                                  updateDevice(
                                    selectedDevice.id,
                                    (d) => ({
                                      ...d,
                                      interfaces: d.interfaces.filter((i) => i.id !== iface.id),
                                    }),
                                    true
                                  )
                                }
                                className="text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!effectiveReadOnly && (
                  <button
                    type="button"
                    onClick={() =>
                      updateDevice(
                        selectedDevice.id,
                        (d) => ({
                          ...d,
                          interfaces: [
                            ...d.interfaces,
                            {
                              id: makeNetId('if'),
                              name: `port${d.interfaces.length + 1}`,
                              ip: '',
                              cidr: 24,
                              mode: 'routed',
                              status: 'up',
                            },
                          ],
                        }),
                        true
                      )
                    }
                    className="self-start h-6 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-medium inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Interface</span>
                  </button>
                )}
              </div>
            )}

            {inspectorTab === 'firewall' && (
              <div className="flex flex-col gap-1.5">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-1 pr-2">#</th>
                        <th className="py-1 pr-2">Rule Name</th>
                        <th className="py-1 pr-2">Zone Flow</th>
                        <th className="py-1 pr-2">Action</th>
                        <th className="py-1 pr-2">Source</th>
                        <th className="py-1 pr-2">Destination</th>
                        <th className="py-1 pr-2">Service/Port</th>
                        <th className="py-1 pr-2">NAT</th>
                        {!effectiveReadOnly && <th className="py-1" />}
                      </tr>
                    </thead>
                    <tbody>
                      {selectedDevice.firewallRules.map((r) => (
                        <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800/60">
                          <td className="py-1 pr-2 font-mono tabular-nums">
                            <input
                              type="checkbox"
                              disabled={effectiveReadOnly}
                              checked={r.enabled}
                              onChange={(e) =>
                                updateDevice(
                                  selectedDevice.id,
                                  (d) => ({
                                    ...d,
                                    firewallRules: d.firewallRules.map((fr) =>
                                      fr.id === r.id ? { ...fr, enabled: e.target.checked } : fr
                                    ),
                                  }),
                                  true
                                )
                              }
                              className="mr-1 accent-emerald-600"
                            />
                            {r.order}
                          </td>
                          <td className="py-1 pr-2">
                            <input
                              type="text"
                              readOnly={effectiveReadOnly}
                              value={r.name}
                              onChange={(e) =>
                                updateDevice(
                                  selectedDevice.id,
                                  (d) => ({
                                    ...d,
                                    firewallRules: d.firewallRules.map((fr) =>
                                      fr.id === r.id ? { ...fr, name: e.target.value } : fr
                                    ),
                                  }),
                                  false
                                )
                              }
                              className="w-28 h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </td>
                          <td className="py-1 pr-2">
                            <input
                              type="text"
                              readOnly={effectiveReadOnly}
                              value={r.direction}
                              onChange={(e) =>
                                updateDevice(
                                  selectedDevice.id,
                                  (d) => ({
                                    ...d,
                                    firewallRules: d.firewallRules.map((fr) =>
                                      fr.id === r.id ? { ...fr, direction: e.target.value } : fr
                                    ),
                                  }),
                                  false
                                )
                              }
                              className="w-24 h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </td>
                          <td className="py-1 pr-2">
                            <select
                              disabled={effectiveReadOnly}
                              value={r.action}
                              onChange={(e) =>
                                updateDevice(
                                  selectedDevice.id,
                                  (d) => ({
                                    ...d,
                                    firewallRules: d.firewallRules.map((fr) =>
                                      fr.id === r.id
                                        ? { ...fr, action: e.target.value as FirewallRule['action'] }
                                        : fr
                                    ),
                                  }),
                                  true
                                )
                              }
                              className={`h-6 px-1 rounded border font-bold ${
                                r.action === 'ALLOW'
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                  : 'border-rose-300 bg-rose-50 text-rose-700'
                              }`}
                            >
                              <option value="ALLOW">ALLOW</option>
                              <option value="DENY">DENY</option>
                              <option value="DROP">DROP</option>
                            </select>
                          </td>
                          <td className="py-1 pr-2">
                            <input
                              type="text"
                              readOnly={effectiveReadOnly}
                              value={r.src}
                              onChange={(e) =>
                                updateDevice(
                                  selectedDevice.id,
                                  (d) => ({
                                    ...d,
                                    firewallRules: d.firewallRules.map((fr) =>
                                      fr.id === r.id ? { ...fr, src: e.target.value } : fr
                                    ),
                                  }),
                                  false
                                )
                              }
                              className="w-24 h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                            />
                          </td>
                          <td className="py-1 pr-2">
                            <input
                              type="text"
                              readOnly={effectiveReadOnly}
                              value={r.dst}
                              onChange={(e) =>
                                updateDevice(
                                  selectedDevice.id,
                                  (d) => ({
                                    ...d,
                                    firewallRules: d.firewallRules.map((fr) =>
                                      fr.id === r.id ? { ...fr, dst: e.target.value } : fr
                                    ),
                                  }),
                                  false
                                )
                              }
                              className="w-24 h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                            />
                          </td>
                          <td className="py-1 pr-2">
                            <input
                              type="text"
                              readOnly={effectiveReadOnly}
                              value={r.service}
                              onChange={(e) =>
                                updateDevice(
                                  selectedDevice.id,
                                  (d) => ({
                                    ...d,
                                    firewallRules: d.firewallRules.map((fr) =>
                                      fr.id === r.id ? { ...fr, service: e.target.value } : fr
                                    ),
                                  }),
                                  false
                                )
                              }
                              className="w-28 h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                            />
                          </td>
                          <td className="py-1 pr-2">
                            <select
                              disabled={effectiveReadOnly}
                              value={r.nat || 'NONE'}
                              onChange={(e) =>
                                updateDevice(
                                  selectedDevice.id,
                                  (d) => ({
                                    ...d,
                                    firewallRules: d.firewallRules.map((fr) =>
                                      fr.id === r.id
                                        ? { ...fr, nat: e.target.value as FirewallRule['nat'] }
                                        : fr
                                    ),
                                  }),
                                  true
                                )
                              }
                              className="h-6 px-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                            >
                              <option value="NONE">None</option>
                              <option value="MASQ">MASQ</option>
                              <option value="SNAT">SNAT</option>
                              <option value="DNAT">DNAT</option>
                            </select>
                          </td>
                          {!effectiveReadOnly && (
                            <td className="py-1">
                              <button
                                type="button"
                                onClick={() =>
                                  updateDevice(
                                    selectedDevice.id,
                                    (d) => ({
                                      ...d,
                                      firewallRules: d.firewallRules.filter((fr) => fr.id !== r.id),
                                    }),
                                    true
                                  )
                                }
                                className="text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!effectiveReadOnly && (
                  <button
                    type="button"
                    onClick={() =>
                      updateDevice(
                        selectedDevice.id,
                        (d) => ({
                          ...d,
                          firewallRules: [
                            ...d.firewallRules,
                            {
                              id: makeNetId('fw'),
                              order: d.firewallRules.length + 1,
                              enabled: true,
                              name: `Rule_${d.firewallRules.length + 1}`,
                              direction: 'LAN -> WAN',
                              action: 'ALLOW',
                              src: '10.10.10.0/24',
                              dst: 'Any',
                              service: 'HTTPS/443',
                              nat: 'MASQ',
                            },
                          ],
                        }),
                        true
                      )
                    }
                    className="self-start h-6 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-medium inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Firewall Rule</span>
                  </button>
                )}
              </div>
            )}

            {inspectorTab === 'vlans' && (
              <div className="grid sm:grid-cols-2 gap-3">
                {/* VLANs */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">VLANs</span>
                    {!effectiveReadOnly && (
                      <button
                        type="button"
                        onClick={() =>
                          updateDevice(
                            selectedDevice.id,
                            (d) => ({
                              ...d,
                              vlans: [
                                ...d.vlans,
                                {
                                  id: makeNetId('vl'),
                                  vlanId: 10 + d.vlans.length * 10,
                                  name: `VLAN_${10 + d.vlans.length * 10}`,
                                  subnet: `10.10.${10 + d.vlans.length * 10}.0/24`,
                                  gateway: `10.10.${10 + d.vlans.length * 10}.1`,
                                  dhcp: true,
                                },
                              ],
                            }),
                            true
                          )
                        }
                        className="h-5 px-1.5 rounded bg-slate-200/70 dark:bg-slate-800 text-[10.5px] font-medium inline-flex items-center gap-0.5"
                      >
                        <Plus className="w-2.5 h-2.5" />
                        <span>VLAN</span>
                      </button>
                    )}
                  </div>
                  {selectedDevice.vlans.map((v: VlanEntry) => (
                    <div key={v.id} className="flex items-center gap-1 flex-wrap">
                      <input
                        type="number"
                        readOnly={effectiveReadOnly}
                        value={v.vlanId}
                        onChange={(e) =>
                          updateDevice(
                            selectedDevice.id,
                            (d) => ({
                              ...d,
                              vlans: d.vlans.map((x) =>
                                x.id === v.id ? { ...x, vlanId: Number(e.target.value) || 1 } : x
                              ),
                            }),
                            false
                          )
                        }
                        className="w-12 h-6 px-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                      />
                      <input
                        type="text"
                        readOnly={effectiveReadOnly}
                        value={v.name}
                        onChange={(e) =>
                          updateDevice(
                            selectedDevice.id,
                            (d) => ({
                              ...d,
                              vlans: d.vlans.map((x) =>
                                x.id === v.id ? { ...x, name: e.target.value } : x
                              ),
                            }),
                            false
                          )
                        }
                        className="w-24 h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                      />
                      <input
                        type="text"
                        readOnly={effectiveReadOnly}
                        value={v.subnet}
                        onChange={(e) =>
                          updateDevice(
                            selectedDevice.id,
                            (d) => ({
                              ...d,
                              vlans: d.vlans.map((x) =>
                                x.id === v.id ? { ...x, subnet: e.target.value } : x
                              ),
                            }),
                            false
                          )
                        }
                        className="w-28 h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                      />
                      {!effectiveReadOnly && (
                        <button
                          type="button"
                          onClick={() =>
                            updateDevice(
                              selectedDevice.id,
                              (d) => ({ ...d, vlans: d.vlans.filter((x) => x.id !== v.id) }),
                              true
                            )
                          }
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {/* Wi-Fi SSIDs */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Wi-Fi SSIDs</span>
                    {!effectiveReadOnly && (
                      <button
                        type="button"
                        onClick={() =>
                          updateDevice(
                            selectedDevice.id,
                            (d) => ({
                              ...d,
                              ssids: [
                                ...d.ssids,
                                {
                                  id: makeNetId('wl'),
                                  ssid: `SSID-${d.ssids.length + 1}`,
                                  security: 'WPA3-Enterprise',
                                  vlanId: 10,
                                  band: 'Dual/Tri',
                                },
                              ],
                            }),
                            true
                          )
                        }
                        className="h-5 px-1.5 rounded bg-slate-200/70 dark:bg-slate-800 text-[10.5px] font-medium inline-flex items-center gap-0.5"
                      >
                        <Plus className="w-2.5 h-2.5" />
                        <span>SSID</span>
                      </button>
                    )}
                  </div>
                  {selectedDevice.ssids.map((w: WifiSsid) => (
                    <div key={w.id} className="flex items-center gap-1 flex-wrap">
                      <input
                        type="text"
                        readOnly={effectiveReadOnly}
                        value={w.ssid}
                        onChange={(e) =>
                          updateDevice(
                            selectedDevice.id,
                            (d) => ({
                              ...d,
                              ssids: d.ssids.map((x) =>
                                x.id === w.id ? { ...x, ssid: e.target.value } : x
                              ),
                            }),
                            false
                          )
                        }
                        className="w-28 h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                      />
                      <select
                        disabled={effectiveReadOnly}
                        value={w.security}
                        onChange={(e) =>
                          updateDevice(
                            selectedDevice.id,
                            (d) => ({
                              ...d,
                              ssids: d.ssids.map((x) =>
                                x.id === w.id
                                  ? { ...x, security: e.target.value as WifiSsid['security'] }
                                  : x
                              ),
                            }),
                            true
                          )
                        }
                        className="h-6 px-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                      >
                        <option value="WPA3-Enterprise">WPA3-Enterprise</option>
                        <option value="WPA3-SAE">WPA3-SAE</option>
                        <option value="WPA2-PSK">WPA2-PSK</option>
                        <option value="Open+Captive">Open+Captive</option>
                      </select>
                      <input
                        type="number"
                        readOnly={effectiveReadOnly}
                        value={w.vlanId}
                        onChange={(e) =>
                          updateDevice(
                            selectedDevice.id,
                            (d) => ({
                              ...d,
                              ssids: d.ssids.map((x) =>
                                x.id === w.id ? { ...x, vlanId: Number(e.target.value) || 1 } : x
                              ),
                            }),
                            false
                          )
                        }
                        className="w-12 h-6 px-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                      />
                      {!effectiveReadOnly && (
                        <button
                          type="button"
                          onClick={() =>
                            updateDevice(
                              selectedDevice.id,
                              (d) => ({ ...d, ssids: d.ssids.filter((x) => x.id !== w.id) }),
                              true
                            )
                          }
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  if (isFullscreen) {
    const fullscreenOverlay = (
      <>
        <div
          data-no-drawer-swipe="true"
          className="fixed inset-0 z-[115] bg-slate-950/55"
          onClick={() => setIsFullscreen(false)}
        />
        {shell}
      </>
    );

    return (
      <>
        {typeof document !== 'undefined'
          ? createPortal(fullscreenOverlay, document.body)
          : fullscreenOverlay}
        <div className="my-1.5 h-24 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/40 flex items-center justify-center text-xs text-slate-500">
          Network & Firewall Topology open in fullscreen view…
        </div>
      </>
    );
  }

  return shell;
});
