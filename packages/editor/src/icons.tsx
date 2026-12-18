import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const base = (props: P) => ({
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...props,
});

export const Icon = {
  Pointer: (p: P) => (
    <svg {...base(p)}>
      <path d="M5 3.5 18.5 10l-6.2 1.7L9.6 18z" />
    </svg>
  ),
  Hand: (p: P) => (
    <svg {...base(p)}>
      <path d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11M11 10.5V5a1.5 1.5 0 0 1 3 0v6M14 10.5V6.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-.6a5 5 0 0 1-3.8-1.8L4 14.3a1.5 1.5 0 0 1 2.3-1.9L8 14" />
    </svg>
  ),
  Card: (p: P) => (
    <svg {...base(p)}>
      <rect x="3.5" y="5" width="17" height="14" rx="3" />
      <path d="M7.5 10h9M7.5 14h5" />
    </svg>
  ),
  Group: (p: P) => (
    <svg {...base(p)}>
      <rect x="3" y="6" width="18" height="14" rx="3" strokeDasharray="3 2.6" />
      <path d="M3.5 3.5h7" />
    </svg>
  ),
  Ungroup: (p: P) => (
    <svg {...base(p)}>
      <rect x="3" y="3" width="10" height="9" rx="2" />
      <rect x="11" y="12" width="10" height="9" rx="2" strokeDasharray="3 2.6" />
    </svg>
  ),
  Image: (p: P) => (
    <svg {...base(p)}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="m20 16-4.5-4.5L6 19.5" />
    </svg>
  ),
  Link: (p: P) => (
    <svg {...base(p)}>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </svg>
  ),
  Undo: (p: P) => (
    <svg {...base(p)}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
    </svg>
  ),
  Redo: (p: P) => (
    <svg {...base(p)}>
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H10a6 6 0 0 0 0 12h3" />
    </svg>
  ),
  Trash: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
    </svg>
  ),
  Pencil: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
      <path d="m13.5 6.5 4 4" />
    </svg>
  ),
  Palette: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.8-1.9 0-.5-.2-.9-.5-1.3a1.8 1.8 0 0 1 1.4-3H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z" />
      <circle cx="7.5" cy="11" r="1.1" fill="currentColor" />
      <circle cx="10" cy="7" r="1.1" fill="currentColor" />
      <circle cx="15" cy="7.5" r="1.1" fill="currentColor" />
    </svg>
  ),
  AlignLeft: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 3v18" />
      <rect x="7" y="6" width="12" height="4" rx="1" />
      <rect x="7" y="14" width="7" height="4" rx="1" />
    </svg>
  ),
  AlignCenter: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 3v18" />
      <rect x="5" y="6" width="14" height="4" rx="1" />
      <rect x="8" y="14" width="8" height="4" rx="1" />
    </svg>
  ),
  AlignRight: (p: P) => (
    <svg {...base(p)}>
      <path d="M20 3v18" />
      <rect x="5" y="6" width="12" height="4" rx="1" />
      <rect x="10" y="14" width="7" height="4" rx="1" />
    </svg>
  ),
  AlignTop: (p: P) => (
    <svg {...base(p)}>
      <path d="M3 4h18" />
      <rect x="6" y="7" width="4" height="12" rx="1" />
      <rect x="14" y="7" width="4" height="7" rx="1" />
    </svg>
  ),
  AlignMiddle: (p: P) => (
    <svg {...base(p)}>
      <path d="M3 12h18" />
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="8" width="4" height="8" rx="1" />
    </svg>
  ),
  AlignBottom: (p: P) => (
    <svg {...base(p)}>
      <path d="M3 20h18" />
      <rect x="6" y="5" width="4" height="12" rx="1" />
      <rect x="14" y="10" width="4" height="7" rx="1" />
    </svg>
  ),
  SpreadX: (p: P) => (
    <svg {...base(p)}>
      <path d="M3 4v16M21 4v16" />
      <rect x="9" y="8" width="6" height="8" rx="1" />
    </svg>
  ),
  SpreadY: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 3h16M4 21h16" />
      <rect x="8" y="9" width="8" height="6" rx="1" />
    </svg>
  ),
  Row: (p: P) => (
    <svg {...base(p)}>
      <rect x="2.5" y="8" width="5" height="8" rx="1" />
      <rect x="9.5" y="8" width="5" height="8" rx="1" />
      <rect x="16.5" y="8" width="5" height="8" rx="1" />
    </svg>
  ),
  Column: (p: P) => (
    <svg {...base(p)}>
      <rect x="8" y="2.5" width="8" height="5" rx="1" />
      <rect x="8" y="9.5" width="8" height="5" rx="1" />
      <rect x="8" y="16.5" width="8" height="5" rx="1" />
    </svg>
  ),
  ZoomIn: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  ZoomOut: (p: P) => (
    <svg {...base(p)}>
      <path d="M5 12h14" />
    </svg>
  ),
  Fit: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />
    </svg>
  ),
  Map: (p: P) => (
    <svg {...base(p)}>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <rect x="11" y="11" width="7" height="6" rx="1" />
    </svg>
  ),
  Search: (p: P) => (
    <svg {...base(p)}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </svg>
  ),
  Help: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.6v.6" />
      <circle cx="12" cy="17" r=".6" fill="currentColor" />
    </svg>
  ),
  Grid: (p: P) => (
    <svg {...base(p)}>
      <circle cx="6" cy="6" r="1" fill="currentColor" />
      <circle cx="12" cy="6" r="1" fill="currentColor" />
      <circle cx="18" cy="6" r="1" fill="currentColor" />
      <circle cx="6" cy="12" r="1" fill="currentColor" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
      <circle cx="18" cy="12" r="1" fill="currentColor" />
      <circle cx="6" cy="18" r="1" fill="currentColor" />
      <circle cx="12" cy="18" r="1" fill="currentColor" />
      <circle cx="18" cy="18" r="1" fill="currentColor" />
    </svg>
  ),
  ArrowRight: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 12h15M14 7l5 5-5 5" />
    </svg>
  ),
  ArrowLeft: (p: P) => (
    <svg {...base(p)}>
      <path d="M20 12H5M10 7l-5 5 5 5" />
    </svg>
  ),
  ArrowBoth: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4" />
    </svg>
  ),
  Line: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 12h16" />
    </svg>
  ),
  Swap: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 8h14l-3-3M20 16H6l3 3" />
    </svg>
  ),
  Copy: (p: P) => (
    <svg {...base(p)}>
      <rect x="8" y="8" width="12" height="12" rx="2.5" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </svg>
  ),
  More: (p: P) => (
    <svg {...base(p)}>
      <circle cx="5.5" cy="12" r="1.2" fill="currentColor" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
      <circle cx="18.5" cy="12" r="1.2" fill="currentColor" />
    </svg>
  ),
  Close: (p: P) => (
    <svg {...base(p)}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  ),
  Plus: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  Sun: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
    </svg>
  ),
  Moon: (p: P) => (
    <svg {...base(p)}>
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
    </svg>
  ),
  Menu: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  ),
  Download: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </svg>
  ),
  Upload: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 20V9M7 14l5-5 5 5M5 4h14" />
    </svg>
  ),
  Folder: (p: P) => (
    <svg {...base(p)}>
      <path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
    </svg>
  ),
  Send: (p: P) => (
    <svg {...base(p)}>
      <path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" />
    </svg>
  ),
  Gear: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  ),
};
