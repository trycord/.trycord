// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AdminPageBlockEditor } from '../../src/screens/AdminPageBlockEditor';
import { pageSourceFormat } from '../../src/platform/legacy';

afterEach(cleanup);
const button = (name: string) => screen.getByRole('button', { name });
const field = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), {target:{value}});
const renderBlock = (source: string) => {
  const block = pageSourceFormat.decode(source).blocks[0];
  const apply = vi.fn();
  expect(block).toBeTruthy();
  render(<AdminPageBlockEditor block={block!} number={1} close={() => {}} onApply={apply} />);
  return apply;
};

it('edits ordered lists and preserves item text after additions and removals', () => {
  const apply = renderBlock('- Alpha\n- Beta');
  fireEvent.click(button('Remove list item 1'));
  fireEvent.click(button('Add item'));
  field('List item 2','Gamma');
  field('List style','numbered');
  fireEvent.click(button('Apply block edits'));
  expect(apply).toHaveBeenCalledWith({type:'list',ordered:true,items:['Beta','Gamma']});
});

it('preserves image alt text and width and blocks invalid sources', () => {
  const seed = pageSourceFormat.encode([{type:'image',src:'/icon.png',alt:'Icon'}]);
  const apply = renderBlock(seed);
  field('Image source','data:text/plain,no');
  fireEvent.click(button('Apply block edits'));
  expect(apply).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toBeTruthy();
  field('Image source','/new-icon.png');
  field('Image alt text','A new icon');
  field('Image width in pixels (optional)','120');
  fireEvent.click(button('Apply block edits'));
  expect(apply).toHaveBeenCalledWith({type:'image',src:'/new-icon.png',alt:'A new icon',width:120});
});

it('keeps table rows rectangular through additions, removals and validated source roundtrip', () => {
  const seed = pageSourceFormat.encode([{type:'table',headers:['A','B'],rows:[['a','b']]}]);
  const apply = renderBlock(seed);
  fireEvent.click(button('Add column'));
  field('Column 3 heading','C');
  field('Row 1, column 3','c');
  fireEvent.click(button('Add row'));
  field('Row 2, column 1','aa');
  field('Row 2, column 3','cc');
  fireEvent.click(button('Remove column 2'));
  field('Table caption','Fixture');
  fireEvent.click(button('Edit block source'));
  fireEvent.click(button('Use structured fields'));
  fireEvent.click(button('Apply block edits'));
  expect(apply).toHaveBeenCalledWith({type:'table',headers:['A','C'],rows:[['a','c'],['aa','cc']],caption:'Fixture'});
});
