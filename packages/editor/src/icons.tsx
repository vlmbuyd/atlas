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
  Text: (p: P) => (
    <svg {...base(p)}>
      <path d="M5 7V5h14v2M12 5v14M9 19h6" />
    </svg>
  ),
  Pen: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 20c4-1 3-5 6-5s1 4 4 4 3-3 6-3" /><path d="m9 10 7-7 3 3-7 7-4 1z" />
    </svg>
  ),
  Pill: (p: P) => (
    <svg {...base(p)}>
      <rect x="3" y="7.5" width="18" height="9" rx="4.5" />
    </svg>
  ),
  Circle: (p: P) => (
    <svg {...base(p)}>
      <ellipse cx="12" cy="12" rx="9" ry="7" />
    </svg>
  ),
  Diamond: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 3.5 21 12l-9 8.5L3 12z" />
    </svg>
  ),
  Note: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 4h16v11l-5 5H4z" /><path d="M20 15h-5v5" />
    </svg>
  ),
  Shapes: (p: P) => (
    <svg {...base(p)}>
      <rect x="3.5" y="3.5" width="9" height="9" rx="2" /><circle cx="15.5" cy="15.5" r="5" />
    </svg>
  ),
  Curve: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 18C12 18 12 6 20 6" />
    </svg>
  ),
  Elbow: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 18h6a2 2 0 0 0 2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  ),
  Straight: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 18 20 6" />
    </svg>
  ),
  Solid: (p: P) => (
    <svg {...base(p)}>
      <path d="M3 12h18" />
    </svg>
  ),
  Dashed: (p: P) => (
    <svg {...base(p)}>
      <path d="M3 12h18" strokeDasharray="4.5 4" />
    </svg>
  ),
  Dotted: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 12h17" strokeDasharray="0.1 4" strokeWidth="2.6" />
    </svg>
  ),
  Thin: (p: P) => (
    <svg {...base(p)}>
      <path d="M3 12h18" strokeWidth="1.1" />
    </svg>
  ),
  Bold: (p: P) => (
    <svg {...base(p)}>
      <path d="M3 12h18" strokeWidth="4" />
    </svg>
  ),
  Flow: (p: P) => (
    <svg {...base(p)}>
      <path d="M3 9h5M11 9h10M3 15h10M16 15h5" />
    </svg>
  ),
  Tidy: (p: P) => (
    <svg {...base(p)}>
      <rect x="3" y="9.5" width="6" height="5" rx="1.5" /><rect x="15" y="3.5" width="6" height="5" rx="1.5" /><rect x="15" y="15.5" width="6" height="5" rx="1.5" /><path d="M9 12h3M15 6h-1a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1" />
    </svg>
  ),
  LayoutBoth: (p: P) => (
    <svg {...base(p)}>
      <rect x="9" y="9.5" width="6" height="5" rx="1.5" /><path d="M9 12H7M15 12h2M7 6v12M17 6v12M7 6H4M7 18H4M17 6h3M17 18h3" />
    </svg>
  ),
  LayoutDown: (p: P) => (
    <svg {...base(p)}>
      <rect x="9" y="3.5" width="6" height="5" rx="1.5" /><path d="M12 8.5V13M5 17v-2a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2M12 13v4" />
    </svg>
  ),
  LayoutRadial: (p: P) => (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="3" /><path d="M12 9V3.5M12 15v5.5M9 12H3.5M15 12h5.5M9.8 9.8 6 6M14.2 14.2 18 18" />
    </svg>
  ),
  Play: (p: P) => (
    <svg {...base(p)}>
      <path d="M7 4.5v15l12-7.5z" />
    </svg>
  ),
  Left: (p: P) => (
    <svg {...base(p)}>
      <path d="m14.5 5-7 7 7 7" />
    </svg>
  ),
  Right: (p: P) => (
    <svg {...base(p)}>
      <path d="m9.5 5 7 7-7 7" />
    </svg>
  ),
  TextLeft: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 6h16M4 12h10M4 18h13" />
    </svg>
  ),
  TextCenter: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 6h16M7 12h10M5.5 18h13" />
    </svg>
  ),
  TextRight: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 6h16M10 12h10M7 18h13" />
    </svg>
  ),
  Spark: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 3.5 13.8 9 19 11l-5.2 2L12 18.5 10.2 13 5 11l5.2-2zM19 16.5v4M17 18.5h4" />
    </svg>
  ),
  Share: (p: P) => (
    <svg {...base(p)}>
      <circle cx="6" cy="12" r="2.6" /><circle cx="17.5" cy="6" r="2.6" /><circle cx="17.5" cy="18" r="2.6" /><path d="m8.3 10.8 7-3.6M8.3 13.2l7 3.6" />
    </svg>
  ),
  Camera: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 8.5a2 2 0 0 1 2-2h2l1.5-2h5l1.5 2h2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" /><circle cx="12" cy="12.5" r="3.4" />
    </svg>
  ),
  Stop: (p: P) => (
    <svg {...base(p)}>
      <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />
    </svg>
  ),
  Up: (p: P) => (
    <svg {...base(p)}>
      <path d="M12 19V6M6 11.5 12 5.5l6 6" />
    </svg>
  ),
  Page: (p: P) => (
    <svg {...base(p)}>
      <path d="M6 3.5h8l4.5 4.5V20a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5zM13.5 3.5V8.5h5" />
    </svg>
  ),
  FolderPlus: (p: P) => (
    <svg {...base(p)}>
      <path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM12 10.5v5M9.5 13h5" />
    </svg>
  ),
  Sliders: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.6" /><circle cx="8" cy="17" r="2.6" />
    </svg>
  ),
  List: (p: P) => (
    <svg {...base(p)}>
      <path d="M4 6h16M9 12h11M9 18h11M4.5 12h.01M4.5 18h.01" />
    </svg>
  ),
  Panel: (p: P) => (
    <svg {...base(p)}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" /><path d="M9.5 4.5v15" />
    </svg>
  ),
};
