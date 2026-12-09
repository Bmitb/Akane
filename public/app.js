import { createSample } from './sample.js';
import { indexDecks, sectionPlane } from './view-tools.js';
import { BUILD, SiteView, VERSION } from './viewer.js';

const $ = (id) => document.getElementById(id);
const angles = [...document.querySelectorAll('[data-angle]')];
const notice = (message) => { $('notice').textContent = message; };
let viewer, site, measure, enabled = false, automatic = true, timer, selectionStarted, cameraChanged;
let locateTime, updateTime, lastPose;
let touchActive = false, pinchFrame = 0;
let sourceLabel;
let decks, sectionBounds;
const setPressed = (id, state) => $(id).setAttribute('aria-pressed', String(state));
const isMeasuring = () => measure?.isActive() === true;
function setAngle(key, frameSelection = false) {
  if (!site.setAngle(key, frameSelection)) return;
  for (const button of angles) button.setAttribute('aria-pressed', String(button.dataset.angle === key));
}
function metrics() {
  $('metrics').textContent = [
    locateTime != null && `Định vị ${locateTime} ms`,
    updateTime != null && `Cập nhật vật che ${updateTime} ms`
  ].filter(Boolean).join(' · ');
}

function update() {
  if (!site?.id) return;
  try {
    site.update(enabled && automatic);
    if (automatic) notice('');
  } catch (error) {
    console.warn(error);
    automatic = false;
    site.update(false);
    notice('Chạm vào vật để làm mờ thủ công.');
  }
}

function settled() {
  clearTimeout(timer);
  if (touchActive) return;
  timer = setTimeout(() => {
    if (selectionStarted != null) {
      locateTime = Math.round((cameraChanged ?? performance.now()) - selectionStarted);
      locateTime = Math.max(0, locateTime);
      selectionStarted = undefined;
    }
    if (enabled && !isMeasuring()) {
      update();
      updateTime = Math.round(performance.now() - (cameraChanged ?? performance.now()));
    }
    metrics();
  }, site.useScreenDoor ? 230 : 140);
}

function applyPinch() {
  pinchFrame = 0;
  const pinch = mobileGesture.pinch;
  if (pinch.scale === pinch.appliedScale) return;
  const { center, offset, scale } = pinch;
  viewer.navigation.setView(offset.clone().multiplyScalar(1 / scale).add(center), center);
  pinch.appliedScale = scale;
}

function finishPinch(applyLastMove) {
  cancelAnimationFrame(pinchFrame);
  if (pinchFrame && applyLastMove) applyPinch();
  pinchFrame = 0;
  mobileGesture.pinch = undefined;
  touchActive = false;
  settled();
}

