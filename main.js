const canvas = document.getElementById("sim");
const ctx = canvas.getContext("2d");

const categorySelect = document.getElementById("categorySelect");
const experimentSelect = document.getElementById("experimentSelect");
const compareToggle = document.getElementById("compareToggle");
const compareGroup = document.getElementById("compareGroup");
const compareCategorySelect = document.getElementById("compareCategorySelect");
const compareExperimentSelect = document.getElementById("compareExperimentSelect");
const controlsEl = document.getElementById("controls");
const dataRowsEl = document.getElementById("dataRows");
const toggleBtn = document.getElementById("toggleBtn");
const resetBtn = document.getElementById("resetBtn");
const layoutBtn = document.getElementById("layoutBtn");
const panToggle = document.getElementById("panToggle");
const zoomSlider = document.getElementById("zoomSlider");
const zoomValue = document.getElementById("zoomValue");
const resetViewBtn = document.getElementById("resetViewBtn");

let width = 0;
let height = 0;
let running = true;
let lastTime = performance.now();
let fixedAccumulator = 0;
let dataRowEls = { primary: [], compare: [] };
let activeViewState = [];
let primaryExperiment = null;
let compareExperiment = null;
let compareEnabled = false;
let pointerTarget = null;
let panTarget = null;
let panModifierActive = false;
let panEnabled = false;
let defaultZoom = 1;
let catalogInitialized = false;

const EARTH_G = 9.81;
const SIM_MARGIN = 24;
const SIM_RIGHT_PADDING = 24;
const SIM_MIN_WIDTH = 280;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2.5;
const FIXED_DT = 1 / 60;
const MAX_ACCUMULATED_DT = 0.12;
const MAX_STEPS_PER_FRAME = 6;
const simRect = { x: 0, y: 0, width: 0, height: 0 };

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  width = rect.width;
  height = rect.height;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  updateSimRect();
}

function updateSimRect() {
  const rects = [];
  document.querySelectorAll(".panel").forEach((panel) => {
    if (!panel.classList.contains("is-hidden")) {
      rects.push(panel.getBoundingClientRect());
    }
  });
  const rightEdge = rects.length ? Math.max(...rects.map((rect) => rect.right)) : 0;
  let left = rightEdge + SIM_MARGIN;
  let available = width - left - SIM_RIGHT_PADDING;
  if (available < SIM_MIN_WIDTH) {
    left = 0;
    available = width - SIM_RIGHT_PADDING;
  }
  if (available < 0) {
    available = width;
  }
  simRect.x = Math.max(left, 0);
  simRect.y = 0;
  simRect.width = Math.max(available, 0);
  simRect.height = height;
}

function drawSimBoundary() {
  ctx.save();
  ctx.strokeStyle = "rgba(31, 44, 51, 0.12)";
  ctx.lineWidth = 1;
  if (simRect.x > 0) {
    ctx.beginPath();
    ctx.moveTo(simRect.x + 0.5, 0);
    ctx.lineTo(simRect.x + 0.5, height);
    ctx.stroke();
  }
  if (compareEnabled && compareExperiment) {
    const gap = 24;
    const available = Math.max(simRect.width - gap, 0);
    const splitX = simRect.x + available / 2 + gap / 2;
    ctx.beginPath();
    ctx.moveTo(splitX + 0.5, 0);
    ctx.lineTo(splitX + 0.5, height);
    ctx.stroke();
  }
  ctx.restore();
}

window.addEventListener("resize", () => {
  resizeCanvas();
});

resizeCanvas();

const vec = (x = 0, y = 0) => ({ x, y });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const scale = (v, s) => ({ x: v.x * s, y: v.y * s });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const length = (v) => Math.hypot(v.x, v.y);
const normalize = (v) => {
  const len = length(v) || 1;
  return { x: v.x / len, y: v.y / len };
};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const toRadians = (deg) => (deg * Math.PI) / 180;

function formatValue(value, unit) {
  const abs = Math.abs(value);
  let text = "0.00";
  if (abs === 0) {
    text = "0.00";
  } else if (abs >= 10000 || abs < 0.01) {
    text = value.toExponential(2);
  } else {
    text = value.toFixed(2);
  }
  return unit ? `${text} ${unit}` : text;
}

