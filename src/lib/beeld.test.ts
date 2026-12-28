import { describe, expect, it } from 'vitest';
import { blobNaarBase64, middelpunt, schaalVoor } from './beeld';

describe('beeldrekenwerk', () => {
  it('schaal en middelpunt', () => {
    expect(schaalVoor(4000, 3000, 2000)).toBe(0.5);
    expect(schaalVoor(100, 50, 2000)).toBe(1);
    expect(
      middelpunt([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 20 },
        { x: 0, y: 20 },
      ]),
    ).toEqual({ x: 5, y: 10 });
  });
  it('base64', async () => {
    expect(await blobNaarBase64(new Blob(['hallo']))).toBe(btoa('hallo'));
  });
});
