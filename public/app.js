import { createSample } from './sample.js';
import { BUILD, findMainDeck, SiteView, VERSION } from './viewer.js';

const $ = (id) => document.getElementById(id);
const angles = [...document.querySelectorAll('[data-angle]')];
const notice = (message) => { $('notice').textContent = message; };
let viewer, site, preset, measure, enabled = false, automatic = true, timer, selectionStarted, cameraChanged;
let locateTime, updateTime, lastPose;
let sourceLabel;
const setPressed = (id, state) => $(id).setAttribute('aria-pressed', String(state));
const isMeasuring = () => measure?.isActive() === true;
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

function choose(item) {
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
    $('results').hidden = true;
    for (const button of angles) button.disabled = false;
    $('surround').disabled = false;
    site.setAngle('below');
    settled();
  } catch (error) {
    selectionStarted = undefined;
    notice(error.message);
  }
}

function results(showExamples = true) {
  const query = $('query').value.trim().replace(/^\//, '').toUpperCase();
  const candidates = [...site.index.values()].filter(({ name }) => name.toUpperCase().includes(query));
  candidates.sort((a, b) => Number(b.name.toUpperCase() === query) - Number(a.name.toUpperCase() === query));
  const panel = $('results');
  panel.replaceChildren();
  panel.hidden = !query && !showExamples;
  for (const item of candidates.slice(0, 12)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = item.name + ' · ' + item.kind;
    button.addEventListener('click', () => choose(item));
    panel.append(button);
  }
  if (!candidates.length) panel.textContent = 'Không tìm thấy tag trên Main Deck';
}

async function launch() {
  const config = await fetch('/api/config');
  if (config.status === 401) return window.location.assign('/auth/login');
  if (!config.ok) throw new Error('Không đọc được cấu hình Viewer.');
  const { urn, region, cloud } = await config.json();
  $('logout').hidden = !cloud;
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
  const mobile = av.isMobileDevice();
  viewer.setBackgroundColor(27, 44, 52, 17, 29, 35);
  viewer.setGroundShadow(false);
  viewer.setGroundReflection(false);
  const T = window.THREE;
  if (!T) throw new Error('Không khởi tạo được thư viện hình học của Viewer.');
  let model, sample;
  if (urn) {
    notice('Đang tải model KMA từ Autodesk…');
    sourceLabel = 'KMA · Model APS';
    const doc = await new Promise((resolve, reject) => av.Document.load('urn:' + urn, resolve,
      (code) => reject(new Error('Không đọc được model APS. Mã lỗi ' + code + '.'))));
    const root = doc.getRoot();
    const geometry = root.getDefaultGeometry();
    if (!geometry?.is3D()) throw new Error('URN chưa có bản 3D đã chuyển đổi.');
    model = await viewer.loadDocumentNode(doc, geometry, { useConsolidation: false });
    await viewer.waitForLoadDone({ geometry: true, propDb: true });
    if (!model.getInstanceTree()) throw new Error('Bản chuyển đổi chưa cung cấp cây đối tượng.');
    preset = findMainDeck(doc, model, viewer);
    if (preset) viewer.impl.setViewFromCamera(preset, true, true);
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
  document.documentElement.dataset.viewer = VERSION;
  document.documentElement.dataset.build = BUILD;
  $('source').textContent = sourceLabel;
  $('query').disabled = !site.index.size;
  $('deck').disabled = Boolean(urn && !preset);
  $('deck').title = preset || sample ? 'Mở góc nhìn Main Deck' : 'Bản APS chưa nhận diện được góc nhìn đã lưu';
  $('measure').disabled = false;
  $('mode').textContent = sourceLabel;
  notice(site.index.size ? '' : 'Chưa nhận diện được tag /KMA-ELE-MD trong cây đối tượng APS.');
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
    if (!hit || (hit.model && hit.model !== site.model)) return false;
    const id = site.objectId(hit);
    const tag = site.parentTag(id);
    const faded = site.fragmentOwners.has(hit.fragId);
    if (tag && tag.id !== site.id && !faded && !site.manual.has(id)) {
      choose(tag);
      return true;
    }
    if (enabled && site.id && tag?.id !== site.id && Number.isInteger(id)) {
      site.manual.set(id, !faded);
      update();
      return true;
    }
    return Boolean(site.id);
  };
  const partTool = new av.ToolInterface();
  partTool.names = ['KmaPartTool'];
  partTool.getPriority = () => 100;
  partTool.handleSingleTap = selectOrToggleAt;
  partTool.handleSingleClick = (event, button) => button === 0 && selectOrToggleAt(event);
  viewer.toolController.registerTool(partTool);
  viewer.toolController.activateTool(partTool.getName());
}

for (const button of angles) button.onclick = () => {
  site.setAngle(button.dataset.angle);
  settled();
};
$('deck').onclick = () => {
  if (preset) viewer.impl.setViewFromCamera(preset, false, true);
  else if (site.sample) choose(site.index.get(101));
};
$('query').addEventListener('input', () => results());
$('query').addEventListener('focus', () => results());
$('query').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') $('results').querySelector('button')?.click();
  if (event.key === 'Escape') $('results').hidden = true;
});
document.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('.search')) $('results').hidden = true;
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