function makeView(originX, originY, scaleFactor) {
  return {
    origin: { x: originX, y: originY },
    scale: scaleFactor,
    toScreen(world) {
      return {
        x: originX + world.x * scaleFactor,
        y: originY - world.y * scaleFactor,
      };
    },
    toWorld(screen) {
      return {
        x: (screen.x - originX) / scaleFactor,
        y: -(screen.y - originY) / scaleFactor,
      };
    },
    vecToScreen(v) {
      return { x: v.x * scaleFactor, y: -v.y * scaleFactor };
    },
  };
}

function createCameraState() {
  return {
    pan: vec(0, 0),
    zoom: 1,
    panning: false,
    start: vec(0, 0),
    panStart: vec(0, 0),
  };
}

function getCameraState(instance) {
  if (!instance.__camera2d) {
    instance.__camera2d = createCameraState();
  }
  return instance.__camera2d;
}

function updateZoomUI(value) {
  if (zoomSlider) {
    zoomSlider.value = value.toFixed(2);
  }
  if (zoomValue) {
    zoomValue.textContent = `${value.toFixed(2)}x`;
  }
}

function setCameraZoom(instance, zoom) {
  if (!instance) return;
  const camera = getCameraState(instance);
  camera.zoom = clamp(zoom, ZOOM_MIN, ZOOM_MAX);
}

function resetCameraView(instance) {
  if (!instance) return;
  const camera = getCameraState(instance);
  camera.pan = vec(0, 0);
  camera.zoom = defaultZoom;
  camera.panning = false;
}

function setZoomForActive(zoom) {
  defaultZoom = clamp(zoom, ZOOM_MIN, ZOOM_MAX);
  updateZoomUI(defaultZoom);
  setCameraZoom(primaryExperiment, defaultZoom);
  if (compareEnabled && compareExperiment) {
    setCameraZoom(compareExperiment, defaultZoom);
  }
}

function resetViewAll() {
  defaultZoom = 1;
  updateZoomUI(defaultZoom);
  resetCameraView(primaryExperiment);
  if (compareEnabled && compareExperiment) {
    resetCameraView(compareExperiment);
  }
}

function applyCameraTransform(ctx2d, rect, camera) {
  if (!camera) return;
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  ctx2d.translate(camera.pan.x, camera.pan.y);
  ctx2d.translate(centerX, centerY);
  ctx2d.scale(camera.zoom, camera.zoom);
  ctx2d.translate(-centerX, -centerY);
}

function screenToCameraSpace(screen, rect, camera) {
  if (!camera) return screen;
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  const unpanX = screen.x - camera.pan.x;
  const unpanY = screen.y - camera.pan.y;
  return {
    x: (unpanX - centerX) / camera.zoom + centerX,
    y: (unpanY - centerY) / camera.zoom + centerY,
  };
}

function startCameraPan(instance, screen) {
  const camera = getCameraState(instance);
  camera.panning = true;
  camera.start = vec(screen.x, screen.y);
  camera.panStart = vec(camera.pan.x, camera.pan.y);
}

function updateCameraPan(instance, screen) {
  const camera = getCameraState(instance);
  if (!camera.panning) return;
  camera.pan = vec(
    camera.panStart.x + (screen.x - camera.start.x),
    camera.panStart.y + (screen.y - camera.start.y)
  );
}

function endCameraPan(instance) {
  const camera = getCameraState(instance);
  camera.panning = false;
}

function drawArrow(ctx2d, start, vec2d, color) {
  const end = { x: start.x + vec2d.x, y: start.y + vec2d.y };
  const angle = Math.atan2(vec2d.y, vec2d.x);
  const headLength = 8;

  ctx2d.strokeStyle = color;
  ctx2d.lineWidth = 2;
  ctx2d.beginPath();
  ctx2d.moveTo(start.x, start.y);
  ctx2d.lineTo(end.x, end.y);
  ctx2d.stroke();

  ctx2d.fillStyle = color;
  ctx2d.beginPath();
  ctx2d.moveTo(end.x, end.y);
  ctx2d.lineTo(
    end.x - headLength * Math.cos(angle - Math.PI / 6),
    end.y - headLength * Math.sin(angle - Math.PI / 6)
  );
  ctx2d.lineTo(
    end.x - headLength * Math.cos(angle + Math.PI / 6),
    end.y - headLength * Math.sin(angle + Math.PI / 6)
  );
  ctx2d.closePath();
  ctx2d.fill();
}

