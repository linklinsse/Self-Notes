import { describe, expect, it } from 'vitest';
import { type FormatAction, applyEdit, formatEdit } from './format';

/** Applies an action to text where « and » mark the selection, and returns the result marked the same way. */
function run(marked: string, action: FormatAction): string {
  const start = marked.indexOf('«');
  const end = marked.indexOf('»') - 1;
  const text = marked.replace('«', '').replace('»', '');
  const edit = formatEdit(text, start, end, action);
  const out = applyEdit(text, edit);
  return `${out.slice(0, edit.selStart)}«${out.slice(edit.selStart, edit.selEnd)}»${out.slice(edit.selEnd)}`;
}

describe('NOTE-27: Markdown toolbar', () => {
  it('wraps the selection, or a placeholder, and unwraps it again', () => {
    expect(run('Un «mot» ici', 'bold')).toBe('Un **«mot»** ici');
    expect(run('Un **«mot»** ici', 'bold')).toBe('Un «mot» ici');
    expect(run('Un «» ici', 'italic')).toBe('Un *«italic»* ici');
    expect(run('«x»', 'strike')).toBe('~~«x»~~');
    expect(run('«x»', 'code')).toBe('`«x»`');
  });

  it('makes links with the address selected', () => {
    expect(run('Voir «le site»', 'link')).toBe('Voir [le site](«https://»)');
    expect(run('«»', 'link')).toBe('[text](«https://»)');
  });

  it('adds and removes line prefixes on every selected line', () => {
    expect(run('Lait\n«Pain\nBeurre»', 'task')).toBe('Lait\n«- [ ] Pain\n- [ ] Beurre»');
    expect(run('«- [ ] Pain\n- [ ] Beurre»', 'task')).toBe('«Pain\nBeurre»');
    expect(run('«un\ndeux\ntrois»', 'numbered')).toBe('«1. un\n2. deux\n3. trois»');
    expect(run('«- un\n- deux»', 'numbered')).toBe('«1. un\n2. deux»');
    expect(run('Titre«»', 'heading')).toBe('## Titre«»');
    expect(run('## Titre«»', 'heading')).toBe('Titre«»');
    expect(run('Cit«»ation', 'quote')).toBe('> Cit«»ation');
    expect(run('- [ ] Lait«»', 'bullet')).toBe('- Lait«»');
  });

  it('puts code blocks on their own lines', () => {
    expect(run('Avant «x = 1»', 'codeblock')).toBe('Avant \n```\n«x = 1»\n```\n');
    expect(run('«»', 'codeblock')).toBe('```\n«code»\n```\n');
  });
});
