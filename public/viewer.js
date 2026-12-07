export const VERSION = '7.117.0';
export const BUILD = '4';
const kinds = { LADDERSUP: 'Support thang cáp', TRAYSUPP: 'Support máng cáp',
  LADDER: 'Tuyến thang cáp', TRAY: 'Tuyến máng cáp' };
const tagPattern = /^(?:KMMD-(?:ES|IS)-(?:CL|CT)-[\w-]+|MD-(?:CL|CT)-[\w-]+)$/i;
const clean = (name) => String(name || '').trim().replace(/^\/+/, '');
const end = (path) => clean(path).split('/').at(-1);

export function indexTree(tree) {
  const index = new Map();
  const pending = [[tree.getRootId(), false, undefined]];
  while (pending.length) {
    const [id, parentZone, parentKind] = pending.pop();
    const path = clean(tree.getNodeName(id));
    const name = end(path);
    const zone = parentZone || path.split('/').includes('KMA-ELE-MD');
    const kind = zone && (Object.hasOwn(kinds, name) ? kinds[name] : parentKind);
    if (zone && kind && tagPattern.test(name)) {
      const branches = [];
      tree.enumNodeChildren(id, (child) => {
        const branch = end(tree.getNodeName(child));
        if (/^B\d+$/i.test(branch)) branches.push(branch);
      });
      index.set(id, { id, name, kind: kind + (branches.length ? ' · ' + branches.join(', ') : '') });
      continue;
    }
    tree.enumNodeChildren(id, (child) => pending.push([child, zone, kind]));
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
      this.tree.enumNodeFragments(id, (frag) => fragments.add(frag), true);
      this.cache.set(id, [...fragments]);
    }
    return this.cache.get(id);
  }

  parentTag(id) {
    for (let node = id, count = 0; Number.isInteger(node) && node > 0 && count < 120; count++) {
      if (this.index.has(node)) return this.index.get(node);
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
    if (box.isEmpty()) throw new Error('Chưa tải được hình học của tag này.');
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

  setAngle(key) {
    const { Vector3 } = this.T;
    const nav = this.viewer.navigation;
    const vertical = this.sample ? new Vector3(0, 0, 1) : nav.getWorldUpVector().clone().normalize();
    const right = nav.getWorldRightVector().clone();
    right.addScaledVector(vertical, -right.dot(vertical));
    if (right.lengthSq() < .01) {
      right.set(1, 0, 0);
      if (Math.abs(right.dot(vertical)) > .9) right.set(0, 1, 0);
      right.addScaledVector(vertical, -right.dot(vertical));
    }
    right.normalize();
    this.heading ??= new Vector3().crossVectors(right, vertical).normalize();
    const elevation = { below: -74, side: 0, above: 74 }[key] * Math.PI / 180;
    const direction = this.heading.clone().multiplyScalar(Math.cos(elevation)).addScaledVector(vertical, Math.sin(elevation));
    const cameraUp = vertical.clone().addScaledVector(direction, -vertical.dot(direction)).normalize();
    const fov = Math.max(15, nav.getVerticalFov() || 45);
    const size = this.box.getSize(new Vector3()).length();
    const canvas = this.viewer.canvas;
    const fit = Math.min(1, canvas.clientWidth / Math.max(1, canvas.clientHeight));
    const distance = Math.max(size * 1.2 / (2 * Math.tan(fov * Math.PI / 360) * fit), .1);
    const eye = this.focus.clone().addScaledVector(direction, distance);
    nav.setPivotPoint(this.focus);
    nav.setRequestTransitionWithUp(true, eye, this.focus, fov, cameraUp, vertical, this.focus);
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
}