function drawForceArrow(view, worldPos, forceVec, color, scaleFactor, maxPixels) {
  const start = view.toScreen(worldPos);
  let vecPixels = view.vecToScreen(scale(forceVec, scaleFactor));
  const mag = Math.hypot(vecPixels.x, vecPixels.y);
  if (mag > maxPixels) {
    const ratio = maxPixels / mag;
    vecPixels = scale(vecPixels, ratio);
  }
  drawArrow(ctx, start, vecPixels, color);
}

function drawSpring(ctx2d, start, end, coils, radius) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const step = dist / (coils * 2);

  ctx2d.strokeStyle = "rgba(31, 44, 51, 0.6)";
  ctx2d.lineWidth = 2;
  ctx2d.beginPath();
  ctx2d.moveTo(start.x, start.y);
  for (let i = 1; i <= coils * 2; i += 1) {
    const offset = i * step;
    const swing = i % 2 === 0 ? -radius : radius;
    const x = start.x + Math.cos(angle) * offset - Math.sin(angle) * swing;
    const y = start.y + Math.sin(angle) * offset + Math.cos(angle) * swing;
    ctx2d.lineTo(x, y);
  }
  ctx2d.lineTo(end.x, end.y);
  ctx2d.stroke();
}

function drawGrid(ctx2d, view, spacing, color) {
  const step = spacing * view.scale;
  const startX = view.origin.x % step;
  const startY = view.origin.y % step;
  ctx2d.strokeStyle = color;
  ctx2d.lineWidth = 1;
  for (let x = startX; x < width; x += step) {
    ctx2d.beginPath();
    ctx2d.moveTo(x, 0);
    ctx2d.lineTo(x, height);
    ctx2d.stroke();
  }
  for (let y = startY; y < height; y += step) {
    ctx2d.beginPath();
    ctx2d.moveTo(0, y);
    ctx2d.lineTo(width, y);
    ctx2d.stroke();
  }
}

function massToRadius(mass) {
  return 0.12 + Math.cbrt(mass / 1e10) * 0.08;
}

function resolveElasticCollision(p1, v1, m1, p2, v2, m2, restitution) {
  const normal = normalize(sub(p2, p1));
  const relativeVel = sub(v2, v1);
  const velAlongNormal = dot(relativeVel, normal);
  if (velAlongNormal > 0) {
    return;
  }
  const impulseMag = (-(1 + restitution) * velAlongNormal) / (1 / m1 + 1 / m2);
  const impulse = scale(normal, impulseMag);
  v1.x -= impulse.x / m1;
  v1.y -= impulse.y / m1;
  v2.x += impulse.x / m2;
  v2.y += impulse.y / m2;
}

const experimentRegistry = {
  categories: [],
  categoryMap: new Map(),
  experimentMap: new Map(),
};

function registerCategory(category) {
  if (!category || !category.key) return;
  if (experimentRegistry.categoryMap.has(category.key)) return;
  const entry = { key: category.key, label: category.label || category.key, experiments: [] };
  experimentRegistry.categoryMap.set(category.key, entry);
  experimentRegistry.categories.push(entry);
  if (catalogInitialized) {
    refreshCatalogUI();
  }
}

function registerExperiment(categoryKey, experiment) {
  const category = experimentRegistry.categoryMap.get(categoryKey);
  if (!category || !experiment || !experiment.key || !experiment.create) return;
  if (experimentRegistry.experimentMap.has(experiment.key)) return;
  const entry = { ...experiment };
  category.experiments.push(entry);
  experimentRegistry.experimentMap.set(entry.key, entry);
  if (catalogInitialized) {
    refreshCatalogUI();
  }
}

function createScenarioInstance(template) {
  const instance = { ...template };
  instance.params = { ...template.params };
  instance.controls = (template.controls || []).map((control) => ({ ...control }));
  instance.state = JSON.parse(JSON.stringify(template.state || {}));
  if (instance.reset) {
    instance.reset();
  }
  return instance;
}

