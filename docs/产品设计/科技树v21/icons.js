// 内联 SVG 矢量图标库（品牌 Logo + 科技节点 + 五大社会体制）
window.ICONS = {
  brand: `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="18" cy="18" r="7" stroke="#38bdf8"/>
    <ellipse cx="18" cy="18" rx="15" ry="5.5" transform="rotate(-24 18 18)" stroke="#a78bfa" stroke-width="1.8"/>
    <circle cx="18" cy="18" r="2.6" fill="#f59e0b" stroke="none"/>
    <path d="M18 3v3M18 30v3M3 18h3M30 18h3" stroke="#38bdf8" stroke-width="2"/>
  </svg>`,

  // 理论科学轨
  math: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 19h16M4 12h6M7 9v6M14 9l6 6M20 9l-6 6"/></svg>`,
  chem: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3"/><path d="M7.5 15h9"/></svg>`,
  calculus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M15 4c-2.5 0-3 2-3.5 8S10.5 20 8 20"/><path d="M5 12h14"/></svg>`,
  physics: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="2.2" fill="currentColor"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(35 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(-35 12 12)"/></svg>`,
  thermo: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z"/><circle cx="12" cy="17" r="1.5" fill="currentColor"/></svg>`,
  fluid: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 8c2.5-2 5.5 2 8 0s5.5-2 10 0M3 14c2.5-2 5.5 2 8 0s5.5-2 10 0M3 20c2.5-2 5.5 2 8 0s5.5-2 10 0"/></svg>`,
  aero: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 16c6-6 12-6 18-6-2 4-7 7-18 6z"/><path d="M4 9h10M7 6h6"/></svg>`,
  astro: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 14l14-8 2 3.5-14 8zM10 13l-3 8M12 12l4 9"/></svg>`,
  volt: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="6" y="4" width="12" height="16" rx="2"/><path d="M10 2h4M12 9l-2 4h4l-2 4"/></svg>`,
  em: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 4v9a6 6 0 0 0 12 0V4"/><path d="M6 8h3M15 8h3M12 2v3"/></svg>`,
  prob: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 19c4 0 5-13 9-13s5 13 9 13"/><path d="M12 6v13"/></svg>`,
  matrix: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 4H4v16h2M18 4h2v16h-2"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="9" r="1.2" fill="currentColor"/><circle cx="9" cy="15" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/></svg>`,
  bool: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="6" cy="7" r="2.2"/><circle cx="18" cy="7" r="2.2"/><circle cx="12" cy="17" r="2.2"/><path d="M8 7h8M7 9l4 6M17 9l-4 6"/></svg>`,
  agronomy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21V9M12 13c-4 0-7-3-7-7 4 0 7 3 7 7zM12 11c4 0 7-3 7-7-4 0-7 3-7 7z"/></svg>`,
  orgchem: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="12 3 19 7 19 15 12 19 5 15 5 7"/><circle cx="12" cy="11" r="3"/></svg>`,
  nuclear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="2.2"/><path d="M12 10L8.5 4a8 8 0 0 1 7 0L12 10zM10.3 13L3.5 13a8 8 0 0 0 3.5 6.1L10.3 13zM13.7 13l3.3 6.1a8 8 0 0 0 3.5-6.1h-6.8z"/></svg>`,
  cs: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4M8 9l-2 2 2 2M16 9l2 2-2 2M13 8l-2 6"/></svg>`,

  // 时代一：中世纪
  woodhouse: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10M10 20v-6h4v6"/></svg>`,
  warehouse: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 9l9-5 9 5v11H3V9z"/><rect x="7" y="13" width="4" height="4"/><rect x="13" y="13" width="4" height="4"/></svg>`,
  stoneTool: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 4l6 6-4 2-4-4 2-4zM12 10L4 18l2 2 8-8"/></svg>`,
  wood: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3L5 12h4l-3 6h12l-3-6h4L12 3zM12 18v4"/></svg>`,
  berry: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="14" r="3"/><circle cx="15" cy="14" r="3"/><circle cx="12" cy="9" r="3"/><path d="M12 6c0-2 2-3 4-3"/></svg>`,
  fish: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 12c3-4 8-5 13-2l5-3v10l-5-3c-5 3-10 2-13-2z"/><circle cx="8" cy="11.5" r="0.8" fill="currentColor"/></svg>`,
  charcoal: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3c3 4 5 6.5 5 10a5 5 0 0 1-10 0c0-3.5 2-6 5-10z"/><path d="M5 20h14"/></svg>`,
  brick: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 10h18M3 15h18M10 5v5M15 10v5M9 15v4"/></svg>`,
  wheat: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21V5M12 8l-4-2M12 8l4-2M12 12l-4-2M12 12l4-2M12 16l-4-2M12 16l4-2"/></svg>`,
  rice: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 18h16M7 18c0-5 2-9 5-12M12 18c0-4 2-8 5-10M17 18c0-3 1-5 3-7"/></svg>`,
  hunt: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 19L19 5M13 5h6v6M5 9c2 4 6 8 10 10"/></svg>`,
  livestock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="9" width="12" height="7" rx="2"/><path d="M17 10l3-2v4l-3 1M7 16v4M15 16v4M5 11l-2 2"/></svg>`,
  cloth: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 4l4 2h4l4-2 3 4-3 2v10H6V10L3 8l3-4z"/></svg>`,
  cart: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="7" width="13" height="7" rx="1"/><path d="M16 12h4l1-2"/><circle cx="7" cy="17" r="2.2"/><circle cx="15" cy="17" r="2.2"/></svg>`,
  smelt: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 20h12l-2-10H8L6 20z"/><path d="M9 10V6c0-1.5 1.5-3 3-3s3 1.5 3 3v4"/><path d="M10 15h4"/></svg>`,
  pickaxe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7c4-3 10-3 15 1M12 6l-7 14"/></svg>`,
  gold: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="4 18 7 12 17 12 20 18"/><polygon points="8 12 10 7 14 7 16 12"/></svg>`,
  glass: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M12 4v16M4 12h16M7 7l2 2"/></svg>`,
  sail: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3v14M12 4l7 11H12M4 18h16l-2 3H6l-2-3z"/></svg>`,
  port: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="6" r="2"/><path d="M12 8v12M5 13a7 7 0 0 0 14 0M8 10h8"/></svg>`,
  beer: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 8h10v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8z"/><path d="M16 10h2.5a2 2 0 0 1 0 4H16M7 8a3 3 0 0 1 5-2 3 3 0 0 1 4 2"/></svg>`,
  regime: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 19h18M5 19V9l7-5 7 5v10M9 19v-6h6v6"/></svg>`,

  // 时代二：蒸汽与电气化
  coal: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="5 17 8 7 16 6 20 13 15 19"/></svg>`,
  sulfur: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="12 3 19 9 16 19 8 19 5 9"/><path d="M12 8v6M9 11h6"/></svg>`,
  gunpowder: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10" cy="14" r="6"/><path d="M14.5 9.5L18 6M19 4l1 1M20 8h2M16 3v2"/></svg>`,
  copper: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3"/><path d="M19 12h3M2 12h3"/></svg>`,
  lithium: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="7" width="14" height="10" rx="2"/><path d="M18 10h2v4h-2M9 12h4M11 10v4"/></svg>`,
  steel: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 6h16M4 18h16M12 6v12M8 6v12M16 6v12"/></svg>`,
  steam: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="13" r="6"/><circle cx="12" cy="13" r="2"/><path d="M9 4c0 2 2 2 2 4M14 3c0 2 2 2 2 4"/></svg>`,
  boiler: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="7" width="14" height="12" rx="3"/><path d="M9 7V4h6v3M9 13h6M12 10v6"/></svg>`,
  train: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="7" width="15" height="9" rx="2"/><path d="M15 7V4h3v3M4 19h16"/><circle cx="8" cy="17.5" r="1.5"/><circle cx="15" cy="17.5" r="1.5"/></svg>`,
  power: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2"/></svg>`,
  bulb: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.7.5 1 1.3 1 2.1h5c0-.8.3-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>`,
  tank: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="12" cy="6" rx="7" ry="2.5"/><path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5"/></svg>`,
  concrete: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M8 7h2M14 7h2M8 11h2M14 11h2M8 15h2M14 15h2M11 21v-3h2v3"/></svg>`,
  can: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="6" y="4" width="12" height="16" rx="2"/><path d="M6 8h12M6 16h12"/></svg>`,
  steelship: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 16l3 4h14l3-4H2zM5 16V10h10v6M8 10V7h3v3M13 10V8h2v2"/></svg>`,
  greenhouse: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20V11a8 8 0 0 1 16 0v9H4zM12 3v17M4 13h16"/></svg>`,

  // 时代三：现代重工、石化、信息与核能
  oil: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3C8 9 6 12 6 15a6 6 0 0 0 12 0c0-3-2-6-6-12z"/></svg>`,
  distill: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="8" y="3" width="8" height="18" rx="2"/><path d="M8 8h8M8 13h8M16 7h4M16 12h4M4 16h4"/></svg>`,
  engine: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="7" width="14" height="10" rx="2"/><path d="M9 4h6M12 4v3M3 10v4M21 10v4M9 12h6"/></svg>`,
  rubber: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/></svg>`,
  excavator: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="15" width="12" height="4" rx="2"/><path d="M5 15v-4h6v4M11 11l4-5 4 3-1 4"/></svg>`,
  plane: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></svg>`,
  road: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 20L9 4M18 20L15 4M12 6v3M12 12v3M12 18v2"/></svg>`,
  conveyor: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="13" width="18" height="6" rx="3"/><circle cx="7" cy="16" r="1.2" fill="currentColor"/><circle cx="12" cy="16" r="1.2" fill="currentColor"/><circle cx="17" cy="16" r="1.2" fill="currentColor"/><rect x="7" y="6" width="6" height="6" rx="1"/></svg>`,
  fridge: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M6 10h12M9 6v2M9 13v3"/></svg>`,
  tnt: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="7" width="14" height="12" rx="1.5"/><path d="M9 7v12M15 7v12M12 7V4l3-1"/></svg>`,
  hospital: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 8v8M8 12h8"/></svg>`,
  chip: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>`,
  titanium: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="12 2 21 7 21 17 12 22 3 17 3 7"/><path d="M12 22V12M21 7l-9 5-9-5"/></svg>`,
  solar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="8" width="18" height="10" rx="1"/><path d="M9 8v10M15 8v10M3 13h18M12 18v3M8 21h8"/></svg>`,
  rocket: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2c3.5 3 5 7 5 12H7c0-5 1.5-9 5-12z"/><path d="M7 12l-3 4h3M17 12l3 4h-3M10 17l2 4 2-4"/><circle cx="12" cy="9" r="1.5"/></svg>`,

  // 五大社会体制徽章
  reg_conservative: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l8 4v6c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V7l8-4z"/><path d="M9 12h6M12 9v6"/></svg>`,
  reg_liberal: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3v18M5 7h14M6 7l-3 6h6l-3-6zM18 7l-3 6h6l-3-6zM8 21h8"/></svg>`,
  reg_authoritarian: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="12 2 15 9 22 9 16.5 13.5 18.5 21 12 16.5 5.5 21 7.5 13.5 2 9 9 9"/></svg>`,
  reg_collectivist: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 4v5M12 15v5M4 12h5M15 12h5"/></svg>`,
  reg_interstellar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="5"/><ellipse cx="12" cy="12" rx="11" ry="4" transform="rotate(-25 12 12)"/><circle cx="18" cy="6" r="1.5" fill="currentColor"/></svg>`
};

window.getIcon = function(name) {
  return window.ICONS[name] || window.ICONS.physics;
};

Object.assign(window.ICONS, {
  radio: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4.9 19.1a10 10 0 0 1 0-14.2M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M19.1 4.9a10 10 0 0 1 0 14.2"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>`,
  iot: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><circle cx="5" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="19" cy="18" r="2"/><path d="M7 7l3 3M17 7l-3 3M7 17l3-3M17 17l-3-3"/></svg>`,
  heli: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 6h16M12 6v4M7 10h9l3 3v3H7a3 3 0 0 1 0-6zM3 13h4M6 19h12"/></svg>`,
  drone: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8 8l8 8M16 8l-8 8"/><rect x="10" y="10" width="4" height="4" rx="1" fill="currentColor"/></svg>`,
  ai: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="9.5" cy="10" r="1.2" fill="currentColor"/><circle cx="14.5" cy="10" r="1.2" fill="currentColor"/><path d="M8.5 15c1 1.2 2.2 1.5 3.5 1.5s2.5-.3 3.5-1.5"/></svg>`,
  sat: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="6" height="6" rx="1" transform="rotate(45 12 12)"/><path d="M3 7l4-4 3 3-4 4-3-3zM14 18l4-4 3 3-4 4-3-3zM8 16l-3 3"/></svg>`,
  tbm: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="15" cy="12" r="6"/><path d="M15 6v12M9 12h12M3 9h6v6H3z"/></svg>`,
  recycle: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 19H4.8a2 2 0 0 1-1.7-3l1.4-2.5M11 4.5l1.4-2.5a2 2 0 0 1 3.4 0l1.4 2.5M19.5 13.5l1.4 2.5a2 2 0 0 1-1.7 3H16"/><path d="M7 19l3-3M14 5l3 3M17 16l-3 3"/></svg>`,
  dna: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 3c0 5 10 5 10 10s-10 5-10 8M17 3c0 5-10 5-10 10s10 5 10 8M8 6h8M8 18h8"/></svg>`,
  quantum: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="2.5" fill="currentColor"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/></svg>`,
  elevator: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2v20M8 20h8M9 8h6v5H9zM6 4h12"/></svg>`,
  dome: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 18a9 9 0 0 1 18 0H3z"/><path d="M12 9v9M6 14h12"/></svg>`,
  antimatter: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>`,
  warp: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12c4-6 16-6 20 0-4 6-16 6-20 0z"/><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3"/></svg>`,
  eden: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(-20 12 12)"/><circle cx="12" cy="12" r="3.5"/><path d="M12 5v2M12 17v2"/></svg>`
});

Object.assign(window.ICONS, {
  sociology: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="7" r="2.6"/><circle cx="5.5" cy="15.5" r="2.2"/><circle cx="18.5" cy="15.5" r="2.2"/><path d="M8.5 9.5L6.8 13.5M15.5 9.5l1.7 4M7.7 15.5h8.6"/><circle cx="12" cy="12" r="9" stroke-dasharray="3 3" opacity="0.55"/></svg>`
});
