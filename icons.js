/* Icon set — 24×24, stroke-based. Also exported as files in assets/icons/ */
window.ICONS = {
  // --- expensive, in-sewer ---
  insewer: '<svg viewBox="0 0 24 24"><circle cx="12" cy="14" r="7"/><path d="M7 11.5h10M5.6 14h12.8M7 16.5h10"/><path d="M8.5 4.5a5 5 0 0 1 7 0M10.2 6.6a2.4 2.4 0 0 1 3.6 0"/></svg>',
  // --- cheap, above ground ---
  rain: '<svg viewBox="0 0 24 24"><path d="M7 14.5a4 4 0 0 1 .4-8 5 5 0 0 1 9.6 1.3 3.4 3.4 0 0 1-.5 6.7H7Z"/><path d="M8.5 17.5 7.5 20M12.5 17.5l-1 2.5M16.5 17.5l-1 2.5"/></svg>',
  humidity: '<svg viewBox="0 0 24 24"><path d="M12 3.5s-6 6.6-6 10.8a6 6 0 0 0 12 0C18 10.1 12 3.5 12 3.5Z"/><path d="M9.2 15.2a2.9 2.9 0 0 0 2.8 2.6"/></svg>',
  soil: '<svg viewBox="0 0 24 24"><path d="M3 13h18"/><path d="M12 13V8.5"/><path d="M12 9.5c0-2.5 2-4 4.5-4 0 2.5-2 4-4.5 4Z"/><path d="M12 10.5C12 8.5 10.4 7 8 7c0 2 1.6 3.5 4 3.5Z"/><path d="M6 16.5h.01M10 18.5h.01M14 16.5h.01M18 18.5h.01M8 20.5h.01M16 20.5h.01"/></svg>',
  canal: '<svg viewBox="0 0 24 24"><path d="M6 3.5v17"/><path d="M6 6h3M6 9.5h2M6 13h3M6 16.5h2"/><path d="M10.5 13.5c1.2-1 2.3-1 3.5 0s2.3 1 3.5 0 2-1 3-.5"/><path d="M10.5 17.5c1.2-1 2.3-1 3.5 0s2.3 1 3.5 0 2-1 3-.5"/></svg>',
  // --- controllable assets ---
  gate: '<svg viewBox="0 0 24 24"><path d="M4 21V4M20 21V4"/><rect x="6.5" y="9" width="11" height="8" rx="1"/><path d="M12 9V4.5M9.5 6.5 12 4l2.5 2.5"/><path d="M2.5 20.5h19"/></svg>',
  weir: '<svg viewBox="0 0 24 24"><path d="M3 18h6v-6h6v6h6"/><path d="M3 9.5c1.3-1 2.7-1 4 0s2.7 1 4 0"/><path d="M15 15c1.2.8 2.5 2 2.8 3"/><path d="M3 21h18"/></svg>',
  tank: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="6" rx="7" ry="2.5"/><path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6"/><path d="M5 13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5"/></svg>',
  pump: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 12c0-3 1.5-5 4-5M12 12c2.6 1.5 3.5 3.9 2.3 6.1M12 12c-2.6 1.5-5.1 1.2-6.4-1"/><circle cx="12" cy="12" r="1.3"/></svg>',
  // --- layer toggles ---
  pipe: '<svg viewBox="0 0 24 24"><path d="M4 4v8a5 5 0 0 0 10 0 3 3 0 0 1 3-3h3"/><path d="M2.5 4h3M2.5 7h3M18 7.5v3M12.5 13h3"/></svg>',
  sensor: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="2"/><path d="M8.5 9.5a5 5 0 0 0 0 7M15.5 9.5a5 5 0 0 1 0 7M5.6 6.6a9 9 0 0 0 0 12.8M18.4 6.6a9 9 0 0 1 0 12.8"/></svg>',
  flood: '<svg viewBox="0 0 24 24"><path d="M12 3s-4.5 5-4.5 8a4.5 4.5 0 0 0 9 0C16.5 8 12 3 12 3Z"/><path d="M3 18c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0 3 1 4.5 0"/><path d="M3 21.5c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0 3 1 4.5 0"/></svg>',
  // --- forecast ---
  "f-clear": '<svg viewBox="0 0 24 24"><path d="M18.5 14.5A7 7 0 1 1 9.5 5.5a5.5 5.5 0 0 0 9 9Z"/></svg>',
  "f-cloud": '<svg viewBox="0 0 24 24"><path d="M7 17.5a4 4 0 0 1 .4-8 5 5 0 0 1 9.6 1.3 3.4 3.4 0 0 1-.5 6.7H7Z"/></svg>',
  "f-drizzle": '<svg viewBox="0 0 24 24"><path d="M7 13.5a4 4 0 0 1 .4-8 5 5 0 0 1 9.6 1.3 3.4 3.4 0 0 1-.5 6.7H7Z"/><path d="M9 17v1M13 17v1M11 20v1M15 20v1"/></svg>',
  "f-rain": '<svg viewBox="0 0 24 24"><path d="M7 13.5a4 4 0 0 1 .4-8 5 5 0 0 1 9.6 1.3 3.4 3.4 0 0 1-.5 6.7H7Z"/><path d="M8.5 16.5 7 20.5M12.5 16.5 11 20.5M16.5 16.5 15 20.5"/></svg>',
  "f-storm": '<svg viewBox="0 0 24 24"><path d="M7 13.5a4 4 0 0 1 .4-8 5 5 0 0 1 9.6 1.3 3.4 3.4 0 0 1-.5 6.7H7Z"/><path d="m12.5 14-2.5 4h3.5l-2 4"/><path d="M7.5 16.5 6.5 19M17 16.5 16 19"/></svg>',
};