// External files can register new experiments via window.PhysicsLab.
window.PhysicsLab = {
  registerCategory,
  registerExperiment,
  createScenarioInstance,
  listCategories: () => experimentRegistry.categories,
  refreshUI: () => refreshCatalogUI(),
  utils: {
    vec,
    add,
    sub,
    scale,
    dot,
    length,
    normalize,
    clamp,
    toRadians,
    makeView,
    drawArrow,
    drawForceArrow,
    drawSpring,
    drawGrid,
    massToRadius,
    resolveElasticCollision,
    EARTH_G,
  },
};

// Experiment definitions and registration live in experiments.js.

function buildControls() {
  controlsEl.innerHTML = "";
  if (!primaryExperiment) return;
  primaryExperiment.controls.forEach((control) => {
    const controlType = control.type || "range";
    const wrapper = document.createElement("div");
    wrapper.className = "control";

    const row = document.createElement("div");
    row.className = "control-row";
    const label = document.createElement("span");
    label.textContent = control.label;
    const value = document.createElement("span");
    value.className = "control-value";
    if (controlType === "toggle") {
      const isOn = Boolean(primaryExperiment.params[control.key]);
      value.textContent = isOn ? control.onLabel || "On" : control.offLabel || "Off";
    } else {
      value.textContent = formatValue(primaryExperiment.params[control.key], control.unit);
    }
    row.appendChild(label);
    row.appendChild(value);

    wrapper.appendChild(row);

    if (controlType === "toggle") {
      const toggleRow = document.createElement("div");
      toggleRow.className = "control-toggle";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = Boolean(primaryExperiment.params[control.key]);
      input.addEventListener("change", () => {
        primaryExperiment.params[control.key] = input.checked;
        value.textContent = input.checked ? control.onLabel || "On" : control.offLabel || "Off";
        if (primaryExperiment.onParamChange) {
          primaryExperiment.onParamChange(control.key);
        }
      });
      toggleRow.appendChild(input);
      wrapper.appendChild(toggleRow);
    } else {
      const input = document.createElement("input");
      input.type = "range";
      input.min = control.min;
      input.max = control.max;
      input.step = control.step;
      input.value = primaryExperiment.params[control.key];
      input.addEventListener("input", () => {
        primaryExperiment.params[control.key] = parseFloat(input.value);
        value.textContent = formatValue(primaryExperiment.params[control.key], control.unit);
        if (primaryExperiment.onParamChange) {
          primaryExperiment.onParamChange(control.key);
        }
      });
      wrapper.appendChild(input);
    }
    controlsEl.appendChild(wrapper);
  });
}

function buildDataSection(instance, title) {
  const valueEls = [];
  if (title) {
    const heading = document.createElement("div");
    heading.className = "data-section-title";
    heading.textContent = title;
    dataRowsEl.appendChild(heading);
  }
  const rows = instance.getData();
  rows.forEach((row) => {
    const line = document.createElement("div");
    line.className = "data-row";
    const label = document.createElement("span");
    label.className = "data-label";
    label.textContent = row.label;
    const value = document.createElement("span");
    value.className = "data-value";
    value.textContent = formatValue(row.value, row.unit);
    line.appendChild(label);
    line.appendChild(value);
    dataRowsEl.appendChild(line);
    valueEls.push(value);
  });
  return valueEls;
}

function updateSectionRows(instance, valueEls) {
  const rows = instance.getData();
  rows.forEach((row, index) => {
    if (!valueEls[index]) return;
    valueEls[index].textContent = formatValue(row.value, row.unit);
  });
}

function buildDataRows() {
  dataRowsEl.innerHTML = "";
  dataRowEls = { primary: [], compare: [] };
  if (!primaryExperiment) return;
  dataRowEls.primary = buildDataSection(
    primaryExperiment,
    compareEnabled && compareExperiment ? primaryExperiment.label : null
  );
  if (compareEnabled && compareExperiment) {
    dataRowEls.compare = buildDataSection(compareExperiment, compareExperiment.label);
  }
}

function updateDataRows() {
  if (!primaryExperiment) return;
  updateSectionRows(primaryExperiment, dataRowEls.primary);
  if (compareEnabled && compareExperiment) {
    updateSectionRows(compareExperiment, dataRowEls.compare);
  }
}

function populateCategorySelect(selectEl) {
  selectEl.innerHTML = "";
  experimentRegistry.categories.forEach((category) => {
    const option = document.createElement("option");
    option.value = category.key;
    option.textContent = category.label;
    selectEl.appendChild(option);
  });
}

