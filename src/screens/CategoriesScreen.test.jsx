import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CategoriesScreen from './CategoriesScreen.jsx';
import { chooseOption, t } from './test-helpers.jsx';

describe('CategoriesScreen', () => {
  it('numbers visible categories from one after searching or changing the view', () => {
    const categories = [
      { code: 'EV1', label: '1000IQD', deleted: false },
      { code: 'EV2', label: '2000IQD', deleted: false },
      { code: 'EV3', label: '3000IQD', deleted: true },
    ];
    render(<CategoriesScreen
      t={t}
      language="en"
      categories={categories}
    />);
    const rowNumber = (label) => within(screen.getByText(label).closest('tr')).getAllByRole('cell')[0].textContent;
    expect(rowNumber('1000IQD')).toBe('1');
    expect(rowNumber('2000IQD')).toBe('2');
    fireEvent.change(screen.getByLabelText(t.categorySearch), { target: { value: '2000IQD' } });
    expect(rowNumber('2000IQD')).toBe('1');
    fireEvent.change(screen.getByLabelText(t.categorySearch), { target: { value: '' } });
    chooseOption(screen.getByLabelText(t.categoryView), t.deletedCategories);
    expect(rowNumber('3000IQD')).toBe('1');
  });

  it('creates categories with normalized codes and edits names without changing codes', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CategoriesScreen
      t={t}
      language="en"
      categories={[{ code: 'EV70', label: '70000IQD' }]}
      onSave={onSave}
    />);
    fireEvent.click(screen.getByRole('button', { name: t.addCategory }));
    let dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(t.categoryCode), { target: { value: 'ev80' } });
    fireEvent.change(within(dialog).getByLabelText(t.categoryName), { target: { value: '80000IQD' } });
    fireEvent.click(within(dialog).getByRole('button', { name: t.saveCategory }));
    expect(onSave).toHaveBeenCalledWith({ code: 'EV80', label: '80000IQD', isNew: true });
    await screen.findByRole('button', { name: t.editCategory });
    fireEvent.click(screen.getByRole('button', { name: t.editCategory }));
    dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText(t.categoryCode).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(t.categoryName), { target: { value: 'Seventy' } });
    fireEvent.click(within(dialog).getByRole('button', { name: t.saveCategory }));
    expect(onSave).toHaveBeenLastCalledWith({ code: 'EV70', label: 'Seventy', isNew: false });
  });

  it('shows save errors without closing the form', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('Category code already exists.'));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      render(<CategoriesScreen
        t={t}
        language="en"
        categories={[]}
        onSave={onSave}
      />);
      fireEvent.click(screen.getByRole('button', { name: t.addCategory }));
      fireEvent.change(screen.getByLabelText(t.categoryCode), { target: { value: 'EV70' } });
      fireEvent.change(screen.getByLabelText(t.categoryName), { target: { value: 'Name' } });
      fireEvent.click(screen.getByRole('button', { name: t.saveCategory }));
      expect((await screen.findByRole('alert')).textContent).toContain('Category code already exists.');
      expect(screen.getByRole('dialog')).toBeTruthy();
    } finally {
      consoleError.mockRestore();
    }
  });

  it('confirms deletion and can restore a deleted category', async () => {
    const onSetDeleted = vi.fn().mockResolvedValue(undefined);
    const active = { code: 'EV70', label: '70000IQD', deleted: false };
    const { rerender } = render(<CategoriesScreen
      t={t}
      language="en"
      categories={[active]}
      onSetDeleted={onSetDeleted}
    />);
    fireEvent.click(screen.getByRole('button', { name: t.deleteCategory }));
    let dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Existing cards and orders stay linked');
    fireEvent.click(within(dialog).getByRole('button', { name: t.cancel }));
    expect(onSetDeleted).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: t.deleteCategory }));
    dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: t.deleteCategory }));
    expect(onSetDeleted).toHaveBeenCalledWith('EV70', true);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    rerender(<CategoriesScreen
      t={t}
      language="en"
      categories={[{ ...active, deleted: true }]}
      onSetDeleted={onSetDeleted}
    />);
    chooseOption(screen.getByLabelText(t.categoryView), t.deletedCategories);
    fireEvent.click(await screen.findByRole('button', { name: t.restoreCategory }));
    expect(onSetDeleted).toHaveBeenLastCalledWith('EV70', false);
  });
});
