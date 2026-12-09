export const VERSION = '7.117.0';
export const BUILD = '9';
const elevations = { below: -65, side: 0, above: 65 };
const kinds = { LADDERSUP: 'Support thang cáp', TRAYSUP: 'Support máng cáp', TRAYSUPP: 'Support máng cáp',
  LGHTSUP: 'Support đèn', SUPP: 'Support', SUPPORT: 'Support', SUPPORTS: 'Support',
  LADDER: 'Tuyến thang cáp', TRAY: 'Tuyến máng cáp', TRAYFUTURE: 'Tuyến máng',
  TRAYH: 'Tuyến máng', EQUI: 'Thiết bị', ELEQUI: 'Thiết bị điện', EQUIFUTURE: 'Thiết bị tương lai' };
const searchZonePattern = /^DDA-(?:(?:ELE|INS|TEL)-(?:MD|WSP|CD|SCD)|INS_F|TEL_H)$/;
const tagPattern = /^(?:KMMD-(?:ES|IS)-(?:CL|CT)-[\w-]+|MD-(?:CL|CT)-[\w-]+)$/i;
const clean = (name) => String(name || '').trim().replace(/^\/+/, '');
const end = (path) => clean(path).split('/').at(-1);
const categoryKey = (name) => name.replace(/[ _-]+/g, '').toUpperCase();
const isSupport = (kind) => kind?.startsWith('Support');
const supportName = (name) => /^(?=.*\d)[\w.-]+$/i.test(name) && !/^(?:B\d+|[\d.]+)$/i.test(name);
const objectName = (name) => /[a-z]/i.test(name) && !/^(?:[a-z ]+ \d+ of |B\d+$)/i.test(name);

export function normalizeSearchCode(value) {
  return clean(value).replace(/\s*[-‐‑‒–—−]\s*/g, '-').toUpperCase();
}

export function indexTree(tree) {
  const index = new Map();
  const pending = [[tree.getRootId(), '', undefined]];
  while (pending.length) {
    const [id, parentZone, parentKind] = pending.pop();
    const path = clean(tree.getNodeName(id));
    // Scope follows tree ancestry. A node's path-like label can name a different zone.
    const label = path.toUpperCase();
    const isZone = searchZonePattern.test(label);
    const zone = isZone ? label : parentZone;
    let kind = isZone ? undefined : parentKind;
    if (zone && !isZone && !kind) {
      kind = kinds[categoryKey(end(path))] ?? 'Vật thể 3D';
    } else if (zone && kind && objectName(path)) {
      const support = isSupport(kind) && supportName(path);
      const route = zone === 'DDA-ELE-MD' && (kind === kinds.LADDER || kind === kinds.TRAY) && tagPattern.test(path);
      const itemKind = isSupport(kind) && !support ? 'Vật thể 3D' : kind;
      const branches = [];
      tree.enumNodeChildren(id, (child) => {
        const branch = end(tree.getNodeName(child));
        if (/^B\d+$/i.test(branch)) branches.push(branch);
      });
      index.set(id, { id, zone, name: path, kind: itemKind + (branches.length ? ' · ' + branches.join(', ') : ''),
        locateOnTap: support || route });
      if (support || !isSupport(kind)) continue;
    }
    tree.enumNodeChildren(id, (child) => { pending.push([child, zone, kind]); });
  }
  return index;
}

export function findMainDeck(doc, model, viewer) {
  const nodes = doc.getRoot().search({ type: 'view' });
  const node = nodes.find((view) => view.name().trim().toLowerCase() === 'main deck');
  if (node) {
    const view = node.data.isViewpoint && model.loader?.svf?.viewpoints?.[node.data.entry];
    const data = view?.camera ? viewer.getViewpointCamData(view.camera) : node.data.camera;
    const camera = data && viewer.getCameraFromViewArray(data, model);
    if (camera) return camera;
  }
  const cameras = model.getData().cameras || [];
  return cameras.find((item) => String(item.name || '').trim().toLowerCase() === 'main deck') ?? null;
}

export class SiteView {
  constructor(viewer, model, sample, T, useScreenDoor) {
    Object.assign(this, { viewer, model, sample, T, useScreenDoor });
    this.tree = model.getInstanceTree();
    this.index = sample ? new Map([...sample.entries].filter(([, item]) => item.kind)) : indexTree(this.tree);
    this.searchEntries = [...this.index.values()]
      .map((item) => ({ ...item, code: normalizeSearchCode(item.name) }))
      .sort((a, b) => a.code.localeCompare(b.code));
    this.list = model.getFragmentList();
    this.cache = new Map();
    this.originals = new Map();
    this.clones = new WeakMap();
    this.fragmentOwners = new Map();
    this.manual = new Map();
    model.unconsolidate?.();
  }

  fragmentIds(id) {
    if (this.sample) return this.sample.fragments.get(id) || [];
    if (!this.cache.has(id)) {
      const fragments = new Set();
      this.tree.enumNodeFragments(id, (frag) => { fragments.add(frag); }, true);
      this.cache.set(id, [...fragments]);
    }
    return this.cache.get(id);
  }