function populateExperimentSelect(selectEl, categoryKey) {
  selectEl.innerHTML = "";
  const category = experimentRegistry.categoryMap.get(categoryKey);
  if (!category) return;
  category.experiments.forEach((experiment) => {
    const option = document.createElement("option");
    option.value = experiment.key;
    option.textContent = experiment.label;
    selectEl.appendChild(option);
  });
}

function createInstanceForExperiment(experiment) {
  const instance = experiment.create();
  instance.key = experiment.key;
  instance.label = experiment.label;
  const camera = getCameraState(instance);
  camera.zoom = defaultZoom;
  camera.pan = vec(0, 0);
  return instance;
}

function setPrimaryExperiment(categoryKey, experimentKey) {
  const category = experimentRegistry.categoryMap.get(categoryKey);
  if (!category) return;
  const experiment = category.experiments.find((entry) => entry.key === experimentKey);
  if (!experiment) return;
  primaryExperiment = createInstanceForExperiment(experiment);
  buildControls();
  buildDataRows();
}

function setCompareExperiment(categoryKey, experimentKey) {
  const category = experimentRegistry.categoryMap.get(categoryKey);
  if (!category) return;
  const experiment = category.experiments.find((entry) => entry.key === experimentKey);
  if (!experiment) return;
  compareExperiment = createInstanceForExperiment(experiment);
  buildDataRows();
}

function refreshCatalogUI() {
  const prevCategory = categorySelect.value;
  const prevExperiment = experimentSelect.value;
  const prevCompareCategory = compareCategorySelect.value;
  const prevCompareExperiment = compareExperimentSelect.value;

  populateCategorySelect(categorySelect);
  populateCategorySelect(compareCategorySelect);

  const fallbackCategory = experimentRegistry.categories[0]?.key || "";
  const primaryCategory = experimentRegistry.categoryMap.has(prevCategory)
    ? prevCategory
    : fallbackCategory;

  if (primaryCategory) {
    categorySelect.value = primaryCategory;
    populateExperimentSelect(experimentSelect, primaryCategory);
    const primaryOption = experimentSelect.querySelector(`option[value="${prevExperiment}"]`);
    experimentSelect.value = primaryOption ? prevExperiment : experimentSelect.options[0]?.value || "";
    setPrimaryExperiment(primaryCategory, experimentSelect.value);
  }

  const compareCategory = experimentRegistry.categoryMap.has(prevCompareCategory)
    ? prevCompareCategory
    : primaryCategory;
  if (compareCategory) {
    compareCategorySelect.value = compareCategory;
    populateExperimentSelect(compareExperimentSelect, compareCategory);
    const compareOption = compareExperimentSelect.querySelector(
      `option[value="${prevCompareExperiment}"]`
    );
    compareExperimentSelect.value = compareOption
      ? prevCompareExperiment
      : compareExperimentSelect.options[0]?.value || "";
    if (compareEnabled) {
      setCompareExperiment(compareCategory, compareExperimentSelect.value);
    }
  }
  catalogInitialized = true;
}

function initCatalogUI() {
  compareEnabled = compareToggle.checked;
  compareGroup.classList.toggle("is-hidden", !compareEnabled);
  refreshCatalogUI();
  updateSimRect();
}

function syncPanelToggleButtons() {
  document.querySelectorAll("[data-toggle-panel]").forEach((btn) => {
    const key = btn.dataset.togglePanel;
    const panel = document.querySelector(`.panel[data-panel="${key}"]`);
    if (!panel) return;
    const visible = !panel.classList.contains("is-hidden");
    btn.classList.toggle("is-active", visible);
    btn.setAttribute("aria-pressed", visible ? "true" : "false");
  });
}

function setPanelCollapsed(panel, collapsed) {
  panel.classList.toggle("is-collapsed", collapsed);
  const button = panel.querySelector(".panel-collapse");
  if (button) {
    button.textContent = collapsed ? "+" : "-";
    button.setAttribute("aria-expanded", collapsed ? "false" : "true");
  }
}

function resetPanels() {
  document.querySelectorAll(".panel").forEach((panel) => {
    panel.classList.remove("is-hidden", "dragging");
    setPanelCollapsed(panel, false);
    panel.style.transform = "";
    panel.style.zIndex = "";
    delete panel.dataset.dragX;
    delete panel.dataset.dragY;
  });
  syncPanelToggleButtons();
  updateSimRect();
}

