import { letterboxdRows, parseCsv } from '../letterboxd';

test('CSV fields with commas and quotes are read whole', () => {
  expect(parseCsv('Name,Year\n"Paris, Texas",1984\n"The ""Real"" One",2001\n')).toEqual([
    ['Name', 'Year'], ['Paris, Texas', '1984'], ['The "Real" One', '2001'],
  ]);
});

test('Letterboxd ratings, watched and watchlist files are recognized', () => {
  const r = letterboxdRows('ratings.csv', 'Date,Name,Year,Letterboxd URI,Rating\r\n2024-01-05,Heat,1995,https://boxd.it/x,4.5\r\n');
  expect(r.kind).toBe('ratings');
  expect(r.rows).toEqual([{ name: 'Heat', year: '1995', date: '2024-01-05', rating: '4.5' }]);
  expect(letterboxdRows('watchlist.csv', 'Date,Name,Year,Letterboxd URI\n2024-02-01,Up,2009,x\n').kind).toBe('watchlist');
  expect(letterboxdRows('export.csv', 'Date,Name,Year,Letterboxd URI\n2024-02-01,Up,2009,x\n').kind).toBe('watched');
  expect(letterboxdRows('notes.csv', 'Title\nx\n').rows).toEqual([]);
});
