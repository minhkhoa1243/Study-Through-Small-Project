/* Biểu tượng nét 1,7px, 20×20, theo phong cách của thiết kế. */
const P: Record<string, React.ReactNode> = {
  dashboard: <><rect x="3" y="3" width="6" height="6" rx="1.2" /><rect x="11" y="3" width="6" height="6" rx="1.2" /><rect x="3" y="11" width="6" height="6" rx="1.2" /><rect x="11" y="11" width="6" height="6" rx="1.2" /></>,
  upload: <><path d="M10 13V3.5M6.5 7 10 3.5 13.5 7" /><path d="M3.5 13v2.5a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V13" /></>,
  truck: <><path d="M2.5 5.5h9v8h-9z" /><path d="M11.5 8h3l2.5 3v2.5h-5.5" /><circle cx="6" cy="14.5" r="1.6" /><circle cx="14" cy="14.5" r="1.6" /></>,
  route: <><circle cx="5" cy="5" r="2" /><circle cx="15" cy="15" r="2" /><path d="M7 5h5.5a2.5 2.5 0 0 1 0 5h-5a2.5 2.5 0 0 0 0 5H13" /></>,
  shield: <><path d="M10 2.5 16 5v4.5c0 4-2.6 6.7-6 8-3.4-1.3-6-4-6-8V5z" /><path d="m7.3 10 1.9 1.9 3.6-3.8" /></>,
  report: <><path d="M5 2.5h7l3.5 3.5v11.5H5z" /><path d="M12 2.5V6h3.5M7.5 10h5M7.5 13h5" /></>,
  bank: <><path d="M2.5 8 10 3.5 17.5 8" /><path d="M4.5 8.5v6M8 8.5v6M12 8.5v6M15.5 8.5v6M2.5 16.5h15" /></>,
  method: <><path d="M4 4.5h12M4 10h12M4 15.5h7" /><circle cx="15" cy="15.5" r="1.6" /></>,
  scale: <><path d="M10 3v14M5.5 17h9M4 6.5h12" /><path d="m4 6.5-2 5h4zM16 6.5l-2 5h4z" /></>,
  chat: <path d="M3 5.5A2.5 2.5 0 0 1 5.5 3h9A2.5 2.5 0 0 1 17 5.5v6a2.5 2.5 0 0 1-2.5 2.5H9l-4 3v-3.2A2.5 2.5 0 0 1 3 11.5z" />,
  settings: <><circle cx="10" cy="10" r="2.6" /><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" /></>,
  calendar: <><rect x="3" y="4.5" width="14" height="12" rx="1.5" /><path d="M3 8.5h14M7 2.5v3.5M13 2.5v3.5" /></>,
  user: <><circle cx="10" cy="6.5" r="3" /><path d="M4 17c.8-3 3.2-4.5 6-4.5s5.2 1.5 6 4.5" /></>,
  building: <><path d="M4 17.5V3.5h8v14M12 7.5h4v10M2.5 17.5h15" /><path d="M6.5 6.5h3M6.5 9.5h3M6.5 12.5h3" /></>,
  check: <path d="m4.5 10.5 3.5 3.5 7.5-8" />,
  arrow: <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" />,
  external: <path d="M8 4H4.5v11.5H16V12M11 3.5h5.5V9M16.5 3.5 9 11" />,
  chevron: <path d="m6 8 4 4 4-4" />,
  circle: <circle cx="10" cy="10" r="5.5" />,
  download: <><path d="M10 3.5V13M6.5 9.5 10 13l3.5-3.5" /><path d="M3.5 14v2a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-2" /></>,
  menu: <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />,
  close: <path d="M5 5l10 10M15 5 5 15" />,
  panel: <><rect x="2.5" y="3.5" width="15" height="13" rx="2" /><path d="M7.5 3.5v13" /></>,
  key: <><circle cx="6.5" cy="13.5" r="3" /><path d="m8.6 11.4 7.4-7.4M13.5 6.5l2 2M11.5 8.5l1.5 1.5" /></>,
  logout: <><path d="M8 3.5H4.5v13H8" /><path d="M8.5 10h8M13.5 6.5 17 10l-3.5 3.5" /></>,
  undo: <><path d="M5 8h7.5a4 4 0 0 1 0 8H8" /><path d="M8 4.5 4.5 8 8 11.5" /></>,
  gps: <><circle cx="10" cy="9" r="2.3" /><path d="M10 17.5s-5.5-5-5.5-9a5.5 5.5 0 0 1 11 0c0 4-5.5 9-5.5 9z" /></>,
  database: <><ellipse cx="10" cy="5" rx="6" ry="2.3" /><path d="M4 5v10c0 1.3 2.7 2.3 6 2.3s6-1 6-2.3V5M4 10c0 1.3 2.7 2.3 6 2.3s6-1 6-2.3" /></>,
};

export function Ico({ name, size = 18, className }: { name: keyof typeof P | string; size?: number; className?: string }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={className}>
      {P[name]}
    </svg>
  );
}