function initPanelControls() {
  document.querySelectorAll(".panel-close").forEach((btn) => {
    btn.addEventListener("click", () => {
      const panel = btn.closest(".panel");
      if (panel) {
        panel.classList.add("is-hidden");
        syncPanelToggleButtons();
        updateSimRect();
      }
    });
  });

  document.querySelectorAll(".panel-collapse").forEach((btn) => {
    btn.addEventListener("click", () => {
      const panel = btn.closest(".panel");
      if (!panel) return;
      const nextCollapsed = !panel.classList.contains("is-collapsed");
      setPanelCollapsed(panel, nextCollapsed);
      updateSimRect();
    });
  });

  document.querySelectorAll("[data-toggle-panel]").forEach((btn) => {
    const key = btn.dataset.togglePanel;
    const panel = document.querySelector(`.panel[data-panel="${key}"]`);
    if (!panel) return;
    btn.addEventListener("click", () => {
      const isHidden = panel.classList.toggle("is-hidden");
      btn.classList.toggle("is-active", !isHidden);
      btn.setAttribute("aria-pressed", isHidden ? "false" : "true");
      updateSimRect();
    });
  });

  if (layoutBtn) {
    layoutBtn.addEventListener("click", resetPanels);
  }

  document.querySelectorAll(".panel").forEach((panel) => {
    if (panel.querySelector(".panel-collapse")) {
      setPanelCollapsed(panel, panel.classList.contains("is-collapsed"));
    }
  });

  syncPanelToggleButtons();
}

function initSectionToggles() {
  document.querySelectorAll(".section-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const section = btn.closest(".panel-section");
      if (!section) return;
      const collapsed = section.classList.toggle("is-collapsed");
      btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
      updateSimRect();
    });
  });
}

function initPanelDragging() {
  const panels = document.querySelectorAll(".panel");
  const isInteractive = (target) =>
    Boolean(target.closest("button, input, select, textarea, option, label"));

  panels.forEach((panel) => {
    panel.classList.add("draggable-panel");
    let dragState = null;

    panel.addEventListener("pointerdown", (evt) => {
      if (evt.button !== 0) return;
      if (isInteractive(evt.target)) return;
      const rect = panel.getBoundingClientRect();
      const margin = 8;
      dragState = {
        startX: evt.clientX,
        startY: evt.clientY,
        baseX: parseFloat(panel.dataset.dragX || "0"),
        baseY: parseFloat(panel.dataset.dragY || "0"),
        minX: -rect.left + margin,
        maxX: window.innerWidth - rect.right - margin,
        minY: -rect.top + margin,
        maxY: window.innerHeight - rect.bottom - margin,
        originalZ: panel.style.zIndex,
      };
      panel.style.zIndex = "5";
      panel.classList.add("dragging");
      panel.setPointerCapture(evt.pointerId);
      evt.preventDefault();
    });

    panel.addEventListener("pointermove", (evt) => {
      if (!dragState) return;
      const dx = evt.clientX - dragState.startX;
      const dy = evt.clientY - dragState.startY;
      const clampedX = clamp(dx, dragState.minX, dragState.maxX);
      const clampedY = clamp(dy, dragState.minY, dragState.maxY);
      const nextX = dragState.baseX + clampedX;
      const nextY = dragState.baseY + clampedY;
      panel.dataset.dragX = nextX.toFixed(2);
      panel.dataset.dragY = nextY.toFixed(2);
      panel.style.transform = `translate(${nextX}px, ${nextY}px)`;
    });

    const endDrag = () => {
      if (!dragState) return;
      panel.style.zIndex = dragState.originalZ || "";
      dragState = null;
      panel.classList.remove("dragging");
      updateSimRect();
    };

    panel.addEventListener("pointerup", endDrag);
    panel.addEventListener("pointercancel", endDrag);
  });
}

