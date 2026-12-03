import { sovereignOf, factionMembers, effectiveFaction, factionRulerName } from './model.mjs';
import { createFactionShield } from './heraldry.mjs';
import { createTypeIcon, typeName } from './object-types.mjs';
import { decorateLocationMarker, renderLocationLinkSections } from './location-links-ui.mjs';
import { createNobleLifeStatusTag } from './noble-life-status.mjs';
import { orderNobles } from './noble-order.mjs';
import { renderFerryNetwork } from './ferry-routes.mjs';
import { createObjectConditionTag } from './object-condition.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const FAVORITES_KEY = 'gilneas-atlas-favorites-v1';
const MOBILE_QUERY = '(max-width:760px),(max-width:1050px) and (max-height:540px)';
const HOME_BOUNDS = { x: 800, y: 2450, width: 2000, height: 1800 };
const TYPE_NAMES = Object.freeze({ city: 'Город', settlement: 'Поселение', estate: 'Поместье', fortress: 'Крепость', district: 'Квартал', harbor: 'Гавань', forest: 'Лес', mine: 'Шахта', landmark: 'Ориентир', building: 'Здание', resource: 'Ресурс' });
const glyphs = Object.freeze({
  crown: 'M3 7 7 11 12 4 17 11 21 7 19 18H5Z M6 21H18',
  city: 'M3 21V12H8V7H15V12H21V21Z M10 21V16H14V21 M10 10H12 M17 15H18 M5 15H6',
  fortress: 'M3 21V7H6V10H9V7H15V10H18V7H21V21Z M10 21V16H14V21',
  tower: 'M7 21V9L5 7V3H9V5H15V3H19V7L17 9V21Z M10 21V16H14V21 M10 10H14',
  forest: 'M12 2 5 11H8L3 17H10V22H14V17H21L16 11H19Z',
  harbor: 'M12 4V19 M7 8H17 M4 14C4 22 20 22 20 14 M2 15 4 13 6 15 M18 15 20 13 22 15 M10 3A2 2 0 1 0 14 3A2 2 0 1 0 10 3',
  mine: 'M3 21 9 5 15 3 21 21Z M7 21V14L12 10 17 14V21 M10 21V16H14V21',
  building: 'M3 10 12 3 21 10 M5 9V21H19V9 M10 21V15H14V21 M8 12H9 M15 12H16',
  resource: 'M12 2 21 8 18 20 6 20 3 8Z M3 8H21 M8 8 12 20 16 8 M8 8 12 2 16 8',
  shield: 'M4 3H20V12C20 17 16 20 12 22 8 20 4 17 4 12Z M8 8H16 M12 5V17',
  rose: 'M12 6C6 0 2 7 6 11 0 15 6 23 12 18 18 23 24 15 18 11 22 7 18 0 12 6Z M8 12A4 4 0 1 0 16 12A4 4 0 1 0 8 12 M12 10V14 M10 12H14',
  star: 'M12 2 15 9 22 10 17 15 18 22 12 18 6 22 7 15 2 10 9 9Z',
  quill: 'M3 21 7 17 M6 18 8 10 19 2 22 5 14 16Z M8 16 18 6',
  trash: 'M3 6H21 M8 6V3H16V6 M5 6 6 21H18L19 6 M10 10V17 M14 10V17',
  chevron: 'M5 9 12 16 19 9',
});

function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text != null) element.textContent = String(text);
  return element;
}

function icon(name, className = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', glyphs[name] || glyphs.shield);
  svg.append(path);
  return svg;
}

function locationGlyph(location) {
  if (location.capital) return 'crown';
  return { city: 'city', fortress: 'fortress', estate: 'tower', forest: 'forest', harbor: 'harbor', mine: 'mine', settlement: 'building', building: 'building', district: 'city' }[location.type] || 'shield';
}

const casefold = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('ru');
const colorOf = faction => /^#[0-9a-f]{6}$/i.test(faction?.color || '') ? faction.color : '#b39467';
const unknownAffiliation = location => location.provenance?.affiliationStatus === 'unknown' ||
  (location.faction == null && location.provenance?.confidence === 'reconstruction' && location.provenance?.affiliationStatus !== 'independent');

// Rank direct Gilneas children only; never alter canonical parent links.
const GILNEAS_FIRST = ['greymane', 'godfrey', 'crowley', 'raft', 'ashbury', 'walden', 'darkboar', 'evermont'];
const GILNEAS_LAST = ['hunter-order', 'harvest-witches', 'tidesages', 'underground'];
function orderedSiblings(factions, parent) {
  const siblings = factions.filter(faction => (faction.parent ?? null) === parent);
  if (parent !== 'gilneas') return siblings;
  const rank = id => {
    const first = GILNEAS_FIRST.indexOf(id);
    if (first !== -1) return first;
    const last = GILNEAS_LAST.indexOf(id);
    return last === -1 ? GILNEAS_FIRST.length : GILNEAS_FIRST.length + 1 + last;
  };
  return siblings.sort((a, b) => rank(a.id) - rank(b.id));
}