function mobileGesture(event) {
  const nav = viewer.navigation;
  const canvas = viewer.canvas;
  const type = event.type;
  const fingers = event.pointers ?? [];
  const gap = fingers.length === 2
    ? Math.hypot(fingers[0].clientX - fingers[1].clientX, fingers[0].clientY - fingers[1].clientY) : 0;

  if (type === 'pinchstart' || (type === 'pinchmove' && !mobileGesture.pinch)) {
    touchActive = true;
    clearTimeout(timer);
    mobileGesture.drag = undefined;
    const center = nav.getTarget().clone();
    const offset = nav.getPosition().clone().sub(center);
    mobileGesture.pinch = { gap, center, offset, scale: 1, appliedScale: 1 };
  } else if (type === 'pinchmove' && gap) {
    const pinch = mobileGesture.pinch;
    pinch.gap ||= gap;
    const width = Math.max(1, Math.min(canvas.clientWidth, canvas.clientHeight));
    pinch.scale = Math.max(.65, Math.min(1.6, 1 + (gap - pinch.gap) * .45 / width));
    if (!pinchFrame) pinchFrame = requestAnimationFrame(applyPinch);
  } else if (type === 'pinchend') {
    finishPinch(true);
  } else if (type === 'pinchcancel') {
    finishPinch(false);
  } else if (type === 'dragstart' && fingers.length === 1 && !mobileGesture.pinch) {
    touchActive = true;
    clearTimeout(timer);
    mobileGesture.drag = { x: event.deltaX, y: event.deltaY };
  } else if (type === 'dragmove' && fingers.length === 1 && !mobileGesture.pinch && mobileGesture.drag) {
    const dx = event.deltaX - mobileGesture.drag.x;
    const dy = event.deltaY - mobileGesture.drag.y;
    mobileGesture.drag = { x: event.deltaX, y: event.deltaY };
    const target = nav.getTarget().clone();
    const offset = nav.getPosition().clone().sub(target);
    if (enabled || $('pivot').dataset.active === 'true') {
      const up = nav.getWorldUpVector().clone().normalize();
      offset.applyAxisAngle(up, -dx * .005);
      const right = new site.T.Vector3().crossVectors(up, offset).normalize();
      const pitched = offset.clone().applyAxisAngle(right, -dy * .005);
      if (Math.abs(pitched.clone().normalize().dot(up)) < .995) offset.copy(pitched);
      nav.setView(offset.add(target), target);
      nav.orientCameraUp();
    } else {
      nav.panRelative(-dx / Math.max(1, canvas.clientWidth), dy / Math.max(1, canvas.clientHeight), offset.length());
    }
  } else if (type === 'dragend' && mobileGesture.drag) {
    mobileGesture.drag = undefined;
    if (!mobileGesture.pinch) {
      touchActive = false;
      settled();
    }
  }
  return /^(?:drag|pan|pinch|rotate)/.test(type);
}

function choose(item, keepView = false) {
  setPressed('pivot', false);
  delete $('pivot').dataset.active;
  if (isMeasuring()) measure.deactivate();
  setPressed('measure', false);
  try {
    selectionStarted = performance.now();
    cameraChanged = undefined;
    site.choose(item.id);
    viewer.select(item.id, site.model, Autodesk.Viewing.SelectionType.REGULAR);
    $('selected').textContent = item.name;
    $('mode').textContent = item.kind;
    $('query').value = '';
    $('query').blur();
    hideResults();
    for (const button of angles) button.disabled = false;
    $('surround').disabled = false;
    notice('');
    if (!keepView) setAngle('below', true);
    settled();
  } catch (error) {
    selectionStarted = undefined;
    notice(error.message);
  }
}

function hideResults() {
  $('results').hidden = true;
}

function results() {
  const panel = $('results');
  const query = $('query').value.trim().replace(/^\/+/, '').toUpperCase();
  const rank = (name) => name === query ? 0 : name.startsWith(query) ? 1 : 2;
  const matches = site.searchEntries.filter(({ code }) => code.includes(query));
  if (query) matches.sort((a, b) => rank(a.code) - rank(b.code) || a.code.localeCompare(b.code));
  const status = document.createElement('div');
  status.className = 'result-count';
  status.setAttribute('role', 'status');
  panel.replaceChildren(status);
  panel.hidden = false;
  panel.scrollTop = 0;
  if (!matches.length) {
    status.textContent = 'Không tìm thấy mã trong Selection Tree';
    return;
  }
  const more = document.createElement('button');
  more.type = 'button';
  let shown = 0;
  function nextPage() {
    const items = document.createDocumentFragment();
    const previous = shown;
    for (const item of matches.slice(shown, shown + 30)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = [item.name, item.kind, item.zone].filter(Boolean).join(' · ');
      button.addEventListener('click', () => {
        const floor = $('floor').value;
        if (floor && !item.zone?.endsWith('-' + floor)) setFloor('');
        choose(item);
      });
      items.append(button);
      shown++;
    }
    const firstNewResult = items.firstElementChild;
    panel.append(items);
    status.textContent = shown === matches.length ? `${shown} mục` : `${shown} / ${matches.length} mục`;
    if (shown < matches.length) {
      more.textContent = `Xem thêm ${Math.min(30, matches.length - shown)}`;
      panel.append(more);
    } else more.remove();
    if (previous) firstNewResult.focus();
  }
  more.addEventListener('click', nextPage);
  nextPage();
}