function getActiveLayout() {
  if (!primaryExperiment) return [];
  if (compareEnabled && compareExperiment) {
    const gap = 24;
    const available = Math.max(simRect.width - gap, 0);
    const half = available / 2;
    return [
      {
        instance: primaryExperiment,
        rect: { x: simRect.x, y: simRect.y, width: half, height: simRect.height },
      },
      {
        instance: compareExperiment,
        rect: {
          x: simRect.x + half + gap,
          y: simRect.y,
          width: half,
          height: simRect.height,
        },
      },
    ];
  }
  return [
    {
      instance: primaryExperiment,
      rect: { x: simRect.x, y: simRect.y, width: simRect.width, height: simRect.height },
    },
  ];
}

categorySelect.addEventListener("change", () => {
  populateExperimentSelect(experimentSelect, categorySelect.value);
  experimentSelect.value = experimentSelect.options[0]?.value || "";
  setPrimaryExperiment(categorySelect.value, experimentSelect.value);
});

experimentSelect.addEventListener("change", () => {
  setPrimaryExperiment(categorySelect.value, experimentSelect.value);
});

compareToggle.addEventListener("change", () => {
  compareEnabled = compareToggle.checked;
  compareGroup.classList.toggle("is-hidden", !compareEnabled);
  if (compareEnabled) {
    populateExperimentSelect(compareExperimentSelect, compareCategorySelect.value);
    if (!compareExperimentSelect.value) {
      compareExperimentSelect.value = compareExperimentSelect.options[0]?.value || "";
    }
    setCompareExperiment(compareCategorySelect.value, compareExperimentSelect.value);
  } else {
    compareExperiment = null;
    buildDataRows();
  }
});

compareCategorySelect.addEventListener("change", () => {
  populateExperimentSelect(compareExperimentSelect, compareCategorySelect.value);
  compareExperimentSelect.value = compareExperimentSelect.options[0]?.value || "";
  if (compareEnabled) {
    setCompareExperiment(compareCategorySelect.value, compareExperimentSelect.value);
  }
});

compareExperimentSelect.addEventListener("change", () => {
  if (compareEnabled) {
    setCompareExperiment(compareCategorySelect.value, compareExperimentSelect.value);
  }
});

if (panToggle) {
  panEnabled = panToggle.checked;
  panToggle.addEventListener("change", () => {
    panEnabled = panToggle.checked;
  });
}

if (zoomSlider) {
  defaultZoom = clamp(parseFloat(zoomSlider.value) || 1, ZOOM_MIN, ZOOM_MAX);
  updateZoomUI(defaultZoom);
  zoomSlider.addEventListener("input", () => {
    const zoomValueNum = parseFloat(zoomSlider.value) || 1;
    setZoomForActive(zoomValueNum);
  });
} else {
  updateZoomUI(defaultZoom);
}

if (resetViewBtn) {
  resetViewBtn.addEventListener("click", () => {
    resetViewAll();
  });
}

toggleBtn.addEventListener("click", () => {
  running = !running;
  toggleBtn.textContent = running ? "Pause" : "Resume";
  lastTime = performance.now();
  fixedAccumulator = 0;
});

resetBtn.addEventListener("click", () => {
  if (primaryExperiment) {
    primaryExperiment.reset();
  }
  if (compareEnabled && compareExperiment) {
    compareExperiment.reset();
  }
});

function getScreenPoint(evt) {
  const rect = canvas.getBoundingClientRect();
  return { x: evt.clientX - rect.left, y: evt.clientY - rect.top };
}

function getPointerInfoFromScreen(screen, view, rect, camera) {
  const adjusted = camera ? screenToCameraSpace(screen, rect, camera) : screen;
  const world = view ? view.toWorld(adjusted) : vec(0, 0);
  return { screen, screenAdjusted: adjusted, world };
}

function findActiveEntry(screen) {
  return activeViewState.find((entry) => {
    const rect = entry.rect;
    return (
      screen.x >= rect.x &&
      screen.x <= rect.x + rect.width &&
      screen.y >= rect.y &&
      screen.y <= rect.y + rect.height
    );
  });
}

canvas.addEventListener("contextmenu", (evt) => {
  evt.preventDefault();
});

