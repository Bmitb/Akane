// Fabricated geometry in metres, with example KMA tags for the search workflow.
export async function createSample(viewer, T) {
  const extension = await viewer.loadExtension('Autodesk.Viewing.SceneBuilder');
  const builder = await extension.addNewModel({ modelNameOverride: 'Main Deck · Hình học mẫu' });
  builder.model.getData().metadata['distance unit'] = { value: 'meter' };
  const entries = new Map();
  const fragments = new Map();
  const entriesByFragment = new Map();
  const add = (id, name, kind, color, pieces) => {
    const ids = [];
    for (const [geometry, x, y, z, rotate] of pieces) {
      const buffered = geometry.isBufferGeometry ? geometry : new T.BufferGeometry().fromGeometry(geometry);
      const mesh = new T.Mesh(buffered, new T.MeshPhongMaterial({ color }));
      mesh.matrix.makeRotationZ(rotate || 0);
      mesh.matrix.setPosition(new T.Vector3(x, y, z));
      mesh.dbId = id;
      if (!builder.addMesh(mesh) || !Number.isInteger(mesh.fragId)) {
        throw new Error('SceneBuilder chưa gán được fragment cho hình học mẫu.');
      }
      const fragId = mesh.fragId;
      ids.push(fragId);
      entriesByFragment.set(fragId, id);
    }
    entries.set(id, { id, name, kind });
    fragments.set(id, ids);
  };
  const box = (w, d, h, x, y, z) => [new T.BoxGeometry(w, d, h), x, y, z];
  const pipe = (r, length, x, y, z, rotate) => [new T.CylinderGeometry(r, r, length, 24), x, y, z, rotate];
  add(101, 'KMMD-ES-CL-0001', 'Support thang cáp', 0xd5a930, [
    box(1.65, .16, .14, 0, 0, 0), box(.14,.14,1.05,-.73,0,.54), box(.14,.14,1.05,.73,0,.54),
    box(.29,.32,.09,-.73,0,1.04), box(.29,.32,.09,.73,0,1.04)
  ]);
  const ladder = [];
  for (const x of [-.41, .41]) ladder.push(box(.06,4.8,.14,x,0,.15));
  for (let y = -2.25; y <= 2.25; y += .3) ladder.push(box(.82,.05,.06,0,y,.12));
  add(102, 'MD-CL-LV-750-0001', 'Tuyến thang cáp · B1, B2', 0xa2b0b8, ladder);
  add(201, 'Ống mẫu P-01', '', 0x4db7c2, [pipe(.28, 4.7, 0, -.14, -.47, Math.PI / 2)]);
  add(202, 'Ống mẫu P-02', '', 0x567991, [pipe(.19, 5.0, -.18, -.34, -.93, Math.PI / 2)]);
  add(203, 'Ống mẫu P-03', '', 0x3fa29c, [pipe(.13, 4.6, 1.30, 0, -.18)]);
  add(204, 'Dầm Main Deck', '', 0x839199, [
    box(5.0,.61,.08,0,0,1.11), box(5.0,.17,.37,0,0,1.31), box(5.0,.61,.08,0,0,1.52),
    box(.27,.35,2.6,2.13,0,.12), box(.27,.35,2.6,-2.13,0,.12)
  ]);
  return { model: builder.model, entries, fragments, entriesByFragment };
}
