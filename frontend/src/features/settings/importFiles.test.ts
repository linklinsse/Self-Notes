import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { batches, readImportFiles } from './importFiles';

const file = (name: string, content: string | Uint8Array) =>
  new File([typeof content === 'string' ? content : new Uint8Array(content)], name);

describe('NOTE-25: reading the files to import', () => {
  it('takes the notes and the category colors from a zip, and plain note files', async () => {
    const zip = zipSync({
      'notes/Courses.md': strToU8('- [ ] Lait'),
      'notes/old.txt': strToU8('texte'),
      'categories.json': strToU8(JSON.stringify([{ name: 'Maison', color: '#E57373' }, { name: 'bad', color: 'red' }])),
      '__MACOSX/notes/._Courses.md': strToU8('junk'),
      'image.png': new Uint8Array([1, 2, 3]),
    });
    const result = await readImportFiles([file('export.zip', zip), file('Idée.md', '# Idée'), file('photo.jpg', 'x')]);
    expect(result.files).toEqual([
      { name: 'notes/Courses.md', content: '- [ ] Lait' },
      { name: 'notes/old.txt', content: 'texte' },
      { name: 'Idée.md', content: '# Idée' },
    ]);
    expect(result.categories).toEqual([{ name: 'Maison', color: '#E57373' }]);
  });

  it('cuts the files into batches of at most 50 files and about 4 MB', () => {
    const small = Array.from({ length: 120 }, (_, i) => ({ name: `${i}.md`, content: 'x' }));
    expect(batches(small).map((b) => b.length)).toEqual([50, 50, 20]);
    const big = Array.from({ length: 3 }, (_, i) => ({ name: `${i}.md`, content: 'x'.repeat(1_500_000) }));
    expect(batches(big).map((b) => b.length)).toEqual([1, 1, 1]);
    expect(batches([])).toEqual([]);
  });
});