async function launch() {
  const config = await fetch('/api/config');
  if (config.status === 401) return window.location.assign('/auth/login');
  if (!config.ok) throw new Error('Không đọc được cấu hình Viewer.');
  const { urn, region, cloud, admin } = await config.json();
  $('logout').hidden = !cloud;
  $('accounts').hidden = !admin;
  const av = window.Autodesk?.Viewing;
  if (!av) throw new Error('Không tải được thư viện Autodesk. Kiểm tra mạng rồi tải lại trang.');
  let options = { env: 'Local', useADP: false };
  if (urn) {
    const getToken = async () => {
      const response = await fetch('/api/token');
      if (response.status === 401) {
        window.location.assign('/auth/login');
        throw new Error('Phiên xem đã hết hạn.');
      }
      if (!response.ok) throw new Error('Không lấy được token APS. Kiểm tra cấu hình backend.');
      return response.json();
    };
    await getToken();
    const suffix = { US: '', EMEA: '_EU', AUS: '_AUS' }[region];
    if (suffix == null) throw new Error('Bản thử hỗ trợ vùng APS US, EMEA hoặc AUS.');
    options = { env: 'AutodeskProduction2', api: 'streamingV2' + suffix, useADP: false,
      getAccessToken: (ready) => getToken().then((t) => ready(t.access_token, t.expires_in))
        .catch((err) => notice(err.message)) };
  }
  await new Promise((resolve) => av.Initializer(options, resolve));
  viewer = new av.GuiViewer3D($('viewer'), {
    canvasConfig: { disableSpinner: true },
    disabledExtensions: { explode: true, firstPerson: true, bimWalk: true }
  });
  if (viewer.start() > 0) throw new Error('Thiết bị chưa mở được WebGL.');
  new ResizeObserver(([entry]) => {
    if (entry.contentRect.width && entry.contentRect.height) viewer.resize();
  }).observe($('viewer'));
  const mobile = av.isMobileDevice();
  viewer.setBackgroundColor(27, 44, 52, 17, 29, 35);
  viewer.setGroundShadow(false);
  viewer.setGroundReflection(false);
  const T = window.THREE;
  if (!T) throw new Error('Không khởi tạo được thư viện hình học của Viewer.');
  let model, sample;
  if (urn) {
    notice('Đang tải model DDA từ Autodesk…');
    sourceLabel = 'DDA · Model APS';
    const doc = await new Promise((resolve, reject) => av.Document.load('urn:' + urn, resolve,
      (code) => reject(new Error('Không đọc được model APS. Mã lỗi ' + code + '.'))));
    const root = doc.getRoot();
    const geometry = root.getDefaultGeometry();
    if (!geometry?.is3D()) throw new Error('URN chưa có bản 3D đã chuyển đổi.');
    model = await viewer.loadDocumentNode(doc, geometry, { useConsolidation: false });
    await viewer.waitForLoadDone({ geometry: true, propDb: true });
    if (!model.getInstanceTree()) throw new Error('Bản chuyển đổi chưa cung cấp cây đối tượng.');
  } else {
    sourceLabel = 'Hình học mẫu';
    sample = await createSample(viewer, T);
    model = sample.model;
    viewer.navigation.setWorldUpVector(new T.Vector3(0, 0, 1), true);
  }
  if (mobile) {
    viewer.setQualityLevel(false, false);
    if (sample) viewer.setProgressiveRendering(false);
  }
  site = new SiteView(viewer, model, sample, T, mobile);
  decks = indexDecks(site.tree);
  for (const [code, ids] of decks) {
    if (ids.length) $('floor').add(new Option(code, code));
  }
  $('floor').disabled = $('floor').options.length === 1;
  $('view-tools').hidden = false;
  sectionBounds = model.getBoundingBox();
  viewer.setGhosting(false);
  const hasTags = site.index.size > 0;
  if (!sample) {
    document.title = 'Akane | DDA';
    $('brand').textContent = 'DDA';
    site.fitOverview();
    for (const button of angles) button.disabled = false;
  }
  document.documentElement.dataset.viewer = VERSION;
  document.documentElement.dataset.build = BUILD;
  $('source').textContent = sourceLabel;
  $('query').disabled = false;
  $('deck').disabled = false;
  $('deck').textContent = sample ? 'Main Deck' : 'Hiện tất cả';
  $('measure').disabled = false;
  if (!hasTags) {
    $('selected').textContent = 'Chạm vật thể để chọn';
    for (const button of angles) button.disabled = false;
    notice('File này chưa có tag được nhận diện. Chọn vật thể để bật Xem xung quanh.');
  } else notice('');
  if (sample) choose(site.index.get(101));
  const visChanged = () => { if (site.id && enabled && !isMeasuring()) settled(); };
  for (const event of [av.HIDE_EVENT, av.ISOLATE_EVENT, av.SHOW_EVENT, av.SHOW_ALL_EVENT, av.GEOMETRY_LOADED_EVENT]) {
    if (event) viewer.addEventListener(event, visChanged);
  }
  viewer.addEventListener(av.CAMERA_CHANGE_EVENT, ({ camera }) => {
    if (camera) {
      const { position, quaternion } = camera;
      const pose = [position.x, position.y, position.z, quaternion.x, quaternion.y, quaternion.z,
        quaternion.w, camera.fov, camera.zoom, viewer.canvas.clientWidth, viewer.canvas.clientHeight];
      if (lastPose?.every((value, index) => Object.is(value, pose[index]))) return;
      lastPose = pose;
    }
    cameraChanged = performance.now();
    if (enabled || selectionStarted != null) settled();
  });
  const selectOrToggleAt = (event) => {
    if (isMeasuring()) return false;
    const pointer = event.pointers?.[0] ?? event;
    const rect = viewer.canvas.getBoundingClientRect();
    const hit = viewer.hitTest(pointer.clientX - rect.left, pointer.clientY - rect.top, false);
    if ($('pivot').getAttribute('aria-pressed') === 'true') {
      if (!hit?.intersectPoint || (hit.model && hit.model !== site.model)) {
        notice('Chạm vào bề mặt model để đặt tâm xoay.');
        return true;
      }
      const nav = viewer.navigation;
      nav.setView(nav.getPosition().clone(), hit.intersectPoint);
      nav.setPivotPoint(hit.intersectPoint);
      nav.setPivotSetFlag(true);
      setPressed('pivot', false);
      $('pivot').dataset.active = 'true';
      notice('Đã đặt tâm xoay.');
      return true;
    }
    if (!hit || (hit.model && hit.model !== site.model)) return false;
    const id = site.objectId(hit);
    const tag = site.parentTag(id);
    const faded = site.fragmentOwners.has(hit.fragId);
    if (tag && tag.id !== site.id && !faded && !site.manual.has(id)) {
      choose(tag);
      return true;
    }
    if (enabled && site.id && (tag?.id ?? id) !== site.id && Number.isInteger(id) && id > 0) {
      site.manual.set(id, !faded);
      update();
      return true;
    }
    if (!sample && Number.isInteger(id) && id > 0 && id !== site.id) {
      const name = site.tree.getNodeName(id)?.split('/').filter(Boolean).at(-1) || 'Vật thể ' + id;
      choose({ id, name, kind: 'Vật thể 3D' }, true);
      return true;
    }
    return Boolean(site.id);
  };
  const partTool = new av.ToolInterface();
  partTool.names = ['KmaPartTool'];
  partTool.getPriority = () => 100;
  if (mobile) {
    partTool.handleGesture = mobileGesture;
    viewer.canvas.addEventListener('touchcancel', () => {
      mobileGesture.drag = undefined;
      finishPinch(false);
    });
  }
  partTool.handleSingleTap = selectOrToggleAt;
  partTool.handleSingleClick = (event, button) => button === 0 && selectOrToggleAt(event);
  viewer.toolController.registerTool(partTool);
  viewer.toolController.activateTool(partTool.getName());
}

