import { describe, expect, it } from 'vitest';
import { deepLinkPath } from './deepLinks';

const ID = '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b';

describe('deepLinkPath (architecture §6.2)', () => {
  it('WIDGET-3: opens a note', () => {
    expect(deepLinkPath(`selfnotes://notes/${ID}`)).toBe(`/notes/${ID}`);
    expect(deepLinkPath(`selfnotes://notes/${ID}/`)).toBe(`/notes/${ID}`);
    expect(deepLinkPath(`SELFNOTES://notes/${ID.toUpperCase()}`)).toBe(`/notes/${ID}`);
  });

  it('creates a note of the requested type, text by default', () => {
    expect(deepLinkPath('selfnotes://notes/new?type=list')).toBe('/notes/new?type=list');
    expect(deepLinkPath('selfnotes://notes/new?type=text')).toBe('/notes/new?type=text');
    expect(deepLinkPath('selfnotes://notes/new')).toBe('/notes/new?type=text');
    expect(deepLinkPath('selfnotes://notes/new?type=<script>')).toBe('/notes/new?type=text');
  });

  it('NOTE-29: passes shared text and its subject to the new note', () => {
    expect(deepLinkPath('selfnotes://notes/new?type=text&title=Recette&text=Farine%20%26%20oeufs%0A2%20pommes')).toBe(
      '/notes/new?type=text&title=Recette&text=Farine+%26+oeufs%0A2+pommes',
    );
    expect(deepLinkPath('selfnotes://notes/new?type=text&text=https%3A%2F%2Fexample.com')).toBe(
      '/notes/new?type=text&text=https%3A%2F%2Fexample.com',
    );
  });

  it('NOTE-30: opens share links of a server, with that server', () => {
    const token = 'UEzl4fTmrcJcl9KCSqpjoN0h_kUwi6LLACihJfsWmus';
    expect(deepLinkPath(`https://Notes.Example.com/s/${token}`)).toBe(
      `/s/${token}?server=https%3A%2F%2Fnotes.example.com`,
    );
    expect(deepLinkPath(`https://notes.example.com:8443/s/${token}/`)).toBe(
      `/s/${token}?server=https%3A%2F%2Fnotes.example.com%3A8443`,
    );
  });

  it('ignores anything else', () => {
    expect(deepLinkPath('https://notes.example.com/notes/new')).toBeNull();
    expect(deepLinkPath('http://notes.example.com/s/abcdefghijklmnopqrstuvwxyz')).toBeNull();
    expect(deepLinkPath('https://notes.example.com/s/short')).toBeNull();
    expect(deepLinkPath('selfnotes://settings')).toBeNull();
    expect(deepLinkPath('selfnotes://notes/not-an-id')).toBeNull();
    expect(deepLinkPath(`selfnotes://notes/${ID}/../../settings`)).toBeNull();
    expect(deepLinkPath('selfnotes://notes/%2F%2Fevil.example.com')).toBeNull();
    expect(deepLinkPath('')).toBeNull();
  });
});
