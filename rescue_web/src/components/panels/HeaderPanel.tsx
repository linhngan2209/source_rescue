import { useState } from 'react';
import { ShieldAlert, AlertTriangle, Wifi, WifiOff, Settings, Map, History, Crosshair, Menu, X } from 'lucide-react';

type Page = 'dashboard' | 'devices' | 'zones' | 'incidents' | 'replay';

const NAV = [
  { page: 'devices' as Page, label: 'Thiết bị', icon: <Settings size={13} /> },
  { page: 'zones' as Page, label: 'Vùng nguy hiểm', icon: <Map size={13} /> },
  { page: 'incidents' as Page, label: 'Sự cố & Cứu hộ', icon: <Crosshair size={13} /> },
  { page: 'replay' as Page, label: 'Replay', icon: <History size={13} /> },
];

interface Props {
  connected: boolean;
  dangerCount: number;
  sosDeviceId: string | null;
  onNavigate: (page: Page) => void;
}

export function HeaderPanel({ connected, dangerCount, sosDeviceId, onNavigate }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);

  const handleNav = (page: Page) => {
    onNavigate(page);
    setMenuOpen(false);
  };

  return (
    <>
      <header className="absolute top-0 left-0 right-0 z-[1000] glass-panel m-2 rounded-xl">

        <div className="flex items-center justify-between px-3 py-2.5 gap-2">

          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <div className="bg-red-600 p-2 rounded-lg shrink-0">
              <ShieldAlert size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-sm sm:text-base uppercase tracking-tight leading-tight truncate">
                <span className="hidden sm:inline">Trung tâm giám sát điều hành</span>
                <span className="sm:hidden">Giám sát điều hành</span>
              </h1>
              <p className="text-[10px] text-slate-400 truncate hidden xs:block">
                Hệ thống Digital Twin ứng cứu thiên tai
              </p>
            </div>
          </div>

          <nav className="hidden sm:flex items-center gap-1.5">
            {NAV.map((item) => (
              <button
                key={item.page}
                onClick={() => handleNav(item.page)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 text-xs border border-slate-700 transition-colors whitespace-nowrap"
              >
                {item.icon}
                <span className="hidden lg:inline">{item.label}</span>
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">

            {sosDeviceId && (
              <span
                className="bg-red-700/40 text-red-200 px-2 sm:px-3 py-1.5 rounded-lg text-xs font-semibold
                           border border-red-500 flex items-center gap-1.5
                           shadow-[0_0_16px_rgba(239,68,68,0.6)]"
                style={{ animation: 'sos-blink 0.7s ease-in-out infinite' }}
              >
                <ShieldAlert size={13} className="shrink-0" />
                <span className="hidden sm:inline">🆘 SOS —</span>
                <span className="font-bold tracking-wide truncate max-w-[80px] sm:max-w-none">
                  {sosDeviceId}
                </span>
                <span className="hidden md:inline">cần hỗ trợ khẩn cấp!</span>
              </span>
            )}

            {dangerCount > 0 && (
              <span className="bg-red-500/20 text-red-400 px-2 py-1.5 rounded-lg text-xs border border-red-500/40 flex items-center gap-1 animate-pulse">
                <AlertTriangle size={13} />
                <span className="font-semibold">{dangerCount}</span>
                <span className="hidden md:inline">trong vùng nguy hiểm</span>
              </span>
            )}

            <span className={`px-2 sm:px-3 py-1.5 rounded-lg text-xs border flex items-center gap-1.5 ${connected
              ? 'bg-green-500/10 text-green-400 border-green-500/30'
              : 'bg-red-500/10 text-red-400 border-red-500/30'
              }`}>
              {connected
                ? <><Wifi size={13} /><span className="hidden sm:inline">Đang kết nối</span></>
                : <><WifiOff size={13} /><span className="hidden sm:inline">Mất kết nối</span></>
              }
            </span>

            <button
              onClick={() => setMenuOpen(o => !o)}
              className="sm:hidden p-2 rounded-lg bg-slate-800/90 border border-slate-700 text-slate-300 hover:bg-slate-700 transition-colors"
            >
              {menuOpen ? <X size={16} /> : <Menu size={16} />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="sm:hidden border-t border-slate-700/60 px-3 py-2 grid grid-cols-2 gap-2">
            {NAV.map((item) => (
              <button
                key={item.page}
                onClick={() => handleNav(item.page)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 text-xs border border-slate-700 transition-colors"
              >
                {item.icon}{item.label}
              </button>
            ))}
          </div>
        )}

      </header>
    </>
  );
}