for (const button of angles) button.onclick = () => {
  setAngle(button.dataset.angle);
  settled();
};
$('deck').onclick = () => {
  $('section-axis').value = '';
  applySection();
  setFloor('');
  if (site.sample) choose(site.index.get(101));
};

function setFloor(code) {
  $('floor').value = code;
  setPressed('pivot', false);
  delete $('pivot').dataset.active;
  if (isMeasuring()) measure.deactivate();
  setPressed('measure', false);
  enabled = false;
  setPressed('surround', false);
  site.resetSelection();
  viewer.clearSelection();
  viewer.isolate(decks.get(code) ?? null, site.model);
  $('surround').disabled = true;
  $('selected').textContent = site.index.size ? 'Chọn support hoặc tuyến' : 'Chạm vật thể để chọn';
  $('mode').textContent = '';
  for (const button of angles) button.setAttribute('aria-pressed', 'false');
  clearTimeout(timer);
  locateTime = updateTime = selectionStarted = undefined;
  metrics();
  notice('');
  if (code) viewer.fitToView(decks.get(code), site.model);
  else site.fitOverview();
}

function applySection() {
  const axis = $('section-axis').value;
  $('section-options').hidden = !axis;
  viewer.setCutPlanes(sectionPlane(site.T, sectionBounds, axis, Number($('section-position').value) / 1000,
    $('section-reverse').getAttribute('aria-pressed') === 'true'));
}

