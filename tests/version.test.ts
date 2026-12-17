import { describe, expect, it } from 'vitest';
import { shownVersion } from '../src/core/version';
import { fmt } from '../src/engine/i18n';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import pkg from '../package.json';

describe('shownVersion', () => {
  it('drops a zero patch and keeps the stage', () => {
    expect(shownVersion('0.2.0-alpha')).toEqual({ stage: 'alpha', number: '0.2' });
  });

  it('keeps a patch that is not zero', () => {
    expect(shownVersion('0.2.1-alpha')).toEqual({ stage: 'alpha', number: '0.2.1' });
  });

  it('shows a release as its number alone', () => {
    expect(shownVersion('1.0.0')).toEqual({ stage: 'release', number: '1.0' });
    expect(shownVersion('1.2.3')).toEqual({ stage: 'release', number: '1.2.3' });
  });

  it('reads beta and rc, ignores a counter and build metadata', () => {
    expect(shownVersion('0.3.0-beta.2')).toEqual({ stage: 'beta', number: '0.3' });
    expect(shownVersion('1.0.0-RC.1+sha.abc')).toEqual({ stage: 'rc', number: '1.0' });
  });

  it('shows what it cannot read as written', () => {
    expect(shownVersion('0.2.0-nightly')).toEqual({ stage: 'release', number: '0.2-nightly' });
    expect(shownVersion('dev')).toEqual({ stage: 'release', number: 'dev' });
  });
});

describe('the version on the title screen', () => {
  const label = (table: typeof fr, semver: string): string => {
    const { stage, number } = shownVersion(semver);
    return fmt(table.title.version[stage], { n: number });
  };

  it('reads « Alpha 0.2 » in both languages for 0.2.0-alpha', () => {
    expect(label(fr, '0.2.0-alpha')).toBe('Alpha 0.2');
    expect(label(en, '0.2.0-alpha')).toBe('Alpha 0.2');
    expect(fmt(fr.title.version.named, { label: label(fr, '0.2.0-alpha') })).toBe('Version Alpha 0.2');
    expect(fmt(en.title.version.named, { label: label(en, '0.2.0-alpha') })).toBe('Version Alpha 0.2');
  });

  it('is read from package.json, which says Alpha 0.10', () => {
    expect(pkg.version).toBe('0.10.0-alpha');
    expect(label(fr, pkg.version)).toBe('Alpha 0.10');
    expect(label(en, pkg.version)).toBe('Alpha 0.10');
  });
});