  parentTag(id) {
    for (let node = id, count = 0; Number.isInteger(node) && node > 0 && count < 120; count++) {
      const item = this.index.get(node);
      if (item && item.locateOnTap !== false) return item;
      node = this.tree?.getNodeParentId(node);
    }
  }

  objectId(hit) {
    return this.sample ? (this.sample.entriesByFragment.get(hit.fragId) ?? hit.dbId) : hit.dbId;
  }

  bounds(id) {
    const box = new this.T.Box3().makeEmpty();
    const tmp = new this.T.Box3();
    for (const frag of this.fragmentIds(id)) {
      this.list.getWorldBounds(frag, tmp);
      if (!tmp.isEmpty()) box.union(tmp);
    }
    return box;
  }

  choose(id) {
    const box = this.bounds(id);
    if (box.isEmpty()) throw new Error('Chưa tải được hình học của vật thể này.');
    this.clear();
    this.id = id;
    this.box = box;
    this.focus = box.getCenter(new this.T.Vector3());
    this.targetFragments = new Set(this.fragmentIds(id));
    this.probes = this.makeProbes();
  }

  makeProbes() {
    const points = [this.focus];
    const { Vector3 } = this.T;
    // Sample across the assembly envelope and across individual members.
    for (const x of [.12, .5, .88]) for (const y of [.12, .5, .88]) for (const z of [.12, .5, .88]) {
      if (x === .5 && y === .5 && z === .5) continue;
      points.push(this.box.min.clone().add(new Vector3(
        (this.box.max.x - this.box.min.x) * x, (this.box.max.y - this.box.min.y) * y,
        (this.box.max.z - this.box.min.z) * z)));
    }
    const ids = [...this.targetFragments];
    const member = new this.T.Box3();
    const step = Math.max(1, Math.ceil(ids.length / 16));
    for (let i = 0; i < ids.length; i += step) {
      this.list.getWorldBounds(ids[i], member);
      if (!member.isEmpty()) points.push(member.getCenter(new Vector3()));
    }
    return points;
  }

  fitOverview() {
    const nav = this.viewer.navigation;
    if (!this.overviewBounds) {
      const full = this.model.getBoundingBox();
      if (!full || full.isEmpty()) return;
      const { Box3, Vector3 } = this.T;
      const box = new Box3();
      const lows = [[], [], []], highs = [[], [], []];
      const count = this.list.getCount();
      // Very distant fragments stay visible, but shouldn't set the opening zoom.
      for (let i = 0, step = Math.max(1, Math.ceil(count / 5000)); i < count; i += step) {
        box.makeEmpty();
        this.list.getWorldBounds(i, box);
        if (box.isEmpty() || !box.min.toArray().concat(box.max.toArray()).every(Number.isFinite)) continue;
        for (let axis = 0; axis < 3; axis++) {
          lows[axis].push(box.min.getComponent(axis));
          highs[axis].push(box.max.getComponent(axis));
        }
      }
      const trim = Math.floor(lows[0].length * .005);
      this.overviewBounds = full.clone();
      if (trim > 0) {
        const min = new Vector3(), max = new Vector3();
        for (let axis = 0; axis < 3; axis++) {
          min.setComponent(axis, lows[axis].sort((a, b) => a - b)[trim]);
          max.setComponent(axis, highs[axis].sort((a, b) => b - a)[trim]);
        }
        box.set(min, max);
        if (!box.isEmpty() && box.getSize(new Vector3()).lengthSq() > 0) {
          this.overviewBounds.copy(box).expandByScalar(box.getSize(new Vector3()).length() * .045);
        }
      }
    }
    nav.setRequestTransition(false);
    if (this.overviewPose) nav.setView(...this.overviewPose);
    nav.fitBounds(true, this.overviewBounds, true, false);
    nav.setPivotPoint(this.overviewBounds.getCenter(new this.T.Vector3()));
    this.overviewPose ??= [nav.getPosition().clone(), nav.getTarget().clone()];
  }

  setAngle(key, frameSelection = false) {
    if (!Object.hasOwn(elevations, key)) return false;
    const { Vector3 } = this.T;
    const nav = this.viewer.navigation;
    const target = nav.getTarget().clone();
    const offset = nav.getPosition().clone().sub(target);
    const focus = frameSelection && this.focus ? this.focus : target;
    let distance = offset.length();
    if (frameSelection && this.box) {
      const fov = Math.max(15, nav.getVerticalFov() || 45);
      const { clientWidth, clientHeight } = this.viewer.canvas;
      const aspect = Math.min(1, clientWidth / Math.max(1, clientHeight));
      if (aspect > 0) {
        const diameter = this.box.getSize(new Vector3()).length();
        distance = Math.max(diameter * 1.2 / (2 * Math.tan(fov * Math.PI / 360) * aspect), .1);
      }
    }
    if (!Number.isFinite(distance) || distance <= 0) return false;

    const vertical = this.sample ? new Vector3(0, 0, 1) : nav.getWorldUpVector().clone().normalize();
    const heading = offset.normalize();
    heading.addScaledVector(vertical, -heading.dot(vertical));
    if (heading.lengthSq() < .001) {
      heading.crossVectors(nav.getWorldRightVector(), vertical);
      if (heading.lengthSq() < .001) {
        heading.set(Math.abs(vertical.x) < .9 ? 1 : 0, Math.abs(vertical.x) < .9 ? 0 : 1, 0);
        heading.addScaledVector(vertical, -heading.dot(vertical));
      }
    }
    const elevation = elevations[key] * Math.PI / 180;
    const direction = heading.normalize().multiplyScalar(Math.cos(elevation)).addScaledVector(vertical, Math.sin(elevation));
    const cameraUp = vertical.clone().addScaledVector(direction, -vertical.dot(direction)).normalize();
    const eye = focus.clone().addScaledVector(direction, distance);
    // Apply the final pose directly, avoiding intermediate views across the model.
    nav.setRequestTransition(false);
    nav.setView(eye, focus, cameraUp);
    nav.setPivotPoint(focus);
    return true;
  }

