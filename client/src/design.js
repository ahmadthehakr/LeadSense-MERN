export const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  users:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3a4 4 0 0 1 0 8m6 10v-2a4 4 0 0 0-3-4"/><circle cx="9" cy="7" r="4"/>',
  shield:
    '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/><path d="m9 12 2 2 4-4"/>',
  audit:
    '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  refresh:
    '<path d="M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-1l2 6M18 17A7 7 0 0 1 6 18l-2-6"/>',
  brain:
    '<path d="M12 3v18M12 5a4 4 0 0 0-7 3 4 4 0 0 0-1 7 5 5 0 0 0 8 4m0-14a4 4 0 0 1 7 3 4 4 0 0 1 1 7 5 5 0 0 1-8 4M6 9l3 2m9-2-3 2M7 16l2-2m8 2-2-2"/>',
  chart: '<path d="M3 3v18h18M7 14l4-5 4 3 5-7"/>',
  chat: '<path d="M21 11.5a9 9 0 0 1-9.5 9 10 10 0 0 1-4-.9L3 21l1.4-4.5A9 9 0 1 1 21 11.5z"/><path d="M8 11h8M8 15h5"/>',
  pipeline:
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m6-16v16"/>',
  workflow:
    '<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><path d="M9 6h6M6 9v9h9"/>',
  target:
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  report: '<path d="M4 3h11l5 5v13H4zM14 3v6h6M8 17v-4m4 4v-6m4 6v-3"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  plug: '<path d="M8 3v5m8-5v5M5 8h14v4a7 7 0 0 1-14 0zM12 19v3"/>',
  settings:
    '<circle cx="12" cy="12" r="4"/><path d="m9 3-1 3-3 1-2 3 2 2-1 3 3 3 3-1 2 2 3-1 1-3 3-1 1-3-2-2 1-3-3-2-2 1-2-2z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="M12 3 2 21h20zM12 9v5m0 3h.01"/>',
  spark:
    '<path d="m12 2 2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z"/>',
  building:
    '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h2m4 0h2M8 11h2m4 0h2M8 15h2m4 0h2M11 21v-3h2v3"/>',
};
export const groups = [
  [
    "Workspace",
    [
      ["Overview", "grid"],
      ["All leads", "users"],
      ["Verification", "shield"],
      ["Lead audit", "audit"],
      ["Duplicate center", "copy"],
      ["Lead recovery", "refresh"],
    ],
  ],
  [
    "Intelligence",
    [
      ["AI intelligence", "brain"],
      ["Campaign analytics", "chart"],
      ["Conversations", "chat"],
      ["Sales pipeline", "pipeline"],
      ["Automations", "workflow"],
      ["CAPI manager", "target"],
    ],
  ],
  [
    "Management",
    [
      ["Reports", "report"],
      ["Smart alerts", "bell"],
      ["Integrations", "plug"],
      ["Settings", "settings"],
      ["Super admin", "building"],
    ],
  ],
];