$('floor').onchange = (event) => setFloor(event.currentTarget.value);
$('section-axis').onchange = applySection;
$('section-position').oninput = applySection;
$('section-reverse').onclick = () => {
  setPressed('section-reverse', $('section-reverse').getAttribute('aria-pressed') !== 'true');
  applySection();
};
$('pivot').onclick = () => {
  if (isMeasuring()) {
    measure.deactivate();
    setPressed('measure', false);
  }
  const armed = $('pivot').getAttribute('aria-pressed') !== 'true';
  setPressed('pivot', armed);
  notice(armed ? 'Chạm vào bề mặt model để đặt tâm xoay.' : '');
};
$('query').addEventListener('input', () => results());
$('query').addEventListener('focus', () => results());
$('query').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !$('results').hidden) $('results').querySelector('button')?.click();
  if (event.key === 'Escape') hideResults();
});
document.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('.search')) hideResults();
});
$('surround').onclick = () => {
  enabled = !enabled;
  automatic = true;
  setPressed('surround', enabled);
  if (!enabled) {
    site.clear();
    updateTime = undefined;
    metrics();
  }
  update();
};
$('measure').onclick = async () => {
  try {
    setPressed('pivot', false);
    $('measure').disabled = true;
    measure ??= await viewer.loadExtension('Autodesk.Measure');
    if (isMeasuring()) {
      measure.deactivate();
      update();
    } else {
      measure.activate('distance');
      measure.setFreeMeasureMode(true);
      notice('Chạm vào hai điểm trên model để đo khoảng cách');
    }
    setPressed('measure', isMeasuring());
  } catch (error) {
    console.warn(error);
    notice('Công cụ đo Autodesk chưa khả dụng trên model này.');
  } finally {
    $('measure').disabled = false;
  }
};
launch().catch((error) => { console.error(error); notice(error.message); });
