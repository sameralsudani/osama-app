import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import BulkReturnScreen from './BulkReturnScreen.jsx';
import { cards, chooseOption, dashboard, renderIdentifier, t } from './test-helpers.jsx';

function props() {
  return {
    t, dashboard, cards, renderIdentifier, loading: false, savingBulkReturn: false,
    state: {
      returnMethod: 'selection', returnPrintId: '', returnSingleIdentifier: '',
      returnRangeForm: { type: 'serial', from: '', to: '' },
      returnFilters: { query: '', category: '', offset: 0, range: null },
      rangeReturnMode: false, cardReturnRange: null, rangeMatches: null, returnIds: [],
    },
    actions: Object.fromEntries([
      'setReturnMethod', 'setReturnSingleIdentifier', 'setRangeMatches', 'setReturnFilters',
      'previewReturnRange', 'setReturnPrintId', 'updateReturnRangeForm', 'setPendingRangeReturn',
      'setBulkReturnOpen', 'setReturnIds',
    ].map((name) => [name, vi.fn((event) => {
      if (name === 'previewReturnRange') event.preventDefault();
    })])),
  };
}

describe('BulkReturnScreen', () => {
  it('only offers sold cards for manual selection and opens confirmation for selected cards', () => {
    const p = props();
    const { rerender } = render(<BulkReturnScreen
      {...p}
    />);
    expect(screen.queryByText('CARD-1')).toBeNull();
    expect(screen.getByRole('button', { name: t.returnSelectedCards }).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(t.selectAllSold));
    expect(p.actions.setReturnIds.mock.calls[0][0]([])).toEqual([2]);
    p.state.returnIds = [2];
    rerender(<BulkReturnScreen
      {...p}
    />);
    fireEvent.click(screen.getByRole('button', { name: t.returnSelectedCards }));
    expect(p.actions.setPendingRangeReturn).toHaveBeenCalledWith(null);
    expect(p.actions.setBulkReturnOpen).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: t.clearSelection }));
    expect(p.actions.setReturnIds).toHaveBeenCalledWith([]);
  });

  it('numbers return rows using the current page offset', () => {
    const p = props();
    p.state.returnFilters.offset = 25;
    render(<BulkReturnScreen
      {...p}
    />);
    expect(within(screen.getByText('CARD-2').closest('tr')).getAllByRole('cell')[0].textContent).toBe('26');
  });

  it('clears stale preview and filters when changing method', () => {
    const p = props();
    render(<BulkReturnScreen
      {...p}
    />);
    chooseOption(screen.getByLabelText(t.returnMethod), t.returnByRange);
    expect(p.actions.setReturnMethod).toHaveBeenCalledWith('range');
    expect(p.actions.setReturnSingleIdentifier).toHaveBeenCalledWith('');
    expect(p.actions.setRangeMatches).toHaveBeenCalledWith(null);
    const reset = p.actions.setReturnFilters.mock.calls[0][0];
    expect(reset({ query: 'old', category: 'EV1', offset: 50, range: { from: '1' }, other: 'kept' }))
      .toEqual({ query: '', category: '', offset: 0, range: null, other: 'kept' });
  });

  it('previews a range and sends the exact matches to confirmation', () => {
    const p = props();
    Object.assign(p.state, {
      returnMethod: 'range', rangeReturnMode: true,
      returnRangeForm: { type: 'serial', from: '100', to: '200' },
    });
    const { rerender } = render(<BulkReturnScreen
      {...p}
    />);
    expect(screen.getByText(t.previewRangeFirst)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t.previewRange }));
    expect(p.actions.previewReturnRange).toHaveBeenCalledOnce();
    const range = { type: 'serial', from: '100', to: '200' };
    Object.assign(p.state, { cardReturnRange: range, rangeMatches: [cards[1]] });
    rerender(<BulkReturnScreen
      {...p}
    />);
    fireEvent.click(screen.getByRole('button', { name: t.returnAllMatches }));
    expect(p.actions.setPendingRangeReturn).toHaveBeenCalledWith({ range, matches: [cards[1]] });
    expect(p.actions.setBulkReturnOpen).toHaveBeenCalledWith(true);
    p.state.rangeMatches = [];
    rerender(<BulkReturnScreen
      {...p}
    />);
    expect(screen.getByRole('button', { name: t.returnAllMatches }).disabled).toBe(true);
  });

  it('requires both range endpoints and clears them when the identifier type changes', () => {
    const p = props();
    Object.assign(p.state, { returnMethod: 'range', rangeReturnMode: true, returnRangeForm: { type: 'serial', from: '100', to: '' } });
    const { rerender } = render(<BulkReturnScreen
      {...p}
    />);
    expect(screen.getByRole('button', { name: t.previewRange }).disabled).toBe(true);
    chooseOption(screen.getByLabelText(t.rangeIdentifier), t.cardId);
    expect(p.actions.updateReturnRangeForm).toHaveBeenCalledWith({ type: 'cardId', from: '', to: '' });
    p.state.returnRangeForm.to = '200';
    rerender(<BulkReturnScreen
      {...p}
      savingBulkReturn
    />);
    expect(screen.getByRole('button', { name: t.previewRange }).disabled).toBe(true);
    expect(screen.getByLabelText(t.returnMethod).disabled).toBe(true);
  });

  it('resets the card table scroll on page, filter, and preview changes', () => {
    const p = props();
    const { container, rerender } = render(<BulkReturnScreen
      {...p}
    />);
    const scroll = container.querySelector('.inventory-card-area .table-scroll');
    scroll.scrollTop = 300;
    p.state.returnFilters.offset = 25;
    rerender(<BulkReturnScreen
      {...p}
    />);
    expect(scroll.scrollTop).toBe(0);
    scroll.scrollTop = 300;
    p.state.returnFilters.category = 'EV1';
    rerender(<BulkReturnScreen
      {...p}
    />);
    expect(scroll.scrollTop).toBe(0);
    Object.assign(p.state, {
      returnMethod: 'range', rangeReturnMode: true,
      cardReturnRange: { type: 'serial', from: '100', to: '200' }, rangeMatches: [cards[1]],
    });
    rerender(<BulkReturnScreen
      {...p}
    />);
    expect(container.querySelector('.inventory-card-area .table-scroll').scrollTop).toBe(0);
  });

  it.each([
    ['printId', 'returnPrintId', t.printId, t.previewPrintId, 'setReturnPrintId'],
    ['singleSerial', 'returnSingleIdentifier', t.serialNumber, t.previewSingle, 'setReturnSingleIdentifier'],
    ['singleCardId', 'returnSingleIdentifier', t.cardId, t.previewSingle, 'setReturnSingleIdentifier'],
  ])('invalidates an old preview when editing %s', (method, field, label, button, setter) => {
    const p = props();
    Object.assign(p.state, { returnMethod: method, rangeReturnMode: true, [field]: 'old' });
    render(<BulkReturnScreen
      {...p}
    />);
    fireEvent.change(screen.getByLabelText(label), { target: { value: 'new' } });
    expect(p.actions[setter]).toHaveBeenCalledWith('new');
    expect(p.actions.setRangeMatches).toHaveBeenCalledWith(null);
    expect(p.actions.setReturnFilters.mock.calls[0][0]({ range: {}, offset: 25, query: 'keep' }))
      .toEqual({ range: null, offset: 0, query: 'keep' });
    expect(screen.getByRole('button', { name: button }).disabled).toBe(false);
  });
});
