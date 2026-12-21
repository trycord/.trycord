import { describe, expect, it } from 'vitest';
import { slashInsertion, slashPrefix } from '../../src/features/messages/slashCompletion';

describe('the channel slash picker', () => {
  it('only matches a command prefix at the end of the draft', () => {
    expect(slashPrefix('/', [1, 1])).toBe('');
    expect(slashPrefix('/Sta', [4, 4])).toBe('sta');
    expect(slashPrefix('/status with arguments', [22, 22])).toBeNull();
    expect(slashPrefix('hello /status', [13, 13])).toBeNull();
    expect(slashPrefix('//', [2, 2])).toBeNull();
    expect(slashPrefix('/status', [1, 1])).toBeNull();
    expect(slashPrefix('/status', [1, 7])).toBeNull();
  });
  it('prepares a draft without assigning a required value or sending it', () => {
    const base = { name:'status', appName:'Aurora Clock',description:null };
    expect(slashInsertion({...base, options:[]})).toBe('/status ');
    expect(slashInsertion({...base, options:[{name:'state',type:'choice',choices:['ready','busy'],required:true}]}))
      .toBe('/status state=');
  });
});