  cast(point, hits) {
    const screen = this.viewer.worldToClient(point);
    const { clientWidth: w, clientHeight: h } = this.viewer.canvas;
    if (screen.x < 0 || screen.x >= w || screen.y < 0 || screen.y >= h) return;
    const impl = this.viewer.impl;
    impl.castRayViewport(impl.clientToViewport(screen.x, screen.y), false, undefined, undefined, hits);
  }

  blockers() {
    const result = new Map();
    const camera = this.viewer.navigation.getPosition();
    const scale = this.box.getSize(new this.T.Vector3()).length();
    const nearby = this.box.clone().expandByScalar(Math.max(scale * 1.2, .05));
    const forward = this.viewer.navigation.getTarget().clone().sub(camera);
    for (const probe of this.probes) {
      if (probe.clone().sub(camera).dot(forward) <= 0) continue;
      const hits = [];
      this.cast(probe, hits);
      hits.sort((a, b) => a.distance - b.distance);
      const target = hits.find((hit) => this.targetFragments.has(hit.fragId));
      if (!target) continue;
      for (const hit of hits) {
        if (hit.distance >= target.distance - Math.max(scale * .0001, 1e-7)) break;
        if (!hit.point || !nearby.containsPoint(hit.point) || this.targetFragments.has(hit.fragId)) continue;
        const id = this.objectId(hit);
        if (Number.isInteger(id)) result.set(id, true);
      }
    }
    return result;
  }

  fade(id, desired) {
    let changed = false;
    for (const frag of this.fragmentIds(id)) {
      if (this.targetFragments?.has(frag)) continue;
      desired.set(frag, id);
      if (this.originals.has(frag)) continue;
      const original = this.list.getMaterial(frag);
      if (!original?.clone) continue;
      let translucent = this.clones.get(original);
      if (!translucent) {
        // Keep the original material shared with other geometry intact.
        const materials = this.viewer.impl.matman();
        translucent = materials.cloneMaterial(original, this.model);
        if (this.useScreenDoor && !original.transparent) {
          // Keep the fragment in the opaque pass on mobile GPUs and leave 3 of 4
          // pixels open. This preserves depth testing with geometry behind it.
          const phase = original.id % 4;
          translucent.defines = { ...translucent.defines, KMA_SCREEN_DOOR_PHASE: phase };
          translucent.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace(/void\s+main\s*\(\s*(?:void\s*)?\)\s*\{/,
              `$&
              vec2 kmaCell = mod(floor(gl_FragCoord.xy), 2.0);
              if (kmaCell.x + kmaCell.y * 2.0 != float(KMA_SCREEN_DOOR_PHASE)) discard;`);
          };
        } else {
          translucent.transparent = true;
          translucent.depthWrite = false;
          translucent.opacity = Math.min(original.opacity ?? 1, .25);
        }
        materials.addMaterial('kma-fade-' + this.model.id + '-' + original.id, translucent, true);
        translucent.needsUpdate = true;
        this.clones.set(original, translucent);
      }
      this.list.setMaterial(frag, translucent);
      this.originals.set(frag, { original, translucent });
      changed = true;
    }
    return changed;
  }

  update(auto) {
    const desired = new Map();
    let changed = false;
    const items = auto && this.probes && this.viewer.impl.castRayViewport ? this.blockers() : new Map();
    for (const [id, fade] of this.manual) items.set(id, fade);
    for (const [id, fade] of items) if (fade && this.fade(id, desired)) changed = true;
    for (const [frag, { original, translucent }] of this.originals) {
      if (desired.has(frag)) continue;
      if (this.list.getMaterial(frag) === translucent) {
        this.list.setMaterial(frag, original);
        changed = true;
      }
      this.originals.delete(frag);
    }
    this.fragmentOwners = new Map([...desired].filter(([frag]) => this.originals.has(frag)));
    if (changed) this.viewer.impl.sceneUpdated(true);
  }

  clear() {
    this.manual.clear();
    this.update(false);
  }

  resetSelection() {
    this.clear();
    this.id = undefined;
    this.box = undefined;
    this.focus = undefined;
    this.targetFragments?.clear();
    this.probes = undefined;
  }
}
