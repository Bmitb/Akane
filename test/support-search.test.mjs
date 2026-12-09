import assert from 'node:assert/strict';
import test from 'node:test';
import { indexTree, normalizeSearchCode, SiteView } from '../public/viewer.js';

test('chuẩn hóa mã support dán từ bản vẽ vào ô tìm', () => {
  assert.equal(normalizeSearchCode(' /ddcd – is ‑ cl − 0001 '), 'DDCD-IS-CL-0001');
  assert.equal(normalizeSearchCode('I-WSP-TU-TT450/B1_F'), 'I-WSP-TU-TT450/B1_F');
});

test('tìm tên trong đúng nhánh DDA và giữ cách định vị support trên model', () => {
  const nodes = new Map([
    [1, ['DDA', [2, 13, 15, 17, 18, 19, 20, 21]]],
    [2, ['Ống', []]],
    [3, ['/DDA-ELE-MD/TRAYSUP', [5, 6]]],
    [4, ['/DDA-ELE-MD/LADDER', [7]]],
    [5, ['MD-CT-SUP-001', [8]]],
    [6, ['MD-CT-SUP-002', []]],
    [7, ['MD-CL-003', []]],
    [8, ['B1', []]],
    [9, ['/DDA-INS-CD/SUPP', [10]]],
    [10, ['DDCD-IS-CL-0001', []]],
    [11, ['/DDA-ELE-MD/LGHTSUP', [12]]],
    [12, ['EL-7320-33B.01-S_LJ-05', []]],
    [13, ['/DDA-STR-MD', [22]]],
    [14, ['MD-CT-SUP-009', []]],
    [15, ['/DDA-INS_F', [23, 32]]],
    [16, ['DDWP-IS-TT-0002_F', []]],
    [17, ['/DDA-ELE-MD', [3, 4, 11, 24]]],
    [18, ['/DDA-INS-CD', [9]]],
    [19, ['/DDA-TEL_H', [25]]],
    [20, ['/DDA-ELE-OTHER', [26]]],
    [21, ['/DDA-TEL-WSP', [27]]],
    [22, ['/DDA-ELE-MD/TRAYSUP', [14]]],
    [23, ['/DDA-INS-WSP/SUPP', [16]]],
    [24, ['/DDA-ELE-MD/EQUI', [28]]],
    [25, ['/DDA-TEL-MD/SUPP', [29]]],
    [26, ['LADDERSUP', [30]]],
    [27, ['TRAYSUP', [31]]],
    [28, ['EL-7320-33B.01', []]],
    [29, ['TEL-H-SUP-001', []]],
    [30, ['ELE-OUTSIDE-001', []]],
    [31, ['TEL-WSP-SUP-001', []]],
    [32, ['/DDA-INS-WSP/TRAY_FUTURE', [33]]],
    [33, ['I-WSP-TU-TT450/B1_F', [34]]],
    [34, ['BRANCH 1 of PIPE /I-WSP-TU-TT450/B1_F', []]]
  ]);
  const tree = {
    getRootId: () => 1,
    getNodeName: (id) => nodes.get(id)[0],
    enumNodeChildren(id, callback) {
      for (const child of nodes.get(id)[1]) if (callback(child)) break;
    }
  };
  const index = indexTree(tree);
  assert.deepEqual([...index.keys()].sort((a, b) => a - b), [5, 6, 7, 10, 12, 16, 28, 29, 31, 33]);
  assert.equal(index.get(5).kind, 'Support máng cáp · B1');
  assert.equal(index.get(5).locateOnTap, true);
  assert.equal(index.get(7).kind, 'Tuyến thang cáp');
  assert.equal(index.get(7).locateOnTap, true);
  assert.equal(index.get(28).locateOnTap, false);
  assert.equal(index.get(33).name, 'I-WSP-TU-TT450/B1_F');
  assert.equal(index.get(33).zone, 'DDA-INS_F');
});

test('định vị support dùng toàn bộ hình học của cụm được chọn', () => {
  const site = {
    cache: new Map(),
    tree: {
      enumNodeFragments(id, callback, recursive) {
        assert.equal(id, 5);
        assert.equal(recursive, true);
        for (const fragment of [21, 22, 22, 23]) if (callback(fragment)) break;
      }
    }
  };
  assert.deepEqual(SiteView.prototype.fragmentIds.call(site, 5), [21, 22, 23]);
});
