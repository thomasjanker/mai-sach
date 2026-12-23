import { expect, it } from 'vitest';
import { anschluss } from './adresse';

it('IPv4 bleibt einzeln, IPv6 zählt je /64, gleich geschrieben oder nicht', () => {
  expect(anschluss('93.228.141.41')).toBe('93.228.141.41');
  expect(anschluss('::ffff:93.228.141.41')).toBe('93.228.141.41');
  const netz = '2a03:4000:6:d6b5::/64';
  for (const ip of ['2a03:4000:6:d6b5::1', '2a03:4000:6:d6b5:ffff:1:2:3', '2A03:4000:0006:d6b5:0:0:0:9']) expect(anschluss(ip)).toBe(netz);
  expect(anschluss('2a03:4000:6:d6b6::1')).not.toBe(netz);
  expect(anschluss('2a03::1')).toBe('2a03:0:0:0::/64');
  expect(anschluss('::1')).toBe('0:0:0:0::/64');
});