canvas.addEventListener(
  "wheel",
  (evt) => {
    const screen = getScreenPoint(evt);
    const entry = findActiveEntry(screen);
    if (!entry) return;
    const camera = getCameraState(entry.instance);
    const prevPoint = screenToCameraSpace(screen, entry.rect, camera);
    const zoomFactor = Math.exp(-evt.deltaY * 0.001);
    const nextZoom = clamp(camera.zoom * zoomFactor, ZOOM_MIN, ZOOM_MAX);
    if (Math.abs(nextZoom - camera.zoom) < 0.0001) return;
    const centerX = entry.rect.x + entry.rect.width / 2;
    const centerY = entry.rect.y + entry.rect.height / 2;
    camera.zoom = nextZoom;
    camera.pan = vec(
      screen.x - centerX - (prevPoint.x - centerX) * nextZoom,
      screen.y - centerY - (prevPoint.y - centerY) * nextZoom
    );
    if (entry.instance === primaryExperiment) {
      defaultZoom = nextZoom;
      updateZoomUI(defaultZoom);
    }
    evt.preventDefault();
  },
  { passive: false }
);

window.addEventListener("keydown", (evt) => {
  if (evt.code === "Space") {
    panModifierActive = true;
  }
});

window.addEventListener("keyup", (evt) => {
  if (evt.code === "Space") {
    panModifierActive = false;
  }
});

window.addEventListener("blur", () => {
  panModifierActive = false;
});

canvas.addEventListener("pointerdown", (evt) => {
  const screen = getScreenPoint(evt);
  const entry = findActiveEntry(screen);
  if (!entry || !entry.view) return;
  const wantsPan = panEnabled || panModifierActive || evt.button === 1 || evt.button === 2;
  if (wantsPan) {
    panTarget = entry.instance;
    startCameraPan(entry.instance, screen);
    canvas.setPointerCapture(evt.pointerId);
    evt.preventDefault();
    return;
  }
  pointerTarget = entry.instance;
  canvas.setPointerCapture(evt.pointerId);
  if (entry.instance.onPointerDown) {
    entry.instance.onPointerDown(
      getPointerInfoFromScreen(screen, entry.view, entry.rect, entry.camera)
    );
  }
});

canvas.addEventListener("pointermove", (evt) => {
  const screen = getScreenPoint(evt);
  if (panTarget) {
    updateCameraPan(panTarget, screen);
    return;
  }
  if (!pointerTarget) return;
  const entry = activeViewState.find((state) => state.instance === pointerTarget);
  if (!entry || !entry.view) return;
  if (pointerTarget.onPointerMove) {
    pointerTarget.onPointerMove(
      getPointerInfoFromScreen(screen, entry.view, entry.rect, entry.camera)
    );
  }
});

window.addEventListener("pointerup", (evt) => {
  const screen = getScreenPoint(evt);
  if (panTarget) {
    endCameraPan(panTarget);
    panTarget = null;
    return;
  }
  if (!pointerTarget) return;
  const entry = activeViewState.find((state) => state.instance === pointerTarget);
  if (pointerTarget.onPointerUp) {
    pointerTarget.onPointerUp(
      getPointerInfoFromScreen(screen, entry?.view, entry?.rect, entry?.camera)
    );
  }
  pointerTarget = null;
});

function frame(now) {
  const dt = Math.min((now - lastTime) / 1000, MAX_ACCUMULATED_DT);
  lastTime = now;
  const layout = getActiveLayout();
  if (running) {
    fixedAccumulator = Math.min(fixedAccumulator + dt, MAX_ACCUMULATED_DT);
    let steps = 0;
    while (fixedAccumulator >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
      layout.forEach((entry) => entry.instance.update(FIXED_DT));
      fixedAccumulator -= FIXED_DT;
      steps += 1;
    }
    if (steps === MAX_STEPS_PER_FRAME && fixedAccumulator >= FIXED_DT) {
      fixedAccumulator = 0;
    }
  } else {
    fixedAccumulator = 0;
  }
  ctx.clearRect(0, 0, width, height);
  activeViewState = layout.map((entry) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(entry.rect.x, entry.rect.y, entry.rect.width, entry.rect.height);
    ctx.clip();
    const camera = getCameraState(entry.instance);
    applyCameraTransform(ctx, entry.rect, camera);
    const view = entry.instance.render(ctx, entry.rect);
    ctx.restore();
    return { ...entry, view, camera };
  });
  drawSimBoundary();
  updateDataRows();
  requestAnimationFrame(frame);
}

initCatalogUI();
initPanelDragging();
initPanelControls();
initSectionToggles();
requestAnimationFrame(frame);
