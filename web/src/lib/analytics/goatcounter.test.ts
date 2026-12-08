import { describe, expect, it } from 'vitest';
import {
  buildGoatCounterEndpoint,
  parseGoatCounterCode,
} from './goatcounter';

describe('parseGoatCounterCode', () => {
  it('accepts bare lowercase site codes', () => {
    expect(parseGoatCounterCode('ulm-twin')).toBe('ulm-twin');
    expect(parseGoatCounterCode('  UlmTwin2026  ')).toBe('ulmtwin2026');
  });

  it('normalizes pasted goatcounter.com hostnames and URLs', () => {
    expect(parseGoatCounterCode('ulm-twin.goatcounter.com')).toBe('ulm-twin');
    expect(parseGoatCounterCode('https://ulm-twin.goatcounter.com/')).toBe(
      'ulm-twin'
    );
    expect(parseGoatCounterCode('http://ulm-twin.goatcounter.com/count')).toBe(
      'ulm-twin'
    );
  });

  it('rejects empty or unsafe values', () => {
    expect(parseGoatCounterCode(undefined)).toBeNull();
    expect(parseGoatCounterCode('')).toBeNull();
    expect(parseGoatCounterCode('   ')).toBeNull();
    expect(parseGoatCounterCode('-invalid')).toBeNull();
    expect(parseGoatCounterCode('evil.example.com')).toBeNull();
    expect(parseGoatCounterCode('foo<script>')).toBeNull();
  });
});

describe('buildGoatCounterEndpoint', () => {
  it('builds the official GoatCounter count endpoint', () => {
    expect(buildGoatCounterEndpoint('ulm-twin')).toBe(
      'https://ulm-twin.goatcounter.com/count'
    );
  });
});
