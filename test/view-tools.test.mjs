import assert from 'node:assert/strict';
import test from 'node:test';
import { indexDecks, sectionPlane } from '../public/view-tools.js';

test('nhận diện cụm sàn DDA và bỏ qua các nhánh con khi đã tìm thấy cụm cha', () => {
  const labels = ['root', 'DDA-ELE-MD', 'MD', 'DDA-INS-MD', 'DDA-TEL-SCD', 'DDA-INS_F', '/G/CD', 'DDA-WSP', 'MD-CL-01'];
  const tree = {
    getRootId: () => 0,
    getNodeName: (id) => labels[id],
    enumNodeChildren: (id, callback) => ({ 0: [1, 3, 4, 5, 6, 7, 8], 1: [2] }[id] ?? []).some(callback)
  };
  assert.deepEqual([...indexDecks(tree)], [['SCD', [4]], ['CD', [6]], ['WSP', [7]], ['MD', [3, 1]]]);
});

test('mặt cắt dùng tọa độ model và đảo phía qua cùng một mặt phẳng', () => {
  class Vector4 extends Array {
    constructor(...values) { super(...values); }
  }
  const bounds = { min: { x: -10, y: -6, z: 12 }, max: { x: 30, y: 18, z: 22 }, isEmpty: () => false };
  assert.deepEqual([...sectionPlane({ Vector4 }, bounds, 'x', .25, false)[0]], [1, 0, 0, -0]);
  assert.deepEqual([...sectionPlane({ Vector4 }, bounds, 'z', .6, true)[0]], [0, 0, -1, 18]);
  assert.deepEqual(sectionPlane({ Vector4 }, bounds, '', 0, false), []);
});