/** Wire the static atlas DOM. Data and editing remain with the parent. */
export function initUI(context) {
  const dom = Object.fromEntries(Array.from(document.querySelectorAll('[id]'), node => [node.id, node]));
  const body = document.body;
  const viewport = dom.viewport;
  const world = dom.world;
  const dossierHeader = dom.dossier.querySelector('.dossier-head');
  const dossierHeaderLabel = make('span', 'dossier-header-label');
  const dossierHeaderName = make('span', 'dossier-header-name');
  dom['dossier-type'].before(dossierHeaderLabel);
  dossierHeaderLabel.append(dom['dossier-type'], dossierHeaderName);
  const mobileMedia = window.matchMedia(MOBILE_QUERY);
  let mobile = mobileMedia.matches;
  let initialized = false;
  let selectedFaction = null;
  let nobleFaction = '';
  let tab = 'all';
  let mapInteraction = null;
  const groupOpen = new Map();
  let navigationSearching = false;
  let groupsFolded = false;
  let lastSelectedId = null;
  let lastDossierId = null;
  let drag = null;
  const pointers = new Map();
  let pinch = null;
  let suppressMapClick = false;
  let flightFrame = 0;
  let flightGeneration = 0;
  let camera = { x: 0, y: 0, scale: 1 };
  const panels = { navigation: !mobile, layers: !mobile, dossier: false };
  const favorites = new Set();
  try {
    const saved = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]');
    if (Array.isArray(saved)) saved.filter(id => typeof id === 'string').forEach(id => favorites.add(id));
  } catch { /* Favorites are optional, including in storage-restricted browsers. */ }

  const data = () => context.getData();
  const selected = () => data().locations.find(location => location.id === context.getSelectedId());
  const factionMap = () => new Map(data().factions.map(faction => [faction.id, faction]));
  const includedFactions = () => selectedFaction == null ? null : new Set(factionMembers(data().factions, selectedFaction));
  const viewRect = () => viewport.getBoundingClientRect();
  const tooltip = dom['marker-tooltip'] || make('div', 'marker-tooltip');
  const nobleControls = make('div', 'noble-registry-controls');
  const nobleFilter = make('select', 'noble-faction-filter');
  nobleFilter.id = 'noble-faction-filter';
  nobleFilter.setAttribute('aria-label', 'Фильтр знати по державе или дому');
  const createNoble = make('button', 'noble-create', 'Добавить персону');
  createNoble.type = 'button';
  createNoble.id = 'noble-create';
  nobleControls.append(nobleFilter, createNoble);
  dom['location-list'].before(nobleControls);
  nobleFilter.addEventListener('change', () => { nobleFaction = nobleFilter.value; renderNavigation(); });
  createNoble.addEventListener('click', () => {
    if (body.classList.contains('edit-mode')) context.onCreateNoble?.();
  });
  tooltip.id = 'marker-tooltip';
  tooltip.classList.add('marker-tooltip');
  tooltip.setAttribute('role', 'tooltip');
  tooltip.hidden = true;
  tooltip.style.position = 'absolute';
  tooltip.style.pointerEvents = 'none';
  viewport.append(tooltip);
  let tooltipMarker = null;

  function hideMarkerTooltip() {
    tooltip.hidden = true;
    tooltipMarker?.removeAttribute('aria-describedby');
    tooltipMarker = null;
  }

  function positionSelectedLabel() {
    const label = dom.markers.querySelector('.map-marker.selected .marker-label');
    if (!label) return;
    const rect = viewRect(), margin = 8;
    label.style.maxWidth = `${Math.max(1, rect.width - margin * 2)}px`;
    label.style.setProperty('--selected-label-x', '0px');
    label.style.setProperty('--selected-label-y', '0px');
    const box = label.getBoundingClientRect();
    const left = Math.max(rect.left + margin, Math.min(rect.right - margin - box.width, box.left));
    const top = Math.max(rect.top + margin, Math.min(rect.bottom - margin - box.height, box.top));
    label.style.setProperty('--selected-label-x', `${left - box.left}px`);
    label.style.setProperty('--selected-label-y', `${top - box.top}px`);
  }

  function showMarkerTooltip(marker, location) {
    hideMarkerTooltip();
    if (marker.disabled || location.id === context.getSelectedId() || mapInteraction || pointers.size || viewport.classList.contains('dragging')) return;
    tooltipMarker = marker;
    const factions = factionMap();
    const faction = factions.get(location.faction);
    const sovereign = faction ? factions.get(sovereignOf(data().factions, faction.id)) : null;
    const description = location.shortDescription || String(location.description || '').match(/^[\s\S]*?(?:[.!?](?=\s|$)|$)/)?.[0] || '';
    const unknown = unknownAffiliation(location);
    tooltip.style.setProperty('--tooltip-color', colorOf(faction));
    tooltip.replaceChildren(make('div', 'tooltip-title', location.name), make('p', 'tooltip-description', description),
      make('div', 'tooltip-faction', faction?.name || (unknown ? 'Принадлежность не установлена' : 'Без державы')),
      make('div', 'tooltip-sovereign', `Подданство: ${sovereign?.name || (unknown ? 'Не установлено' : 'Независимое владение')}`));
    const rect = viewRect(), anchor = marker.getBoundingClientRect();
    const margin = 8, gap = 10;
    tooltip.style.maxWidth = `${Math.max(1, Math.min(320, rect.width - margin * 2))}px`;
    tooltip.style.maxHeight = `${Math.max(1, rect.height - margin * 2)}px`;
    tooltip.style.overflowWrap = 'anywhere';
    tooltip.style.overflow = 'hidden';
    tooltip.style.left = '0px';
    tooltip.style.top = '0px';
    tooltip.hidden = false;
    const box = tooltip.getBoundingClientRect();
    let x = anchor.right - rect.left + gap;
    if (x + box.width > rect.width - margin) x = anchor.left - rect.left - gap - box.width;
    const y = Math.min(rect.height - box.height - margin, anchor.top - rect.top);
    tooltip.style.left = `${Math.max(margin, Math.min(rect.width - box.width - margin, x))}px`;
    tooltip.style.top = `${Math.max(margin, y)}px`;
    marker.setAttribute('aria-describedby', tooltip.id);
  }

  function availableRect() {
    const rect = viewRect();
    let left = 24, top = 24, right = rect.width - 24, bottom = rect.height - 24;
    for (const name of ['navigation', 'layers', 'dossier']) {
      const panel = dom[name];
      if (panel.hidden) continue;
      const box = panel.getBoundingClientRect();
      if (mobile && box.width > rect.width * 0.7) bottom = Math.min(bottom, box.top - rect.top - 20);
      else if (name === 'navigation') left = Math.max(left, box.right - rect.left + 24);
      else right = Math.min(right, box.left - rect.left - 24);
    }
    if (right - left < 120) { left = 24; right = rect.width - 24; }
    if (bottom - top < 90) { top = 12; bottom = Math.max(102, rect.height * 0.35); }
    return { x: left, y: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
  }

  function constrained(next) {
    const rect = viewRect();
    const meta = data().meta;
    const minimum = Math.min(rect.width / meta.width, rect.height / meta.height) * 0.55;
    const scale = Math.min(4, Math.max(minimum, next.scale));
    const marginX = Math.max(160, rect.width * 0.35);
    const marginY = Math.max(160, rect.height * 0.35);
    const minX = rect.width - meta.width * scale - marginX;
    const minY = rect.height - meta.height * scale - marginY;
    return { x: Math.min(marginX, Math.max(minX, next.x)), y: Math.min(marginY, Math.max(minY, next.y)), scale };
  }

  function syncMarkerZoomVisibility() {
    const opacity = camera.scale <= 0.4 + Number.EPSILON ? 0 : Math.min(1, (camera.scale - 0.4) / 0.1);
    world.style.setProperty('--detail-marker-opacity', String(opacity));
    world.classList.toggle('detail-markers-hidden', opacity === 0);
    for (const marker of dom.markers.children) {
      marker.disabled = opacity === 0 && !marker.classList.contains('location-container');
    }
  }

  function applyCamera(next) {
    hideMarkerTooltip();
    camera = constrained(next);
    world.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`;
    world.style.setProperty('--inverse-scale', String(1 / camera.scale));
    syncMarkerZoomVisibility();
    dom['zoom-status'].textContent = `${Math.round(camera.scale * 100)}%`;
    positionSelectedLabel();
  }

  function cancelFlight() {
    flightGeneration += 1;
    if (flightFrame) cancelAnimationFrame(flightFrame);
    flightFrame = 0;
  }

  function flyTo(next, animate = true) {
    cancelFlight();
    const target = constrained(next);
    if (!animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { applyCamera(target); return; }
    const start = { ...camera };
    const generation = flightGeneration;
    let started = null;
    const tick = timestamp => {
      if (generation !== flightGeneration) return;
      started ??= timestamp;
      const elapsed = Math.min(1, (timestamp - started) / 430);
      const eased = 1 - (1 - elapsed) ** 3;
      applyCamera({ x: start.x + (target.x - start.x) * eased, y: start.y + (target.y - start.y) * eased,
        scale: start.scale * (target.scale / start.scale) ** eased });
      if (elapsed < 1) flightFrame = requestAnimationFrame(tick);
      else { flightFrame = 0; applyCamera(target); }
    };
    flightFrame = requestAnimationFrame(tick);
  }

  function frame(bounds, animate) {
    const area = availableRect();
    const scale = Math.min(area.width / bounds.width, area.height / bounds.height) * 0.94;
    flyTo({ x: area.x + area.width / 2 - (bounds.x + bounds.width / 2) * scale,
      y: area.y + area.height / 2 - (bounds.y + bounds.height / 2) * scale, scale }, animate);
  }

  function home(animate = true) { frame(data().meta.homeBounds || HOME_BOUNDS, animate); }
  function fit(animate = true) { frame({ x: 0, y: 0, width: data().meta.width, height: data().meta.height }, animate); }
  function zoom(factor) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    cancelFlight();
    const area = availableRect();
    const x = area.x + area.width / 2, y = area.y + area.height / 2;
    const scale = constrained({ ...camera, scale: camera.scale * factor }).scale;
    applyCamera({ x: x - (x - camera.x) * scale / camera.scale,
      y: y - (y - camera.y) * scale / camera.scale, scale });
  }
  function focusLocation(id, animate = true) {
    const location = data().locations.find(item => item.id === id);
    if (!location) return;
    const area = availableRect();
    const scale = 1;
    flyTo({ x: area.x + area.width / 2 - location.x * scale,
      y: area.y + area.height / 2 - location.y * scale, scale }, animate);
  }
  function toMap(clientX, clientY) {
    const rect = viewRect();
    return [(clientX - rect.left - camera.x) / camera.scale, (clientY - rect.top - camera.y) / camera.scale];
  }
  function getCamera() { return { ...camera }; }
  function refreshViewport() {
    cancelFlight();
    document.documentElement.style.setProperty('--app-height', `${window.visualViewport?.height || window.innerHeight}px`);
    applyCamera(camera);
  }

  function syncPanels() {
    dom.navigation.hidden = !panels.navigation;
    dom.layers.hidden = !panels.layers || panels.dossier;
    dom.dossier.hidden = !panels.dossier || !selected();
    body.classList.toggle('nav-hidden', dom.navigation.hidden);
    body.classList.toggle('layers-hidden', dom.layers.hidden);
    body.classList.toggle('dossier-open', !dom.dossier.hidden);
    dom['nav-open'].hidden = mobile || !dom.navigation.hidden;
    if (dom['layers-open']) {
      dom['layers-open'].hidden = mobile || !dom.layers.hidden;
      dom['layers-open'].setAttribute('aria-expanded', String(!dom.layers.hidden));
      dom['layers-open'].setAttribute('aria-controls', 'layers');
    }
    for (const name of ['navigation', 'layers', 'dossier']) {
      body.classList.toggle(`mobile-panel-${name}`, mobile && !dom[name].hidden);
      dom[name].setAttribute('aria-hidden', String(dom[name].hidden));
      const button = dom[name === 'navigation' ? 'mobile-nav' : `mobile-${name}`];
      button.classList.toggle('active', !dom[name].hidden);
      button.setAttribute('aria-pressed', String(!dom[name].hidden));
    }
    positionSelectedLabel();
  }
  function setPanel(name, open) {
    if (!Object.hasOwn(panels, name)) return;
    if (name === 'dossier' && !selected()) open = false;
    if (mobile && open) for (const key of Object.keys(panels)) panels[key] = false;
    if (name === 'layers' && open) panels.dossier = false;
    panels[name] = Boolean(open);
    syncPanels();
  }
  function setMapInteraction(callback) {
    hideMarkerTooltip();
    mapInteraction = typeof callback === 'function' ? callback : null;
    body.classList.toggle('map-editing', Boolean(mapInteraction));
  }

  function unfoldDossier() {
    dom['dossier-body'].hidden = false;
    dom.dossier.classList.remove('folded');
    dom['dossier-fold'].setAttribute('aria-expanded', 'true');
    dom['dossier-fold'].setAttribute('aria-label', 'Свернуть досье');
  }

  function selectLocation(id) {
    hideMarkerTooltip();
    context.onSelect(id);
    unfoldDossier();
    setPanel('dossier', true);
    focusLocation(id);
  }

  viewport.style.touchAction = 'none';
  for (const type of ['dragstart', 'selectstart']) viewport.addEventListener(type, event => event.preventDefault());
  viewport.addEventListener('wheel', event => {
    event.preventDefault();
    cancelFlight();
    const rect = viewRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
    const factor = Math.exp(-Math.max(-1200, Math.min(1200, event.deltaY * units)) * 0.002);
    const scale = constrained({ ...camera, scale: camera.scale * factor }).scale;
    applyCamera({ x: x - (x - camera.x) * scale / camera.scale,
      y: y - (y - camera.y) * scale / camera.scale, scale });
  }, { passive: false });
  function pinchGeometry() {
    const [first, second] = [...pointers.values()];
    return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2,
      distance: Math.max(1, Math.hypot(first.x - second.x, first.y - second.y)) };
  }
  function beginPinch() {
    const geometry = pinchGeometry();
    pinch = { ...geometry, anchor: toMap(geometry.x, geometry.y), scale: camera.scale };
    suppressMapClick = true;
    if (drag) drag.moved = true;
  }
  viewport.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.has(event.pointerId)) return;
    hideMarkerTooltip();
    cancelFlight();
    if (!pointers.size) suppressMapClick = false;
    const capture = event.target.closest('.map-marker') || viewport;
    capture.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, capture });
    if (pointers.size === 1) {
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, camera: { ...camera }, moved: false,
        canPan: !mapInteraction || event.altKey || event.metaKey };
    } else beginPinch();
    event.preventDefault();
  });
  viewport.addEventListener('pointermove', event => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (pointers.size >= 2 && pinch) {
      const geometry = pinchGeometry();
      const rect = viewRect();
      const scale = constrained({ ...camera, scale: pinch.scale * geometry.distance / pinch.distance }).scale;
      applyCamera({ x: geometry.x - rect.left - pinch.anchor[0] * scale,
        y: geometry.y - rect.top - pinch.anchor[1] * scale, scale });
      viewport.classList.add('dragging');
      suppressMapClick = true;
    } else if (drag && drag.id === event.pointerId) {
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      drag.moved ||= Math.hypot(dx, dy) > 4;
      if (drag.moved && (drag.canPan || event.altKey || event.metaKey)) {
        viewport.classList.add('dragging');
        applyCamera({ ...drag.camera, x: drag.camera.x + dx, y: drag.camera.y + dy });
      }
    }
    event.preventDefault();
  });
  const endDrag = event => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    suppressMapClick ||= Boolean(pinch || drag?.moved || event.type === 'pointercancel');
    pointers.delete(event.pointerId);
    if (pointer.capture.hasPointerCapture(event.pointerId)) pointer.capture.releasePointerCapture(event.pointerId);
    pinch = null;
    if (pointers.size >= 2) beginPinch();
    else if (pointers.size === 1) {
      const [id, remaining] = [...pointers.entries()][0];
      drag = { id, x: remaining.x, y: remaining.y, camera: { ...camera }, moved: true,
        canPan: !mapInteraction || event.altKey || event.metaKey };
    } else {
      drag = null;
      viewport.classList.remove('dragging');
    }
  };
  viewport.addEventListener('pointerup', endDrag);
  viewport.addEventListener('pointercancel', endDrag);
  viewport.addEventListener('click', event => {
    if (suppressMapClick && event.detail !== 0) { event.preventDefault(); event.stopImmediatePropagation(); }
    else if (mapInteraction) {
      event.preventDefault();
      event.stopImmediatePropagation();
      mapInteraction(toMap(event.clientX, event.clientY), event);
    }
  }, true);
  viewport.addEventListener('click', event => {
    if (event.defaultPrevented || mapInteraction || suppressMapClick || event.button !== 0 || event.altKey || event.metaKey) return;
    if (event.target.closest('.map-marker, button, input, select, textarea, summary, a, label, [role="button"], [contenteditable]:not([contenteditable="false"])')) return;
    context.onClearSelection?.();
  });
  viewport.addEventListener('dblclick', event => {
    if (!mapInteraction || suppressMapClick || event.altKey || event.metaKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    mapInteraction(toMap(event.clientX, event.clientY), event);
  }, true);

  function renderNavigation() {
    if (!navigationSearching) {
      for (const node of dom['location-list'].querySelectorAll('details[data-collapse-key]')) groupOpen.set(node.dataset.collapseKey, node.open);
    }
    const snapshot = data();
    const factions = factionMap();
    const query = casefold(dom.search.value).trim();
    navigationSearching = Boolean(query);
    const restoreCollapse = (node, key) => {
      node.dataset.collapseKey = key;
      node.open = query ? true : groupOpen.get(key) ?? !groupsFolded;
      node.addEventListener('toggle', () => {
        if (node.isConnected && !query && !navigationSearching) groupOpen.set(key, node.open);
      });
    };
    for (const [id, name] of [['filter-all', 'all'], ['filter-favorites', 'favorites'], ['filter-nobles', 'nobles']]) {
      dom[id].classList.toggle('active', tab === name);
      dom[id].setAttribute('aria-pressed', String(tab === name));
    }
    nobleControls.hidden = tab !== 'nobles';
    if (tab === 'nobles') {
      const ordered = [];
      const visit = (parent, depth) => {
        for (const faction of orderedSiblings(snapshot.factions, parent)) {
          ordered.push([faction, depth]);
          visit(faction.id, depth + 1);
        }
      };
      visit(null, 0);
      if (nobleFaction && nobleFaction !== '__none__' && !factions.has(nobleFaction)) nobleFaction = '';
      const options = [new Option('Все державы и дома', ''), ...ordered.map(([faction, depth]) =>
        new Option(`${'— '.repeat(depth)}${faction.name}`, faction.id)), new Option('Без дома', '__none__')];
      nobleFilter.replaceChildren(...options);
      nobleFilter.value = nobleFaction;
      createNoble.hidden = !body.classList.contains('edit-mode') || typeof context.onCreateNoble !== 'function';
      const includedNobleFactions = nobleFaction && nobleFaction !== '__none__'
        ? new Set(factionMembers(snapshot.factions, nobleFaction)) : null;
      const houseName = noble => factions.get(noble.house)?.name || noble.house;
      const nobles = orderNobles(snapshot).filter(noble =>
        (nobleFaction !== '__none__' || noble.house == null || noble.house === '') &&
        (!includedNobleFactions || includedNobleFactions.has(noble.house)) &&
        (!query || casefold([noble.name, noble.title, houseName(noble), noble.owner].join(' ')).includes(query)));
      dom['location-list'].replaceChildren(...nobles.map(noble => {
        const row = make('button', 'noble-row');
        row.type = 'button';
        row.dataset.nobleId = noble.id;
        const label = make('span');
        const name = make('span', 'noble-row-heading');
        name.append(make('span', 'noble-row-name', noble.name), createNobleLifeStatusTag(noble));
        label.append(name, make('small', '', [noble.title, houseName(noble)].filter(Boolean).join(' · ')));
        if (factions.has(noble.house)) row.append(createFactionShield(snapshot, noble.house));
        row.append(label);
        row.addEventListener('click', () => context.onShowNoble?.(noble.id));
        return row;
      }));
      dom['result-count'].textContent = `${nobles.length} ${nobles.length === 1 ? 'персона' : nobles.length >= 2 && nobles.length <= 4 ? 'персоны' : 'персон'}`;
      dom['fold-groups'].hidden = true;
      return;
    }
    dom['fold-groups'].hidden = false;
    const included = includedFactions();
    const rows = snapshot.locations.filter(location => (!included || included.has(location.faction)) && (tab !== 'favorites' || favorites.has(location.id)) &&
      (!query || casefold([location.name, location.owner, location.house, location.englishName, ...(location.aliases || []), factions.get(location.faction)?.name, factionRulerName(snapshot, factions.get(location.faction))].join(' ')).includes(query)));
    const objectRows = snapshot.locations.flatMap(location => (location.objects || [])
      .filter(object => Object.hasOwn(object, 'faction') && (!included || included.has(object.faction)) &&
        (tab !== 'favorites' || favorites.has(location.id)) && (!query || casefold([object.name, object.owner,
          object.description, location.name, factions.get(object.faction)?.name].join(' ')).includes(query)))
      .map(object => ({ location, object })));
    const nodes = new Map(snapshot.factions.map(faction => [faction.id, { id: faction.id, faction, locations: [], objects: [], children: [] }]));
    const roots = [];
    for (const node of nodes.values()) {
      const parent = nodes.get(node.faction.parent);
      (parent ? parent.children : roots).push(node);
    }
    const gilneas = nodes.get('gilneas');
    if (gilneas) gilneas.children = orderedSiblings(snapshot.factions, 'gilneas').map(faction => nodes.get(faction.id));
    const unassigned = { id: null, affiliation: 'independent', faction: null, locations: [], objects: [], children: [] };
    const unknown = { id: null, affiliation: 'unknown', faction: null, locations: [], objects: [], children: [] };
    roots.push(unassigned, unknown);
    for (const location of rows) (nodes.get(location.faction) || (unknownAffiliation(location) ? unknown : unassigned)).locations.push(location);
    for (const entry of objectRows) (nodes.get(entry.object.faction) || unassigned).objects.push(entry);
    const countLocations = node => node.locations.length + node.children.reduce((total, child) => total + countLocations(child), 0);
    const countObjects = node => node.objects.length + node.children.reduce((total, child) => total + countObjects(child), 0);
    const makeLocationRow = location => {
      const row = make('button', 'location-row');
      row.type = 'button';
      row.dataset.locationId = location.id;
      row.classList.toggle('active', location.id === context.getSelectedId());
      const copy = make('span', 'row-copy');
      copy.append(make('span', 'row-name', location.name), make('small', 'location-type', typeName(location.type)));
      const condition = createObjectConditionTag(location);
      if (condition) copy.append(condition);
      const marks = make('span', 'row-marks');
      if (location.capital) { const crown = make('span', 'row-capital'); crown.append(icon('crown')); marks.append(crown); }
      if (favorites.has(location.id)) marks.append(icon('star', 'row-favorite'));
      row.append(copy, marks);
      row.addEventListener('click', () => selectLocation(location.id));
      return row;
    };
    const makeGroup = node => {
      const count = countLocations(node);
      const objectCount = countObjects(node);
      if (!count && !objectCount) return null;
      const group = make('details', 'group faction-tree');
      restoreCollapse(group, JSON.stringify(['faction', node.id, node.affiliation ?? null]));
      if (node.id != null) group.dataset.factionId = node.id;
      else group.dataset.affiliation = node.affiliation;
      group.dataset.locationCount = count;
      group.dataset.objectCount = objectCount;
      group.style.setProperty('--faction-color', colorOf(node.faction));
      const summary = make('summary');
      const ruler = factionRulerName(snapshot, node.faction);
      const junior = ruler && factions.get(node.faction?.parent)?.parent != null;
      const heading = make('span', 'group-heading');
      if (node.faction) heading.append(createFactionShield(snapshot, node.id));
      heading.append(make('span', 'group-name', junior ? ruler : node.faction?.name || (node.affiliation === 'unknown' ? 'Принадлежность не установлена' : 'Без державы')));
      if (junior) heading.append(make('small', 'group-house-name', node.faction.name));
      summary.append(heading, make('span', 'group-count', count), icon('chevron', 'chevron'));
      if (objectCount) {
        const objectTotal = make('small', 'group-object-count', objectCount);
        objectTotal.setAttribute('aria-label', `Объекты: ${objectCount}`);
        summary.append(objectTotal);
      }
      group.append(summary);
      if (node.locations.length) {
        const category = make('details', 'registry-category');
        category.dataset.categoryId = 'locations';
        restoreCollapse(category, JSON.stringify(['category', node.id, node.affiliation ?? null, 'locations']));
        const heading = make('summary');
        heading.append(make('span', 'category-name', 'Владения'), make('span', 'category-count', node.locations.length), icon('chevron', 'chevron'));
        node.locations.sort((a, b) => Number(Boolean(b.capital)) - Number(Boolean(a.capital)) || a.name.localeCompare(b.name, 'ru'));
        category.append(heading, ...node.locations.map(makeLocationRow));
        group.append(category);
      }
      if (node.objects.length) {
        const category = make('details', 'registry-category');
        category.dataset.categoryId = 'objects';
        restoreCollapse(category, JSON.stringify(['category', node.id, node.affiliation ?? null, 'objects']));
        const heading = make('summary');
        heading.append(make('span', 'category-name', 'Объекты'), make('span', 'category-count', node.objects.length), icon('chevron', 'chevron'));
        category.append(heading);
        node.objects.sort((a, b) => a.object.name.localeCompare(b.object.name, 'ru'));
        for (const { location, object } of node.objects) {
          const row = make('button', 'object-row');
          row.type = 'button';
          row.dataset.locationId = location.id;
          row.dataset.objectId = object.id;
          row.append(make('span', 'row-name', object.name), make('small', '', location.name));
          row.addEventListener('click', () => {
            selectLocation(location.id);
            const card = [...dom['dossier-objects'].querySelectorAll('.object-card')].find(item => item.dataset.objectId === object.id);
            if (card) { card.open = true; card.scrollIntoView({ block: 'nearest' }); }
          });
          category.append(row);
        }
        group.append(category);
      }
      const children = node.children.map(makeGroup).filter(Boolean);
      if (children.length) {
        const branch = make('div', 'faction-children');
        branch.append(...children);
        group.append(branch);
      }
      return group;
    };
    const fragment = document.createDocumentFragment();
    fragment.append(...roots.map(makeGroup).filter(Boolean));
    dom['location-list'].replaceChildren(fragment);
    updateFoldControl();
    dom['result-count'].textContent = `${rows.length} ${rows.length === 1 ? 'владение' : rows.length >= 2 && rows.length <= 4 ? 'владения' : 'владений'}`;
    if (objectRows.length) dom['result-count'].append(document.createTextNode(` · Объекты: ${objectRows.length}`));
  }

  function renderMarkers() {
    const factions = factionMap();
    const included = includedFactions();
    const fragment = document.createDocumentFragment();
    for (const location of data().locations) {
      const marker = make('button', 'map-marker');
      marker.type = 'button';
      marker.dataset.locationId = location.id;
      marker.setAttribute('aria-label', location.name);
      marker.addEventListener('mouseenter', () => showMarkerTooltip(marker, location));
      marker.addEventListener('focus', () => showMarkerTooltip(marker, location));
      marker.addEventListener('mouseleave', hideMarkerTooltip);
      marker.addEventListener('blur', hideMarkerTooltip);
      marker.style.left = `${location.x}px`;
      marker.style.top = `${location.y}px`;
      marker.style.setProperty('--marker-color', colorOf(factions.get(location.faction)));
      marker.classList.toggle('capital', Boolean(location.capital));
      marker.classList.toggle('ferry-marker', location.type === 'ferry');
      marker.classList.toggle('selected', location.id === context.getSelectedId());
      marker.classList.toggle('dimmed', Boolean(included && !included.has(location.faction) && location.id !== context.getSelectedId()));
      const symbol = location.capital || Object.hasOwn(TYPE_NAMES, location.type)
        ? icon(locationGlyph(location)) : createTypeIcon(location.type);
      marker.append(symbol, make('span', 'marker-label', location.name));
      decorateLocationMarker(marker, location);
      marker.addEventListener('click', () => selectLocation(location.id));
      fragment.append(marker);
    }
    dom.markers.replaceChildren(fragment);
    syncMarkerZoomVisibility();
    positionSelectedLabel();
  }

  function renderLayers() {
    const snapshot = data();
    const factions = factionMap();
    const included = includedFactions();
    const ordered = [];
    const visit = (parent, depth) => {
      for (const faction of orderedSiblings(snapshot.factions, parent)) {
        ordered.push([faction, depth]);
        visit(faction.id, depth + 1);
      }
    };
    visit(null, 0);
    dom['faction-list'].replaceChildren(...ordered.map(([faction, depth]) => {
      const row = make('button', `faction-row${depth ? ' vassal' : ''}`);
      row.type = 'button';
      row.dataset.factionId = faction.id;
      row.style.setProperty('--faction-depth', String(depth));
      row.style.setProperty('--faction-color', colorOf(faction));
      row.classList.toggle('active', selectedFaction === faction.id);
      row.setAttribute('aria-pressed', String(selectedFaction === faction.id));
      const name = make('span', 'faction-name', faction.name);
      row.append(createFactionShield(snapshot, faction.id), name);
      if (depth) {
        const parent = factions.get(faction.parent);
        const badge = make('small', 'faction-parent', parent?.name);
        badge.style.display = 'inline';
        badge.title = `Сюзерен: ${parent?.name || ''}`;
        row.append(badge);
      }
      row.addEventListener('click', () => { selectedFaction = selectedFaction === faction.id ? null : faction.id; render(); });
      return row;
    }));
    dom['faction-clear'].hidden = selectedFaction == null;
    const visible = dom['show-territories']?.checked ?? true;
    if (typeof context.onRenderTerritories === 'function') {
      context.onRenderTerritories({ visible, selectedFaction, includedFactions: included ? [...included] : null });
    } else {
      const territories = document.createDocumentFragment();
      for (const territory of snapshot.territories || []) {
        const polygon = document.createElementNS(SVG_NS, 'polygon');
        polygon.dataset.territoryId = territory.id;
        polygon.setAttribute('points', territory.points.map(point => point.join(',')).join(' '));
        polygon.setAttribute('fill', colorOf(factions.get(territory.faction)));
        polygon.setAttribute('stroke', colorOf(factions.get(territory.faction)));
        polygon.setAttribute('fill-opacity', '0.15');
        polygon.setAttribute('stroke-opacity', '0.55');
        polygon.setAttribute('opacity', included && !included.has(territory.faction) ? '0.12' : '1');
        territories.append(polygon);
      }
      dom['territory-layer'].replaceChildren(territories);
      dom['territory-layer'].toggleAttribute('hidden', !visible);
    }
    world.classList.toggle('show-labels', dom['show-labels']?.checked ?? false);
  }

  function citationIds(record) {
    return [...new Set([...(record?.provenance?.sources || []), ...(record?.sources || [])])];
  }

  function safeUrl(source) {
    for (const value of [source?.url, source?.canonicalUrl]) {
      if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) continue;
      try {
        const url = new URL(value);
        if (url.protocol === 'http:' || url.protocol === 'https:') return value;
      } catch { /* Untrusted source URLs stay plain text. */ }
    }
    return null;
  }

  function sourceLink(source, label) {
    const url = safeUrl(source);
    const node = make(url ? 'a' : 'span', 'source-citation', label);
    node.dataset.sourceId = String(source.id);
    if (url) {
      node.setAttribute('href', url);
      node.target = '_blank';
      node.rel = 'noopener noreferrer';
      node.title = String(source.title || url);
    }
    return node;
  }

  function appendCitations(target, record, sources) {
    for (const id of citationIds(record)) {
      const source = sources.get(id);
      if (!source) continue;
      target.append(document.createTextNode(' '), sourceLink(source.record, `[${source.number}]`));
    }
  }

  function renderDossier() {
    const location = selected();
    if (!location) {
      renderLocationLinkSections({ snapshot: data(), locationId: null, onSelect: selectLocation, body: dom['dossier-body'] });
      syncPanels(); return;
    }
    const factions = factionMap();
    const faction = factions.get(location.faction);
    const sovereign = faction ? factions.get(sovereignOf(data().factions, faction.id)) : null;
    const sameLocation = lastDossierId === location.id;
    const openObjects = new Set([...dom['dossier-objects'].querySelectorAll('details[open]')].map(node => node.dataset.objectId));
    const allSources = new Map((data().sources || []).map(source => [source.id, source]));
    const cited = new Map();
    for (const record of [location, ...(location.objects || [])]) {
      for (const id of citationIds(record)) if (allSources.has(id) && !cited.has(id)) cited.set(id, { record: allSources.get(id), number: typeof id === 'number' ? id : data().sources.findIndex(source => source.id === id) + 1 });
    }
    dom.dossier.style.setProperty('--dossier-faction-color', colorOf(faction));
    dom['dossier-faction'].style.color = 'var(--dossier-faction-color)';
    dom['dossier-type'].textContent = typeName(location.type);
    dossierHeaderName.textContent = location.name;
    dossierHeaderLabel.title = `${dom['dossier-type'].textContent} · ${location.name}`;
    dossierHeader.title = dossierHeaderLabel.title;
    dom['dossier-title'].textContent = location.name;
    dom['dossier-subtitle'].textContent = location.capital ? 'Столица' : typeName(location.type);
    const condition = createObjectConditionTag(location);
    if (condition) dom['dossier-subtitle'].append(document.createTextNode(' '), condition);
    const unknown = unknownAffiliation(location);
    dom['dossier-faction'].textContent = faction?.name || (unknown ? 'Принадлежность не установлена' : 'Без державы');
    dom['dossier-sovereign'].textContent = sovereign?.name || (unknown ? 'Не установлено' : 'Независимое владение');
    dom['dossier-owner'].textContent = location.owner || 'Не установлен';
    dom['dossier-favorite'].setAttribute('aria-pressed', String(favorites.has(location.id)));
    dom['dossier-favorite'].setAttribute('aria-label', favorites.has(location.id) ? 'Убрать из избранного' : 'В избранное');
    dom['dossier-description'].textContent = location.description || '';
    dom['dossier-description'].style.whiteSpace = 'pre-wrap';
    dom['dossier-seal'].replaceChildren(createFactionShield(data(), location.faction));
    dom['dossier-seal'].setAttribute('aria-hidden', 'true');
    const provenance = dom['dossier-provenance'];
    provenance.replaceChildren();
    appendCitations(provenance, location, cited);
    const wowpediaUrl = safeUrl({ url: location.wowpediaUrl });
    if (wowpediaUrl) {
      const link = make('a', 'wowpedia-link', 'Wowpedia');
      link.href = wowpediaUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      provenance.append(link);
    }
    provenance.hidden = !provenance.childNodes.length;

    dom['dossier-objects'].replaceChildren(...(location.objects || []).map(object => {
      const card = make('details', 'object-card');
      card.dataset.objectId = object.id;
      card.open = sameLocation && openObjects.has(object.id);
      const objectFaction = factions.get(effectiveFaction(location, object));
      const objectAffiliation = objectFaction?.name || (!Object.hasOwn(object, 'faction') && unknown ? 'Принадлежность не установлена' : 'Независимый объект');
      card.style.setProperty('--object-color', colorOf(objectFaction));
      const summary = make('summary');
      const symbol = make('span', 'object-icon');
      symbol.append(createTypeIcon(object.type));
      const badge = make('small', 'object-faction-badge', objectAffiliation);
      badge.style.color = 'var(--object-color)';
      const badges = make('span', 'object-badges');
      badges.append(badge);
      const condition = createObjectConditionTag(object);
      if (condition) badges.append(condition);
      const owner = typeof object.owner === 'string' ? object.owner.trim() : '';
      if (owner) badges.append(make('small', 'object-owner-badge', owner));
      const heading = make('span', 'object-heading');
      heading.append(make('span', 'object-title', object.name), badges);
      summary.append(symbol, heading, icon('chevron', 'chevron'));
      card.append(summary);
      if (object.description) card.append(make('p', 'object-description', object.description));
      if (object.type === 'resource' && object.amount != null && String(object.amount).length) card.append(make('p', 'amount', `Запас: ${object.amount}`));
      if (object.modifiers?.length) {
        const modifiers = make('ul', 'modifiers');
        for (const modifier of object.modifiers) {
          const item = make('li', `modifier ${modifier.kind === 'penalty' ? 'penalty' : 'bonus'}`, modifier.text);
          item.dataset.modifierId = modifier.id;
          modifiers.append(item);
        }
        card.append(modifiers);
      }
      const citations = make('small', 'object-sources');
      appendCitations(citations, object, cited);
      if (citations.childNodes.length) card.append(citations);
      const actions = make('div', 'object-actions');
      actions.setAttribute('data-edit-only', '');
      for (const [kind, label, glyph, callback] of [['edit', 'Редактировать', 'quill', context.onEditObject], ['delete', 'Удалить', 'trash', context.onDeleteObject]]) {
        const button = make('button', '', label);
        button.type = 'button';
        button.dataset[kind === 'edit' ? 'objectEdit' : 'objectDelete'] = object.id;
        button.title = `${label} объект: ${object.name}`;
        button.setAttribute('aria-label', button.title);
        button.prepend(icon(glyph));
        button.addEventListener('click', () => callback?.(location.id, object.id));
        actions.append(button);
      }
      card.append(actions);
      return card;
    }));
    if (!location.objects?.length) dom['dossier-objects'].append(make('p', 'empty-objects', 'Объекты не добавлены.'));
    dom.dossier.querySelector('.composition').classList.toggle('composition-empty', !location.objects?.length);
    const composition = dom.dossier.querySelector('.composition');
    composition.hidden = location.isLocation === true && !location.objects?.length && !document.body.classList.contains('edit-mode');
    composition.querySelector('h3').textContent = location.isLocation === true ? 'Собственные объекты' : 'Объекты владения';
    renderLocationLinkSections({ snapshot: data(), locationId: location.id, onSelect: selectLocation,
      onEditLocation: context.onEditLocation, body: dom['dossier-body'] });
    dom['dossier-source-list'].replaceChildren(...[...cited.values()].map(({ record, number }) => {
      const entry = make('div', 'source-entry');
      entry.append(sourceLink(record, `[${number}] ${record.title || record.url || 'Источник'}`));
      if (record.quote) entry.append(make('blockquote', '', record.quote));
      return entry;
    }));
    dom['dossier-sources'].hidden = cited.size === 0;
    if (!sameLocation) {
      dom.dossier.scrollTop = 0;
      unfoldDossier();
      dom['dossier-sources'].open = false;
    }
    lastDossierId = location.id;
    syncPanels();
  }

  function render() {
    hideMarkerTooltip();
    if (selectedFaction != null && !data().factions.some(faction => faction.id === selectedFaction)) selectedFaction = null;
    const meta = data().meta;
    const id = selected()?.id ?? null;
    if (id !== lastSelectedId) {
      lastSelectedId = id;
      if (id != null) setPanel('dossier', true);
      else { panels.dossier = false; syncPanels(); }
    }
    dom['mobile-dossier'].disabled = id == null;
    dom['selection-status'].textContent = selected()?.name || 'Выберите владение на карте';
    world.style.width = `${meta.width}px`;
    world.style.height = `${meta.height}px`;
    for (const [id, src] of [['base-map', meta.image], ['mist-map', meta.mist || 'assets/maps/inactive-mist.webp']]) {
      if (src && dom[id].getAttribute('src') !== src) dom[id].setAttribute('src', src);
      dom[id].width = meta.width;
      dom[id].height = meta.height;
    }
    for (const id of ['territory-layer', 'drawing-layer']) dom[id].setAttribute('viewBox', `0 0 ${meta.width} ${meta.height}`);
    dom['region-labels'].replaceChildren(...(meta.labels || []).map(label => {
      const node = make('span', 'region-label', label.text);
      node.style.left = `${label.x}px`;
      node.style.top = `${label.y}px`;
      if (Number.isFinite(label.size)) node.style.fontSize = `${label.size}px`;
      return node;
    }));
    renderNavigation();
    renderMarkers();
    renderFerryNetwork(data(), world);
    renderLayers();
    renderDossier();
    if (!initialized) { initialized = true; home(false); }
  }

  dom.search.addEventListener('input', renderNavigation);
  window.addEventListener('gilneas-edit-mode-changed', () => { renderDossier(); renderNavigation(); });
  dom['nav-close'].addEventListener('click', () => setPanel('navigation', false));
  dom['nav-open'].addEventListener('click', () => setPanel('navigation', true));
  dom['layers-close'].addEventListener('click', () => setPanel('layers', false));
  dom['layers-open']?.addEventListener('click', () => setPanel('layers', true));
  for (const [id, name] of [['mobile-nav', 'navigation'], ['mobile-layers', 'layers'], ['mobile-dossier', 'dossier']]) {
    dom[id].addEventListener('click', () => setPanel(name, dom[name].hidden));
  }
  mobileMedia.addEventListener('change', event => {
    mobile = event.matches;
    if (mobile) {
      const open = ['dossier', 'navigation', 'layers'].find(name => !dom[name].hidden);
      for (const name of Object.keys(panels)) panels[name] = name === open;
    } else { panels.navigation = true; panels.layers = true; }
    syncPanels();
    refreshViewport();
  });
  window.addEventListener('resize', refreshViewport);
  window.visualViewport?.addEventListener('resize', refreshViewport);
  dom['zoom-in'].addEventListener('click', () => zoom(1.25));
  dom['zoom-out'].addEventListener('click', () => zoom(1 / 1.25));
  dom['map-home'].addEventListener('click', () => home());
  dom['map-fit'].addEventListener('click', () => fit());
  dom['mobile-home'].addEventListener('click', () => home());
  dom['dossier-close'].addEventListener('click', () => setPanel('dossier', false));
  dom['dossier-fold'].addEventListener('click', () => {
    dom['dossier-body'].hidden = !dom['dossier-body'].hidden;
    dom.dossier.classList.toggle('folded', dom['dossier-body'].hidden);
    dom['dossier-fold'].setAttribute('aria-expanded', String(!dom['dossier-body'].hidden));
    dom['dossier-fold'].setAttribute('aria-label', dom['dossier-body'].hidden ? 'Развернуть досье' : 'Свернуть досье');
  });
  dom['dossier-edit'].addEventListener('click', () => { if (selected()) context.onEditLocation?.(selected().id); });
  dom['dossier-add-object'].addEventListener('click', () => { if (selected()) context.onAddObject?.(selected().id); });
  dom['dossier-focus'].addEventListener('click', () => { if (selected()) focusLocation(selected().id); });
  dom['dossier-favorite'].addEventListener('click', () => {
    const location = selected();
    if (!location) return;
    if (favorites.has(location.id)) favorites.delete(location.id);
    else favorites.add(location.id);
    try { localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites])); } catch { /* Still usable for this session. */ }
    renderNavigation();
    renderDossier();
    context.onFavoriteChange?.(location.id, favorites.has(location.id));
  });
  dom['faction-clear'].addEventListener('click', () => { selectedFaction = null; render(); });
  for (const id of ['show-territories', 'show-labels']) dom[id]?.addEventListener('change', render);
  dom['layers-fold'].addEventListener('click', () => {
    dom['layer-body'].hidden = !dom['layer-body'].hidden;
    dom['layers-fold'].setAttribute('aria-expanded', String(!dom['layer-body'].hidden));
  });
  for (const [id, name] of [['filter-all', 'all'], ['filter-favorites', 'favorites'], ['filter-nobles', 'nobles']]) {
    dom[id].addEventListener('click', () => { tab = name; renderNavigation(); });
  }
  function updateFoldControl() {
    const anyRootOpen = Boolean(dom['location-list'].querySelector(':scope > details.faction-tree[open]'));
    dom['fold-groups'].textContent = anyRootOpen ? 'Свернуть' : 'Развернуть';
  }
  dom['location-list'].addEventListener('toggle', event => {
    if (event.target.matches('details.faction-tree')) updateFoldControl();
  }, true);
  dom['fold-groups'].addEventListener('click', () => {
    const folded = Boolean(dom['location-list'].querySelector(':scope > details.faction-tree[open]'));
    if (!navigationSearching) groupsFolded = folded;
    for (const group of dom['location-list'].querySelectorAll('details[data-collapse-key]')) {
      group.open = !folded;
      if (!navigationSearching) groupOpen.set(group.dataset.collapseKey, group.open);
    }
    updateFoldControl();
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return;
    if (event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    const key = event.key.toLocaleLowerCase('ru');
    if (key === '/') { setPanel('navigation', true); dom.search.focus(); }
    else if (key === 'n' || key === 'т') setPanel('navigation', dom.navigation.hidden);
    else if (key === 'g' || key === 'п') home();
    else if (key === '0') fit();
    else if (key === '+' || key === '=') zoom(1.25);
    else if (key === '-' || key === '−') zoom(1 / 1.25);
    else return;
    event.preventDefault();
  });
  refreshViewport();
  render();
  return { render, renderDossier, unfoldDossier, focusLocation, home, fit, zoom, setPanel, toMap, getCamera, setMapInteraction, refreshViewport };
}
